import 'dotenv/config';
import { randomUUID } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test, TestingModule } from '@nestjs/testing';
import { hash } from 'bcryptjs';
import request from 'supertest';
import type {
  ClienteFiltroFacturas,
  DetalleFacturaInterna,
  DetallePedidoEmpleado,
  FacturaEmpleado,
  PaginaFacturas,
  RespuestaInicioSesion,
} from '@almacenity/tipos';
import { AppModule } from './../src/app.module';
import { configurarAplicacion } from './../src/comun/configurar-aplicacion';
import { buscarClaves, clavesConCosto } from './detector-claves';
import { EMPRESA_INICIAL_ID } from './../src/comun/contexto/contexto-peticion';
import type { PrismaClient } from './../src/generated/prisma/client';
import {
  ajustarPermisosDePrueba,
  asignacionDeRol,
  clientePropietario,
  quitarAjustesDePrueba,
  usuarioDeEmpresaInicial,
} from './propietario';
import type { RolDeSemilla } from './../prisma/roles-predeterminados';

const CONTRASENA_SEMILLA = process.env.SEMILLA_DUENO_CONTRASENA as string;
const CONTRASENA_PRUEBA = 'clave-facturas-1';
const PREFIJO_TELEFONO = '3990005';
const RUTA = '/api/ventas/facturas';
const MENSAJE_SIN_PERMISO = 'No tienes permiso para realizar esta acción';

interface Creada {
  numero: number;
  numeroPedido: number;
}

describe('Consulta de facturas (e2e)', function () {
  let app: NestExpressApplication;
  let prisma: PrismaClient;
  let tokenDueno: string;
  let tokenEncargada: string;
  let tokenEmpacador: string;
  let tokenDistribuidor: string;
  let tokenCliente: string;
  let idEncargada: number;
  let idClienteA: number;
  let idClienteB: number;
  let varianteId: number;
  let precio: number;
  let respaldo: { stockActual: number; stockReservado: number };
  const idsPedidos = new Set<number>();

  async function entrar(telefono: string, contrasena = CONTRASENA_SEMILLA) {
    const respuesta = await request(app.getHttpServer())
      .post('/api/seguridad/iniciar-sesion')
      .send({ telefono, contrasena })
      .expect(200);
    return (respuesta.body as RespuestaInicioSesion).tokenAcceso;
  }

  function como(token: string, metodo: 'get' | 'post', ruta: string) {
    return request(app.getHttpServer())[metodo](ruta).set('Authorization', `Bearer ${token}`);
  }

  async function crearFactura(clienteId: number): Promise<Creada> {
    const creado = await como(tokenEncargada, 'post', '/api/ventas/pedidos/por-cliente')
      .send({
        clienteId,
        lineas: [{ varianteId, cantidad: 1, precioEsperado: precio }],
        claveIdempotencia: randomUUID(),
      })
      .expect(201);
    const { id, numero } = creado.body as { id: number; numero: number };
    idsPedidos.add(id);
    const detalle = await como(tokenEncargada, 'get', `/api/ventas/pedidos/${numero}`).expect(200);
    const factura = await como(tokenEncargada, 'post', `/api/ventas/pedidos/${numero}/facturar`)
      .send({
        formaPago: 'contado',
        versionEsperada: (detalle.body as DetallePedidoEmpleado).version,
      })
      .expect(201);
    return { numero: (factura.body as FacturaEmpleado).numero, numeroPedido: numero };
  }

  function actualizar(numero: number, data: { estado?: 'pagada' | 'anulada'; fecha?: Date }) {
    return prisma.factura.update({
      where: { empresaId_numero: { empresaId: EMPRESA_INICIAL_ID, numero } },
      data,
    });
  }

  async function consultar(consulta = '', token = tokenEncargada) {
    const respuesta = await como(token, 'get', `${RUTA}${consulta}`).expect(200);
    return respuesta.body as PaginaFacturas;
  }

  async function numeros(consulta: string) {
    const separador = consulta ? `${consulta}&` : '?';
    const { facturas } = await consultar(`${separador}porPagina=50`);
    return facturas.map(function (factura) {
      return factura.numero;
    });
  }

  async function crearUsuarioPrueba(sufijo: string, rol: RolDeSemilla) {
    const telefono = `${PREFIJO_TELEFONO}${sufijo}`;
    const usuario = await prisma.usuario.create({
      data: {
        nombre: `Facturas e2e ${sufijo}`,
        telefono,
        ...(await asignacionDeRol(rol)),
        contrasenaHash: await hash(CONTRASENA_PRUEBA, 4),
      },
    });
    return { id: usuario.id, token: await entrar(telefono, CONTRASENA_PRUEBA) };
  }

  async function limpiarUsuarios() {
    const usuario = { telefono: { startsWith: PREFIJO_TELEFONO } };
    await quitarAjustesDePrueba({ where: { usuario } });
    await prisma.usuario.deleteMany({ where: usuario });
  }

  beforeAll(async function () {
    const moduloPrueba: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduloPrueba.createNestApplication<NestExpressApplication>();
    configurarAplicacion(app);
    await app.init();
    prisma = clientePropietario();
    await limpiarUsuarios();
    tokenDueno = await entrar(process.env.SEMILLA_DUENO_TELEFONO as string);
    tokenEncargada = await entrar('3000000001');
    tokenEmpacador = await entrar('3000000002');
    tokenDistribuidor = await entrar('3000000003');
    tokenCliente = await entrar('3000000004');
    idEncargada = (
      await prisma.usuario.findUniqueOrThrow({ where: usuarioDeEmpresaInicial('3000000001') })
    ).id;
    idClienteA = (await prisma.cliente.findFirstOrThrow({ where: { telefono: '3000000101' } })).id;
    idClienteB = (await prisma.cliente.findFirstOrThrow({ where: { telefono: '3000000102' } })).id;
    const variante = await prisma.variante.findFirstOrThrow({
      where: { producto: { codigo: 'P-001' } },
      orderBy: { id: 'asc' },
    });
    varianteId = variante.id;
    respaldo = { stockActual: variante.stockActual, stockReservado: variante.stockReservado };
    const vigente = await prisma.precio.findFirstOrThrow({
      where: { producto: { codigo: 'P-001' }, vigenteDesde: { lte: new Date() } },
      orderBy: { vigenteDesde: 'desc' },
    });
    precio = Number(vigente.precio);
  });

  afterEach(async function () {
    const ids = [...idsPedidos];
    await prisma.factura.deleteMany({ where: { pedidoId: { in: ids } } });
    await prisma.pedidoDetalle.deleteMany({ where: { pedidoId: { in: ids } } });
    await prisma.pedido.deleteMany({ where: { id: { in: ids } } });
    idsPedidos.clear();
    await prisma.variante.update({ where: { id: varianteId }, data: respaldo });
  });

  afterAll(async function () {
    await limpiarUsuarios();
    await app.close();
  });

  describe('contenido', function () {
    it('devuelve número, fechas, forma de pago, montos, estado, cliente y pedido, sin costos', async function () {
      const creada = await crearFactura(idClienteA);

      const pagina = await consultar('?porPagina=50');

      const factura = pagina.facturas.find(function (actual) {
        return actual.numero === creada.numero;
      });
      const fila = await prisma.factura.findUniqueOrThrow({
        where: { empresaId_numero: { empresaId: EMPRESA_INICIAL_ID, numero: creada.numero } },
      });
      const cliente = await prisma.cliente.findUniqueOrThrow({ where: { id: idClienteA } });
      expect(factura).toEqual({
        numero: creada.numero,
        fecha: fila.fecha.toISOString(),
        formaPago: 'contado',
        plazoDias: null,
        fechaVencimiento: null,
        total: precio,
        saldo: precio,
        estado: 'pendiente',
        pedido: { numero: creada.numeroPedido },
        cliente: { id: idClienteA, nombre: cliente.nombre },
      });
      expect(clavesConCosto(pagina)).toEqual([]);
    });

    it('no expone el teléfono ni la dirección del cliente, ni otros datos del pedido', async function () {
      await crearFactura(idClienteA);
      const cliente = await prisma.cliente.findUniqueOrThrow({ where: { id: idClienteA } });

      const respuesta = await como(tokenEncargada, 'get', `${RUTA}?porPagina=50`).expect(200);
      const { facturas } = respuesta.body as PaginaFacturas;

      expect(facturas.length).toBeGreaterThan(0);
      expect(buscarClaves(facturas, /telefono|direccion|tieneCuenta/i)).toEqual([]);
      expect(respuesta.text).not.toContain(cliente.telefono);
      expect(respuesta.text).not.toContain(cliente.direccion);
      for (const factura of facturas) {
        expect(Object.keys(factura.cliente).sort()).toEqual(['id', 'nombre']);
        expect(Object.keys(factura.pedido)).toEqual(['numero']);
      }
    });

    it('consultar no modifica la factura', async function () {
      const creada = await crearFactura(idClienteA);
      const antes = await prisma.factura.findUniqueOrThrow({
        where: { empresaId_numero: { empresaId: EMPRESA_INICIAL_ID, numero: creada.numero } },
      });

      await consultar();

      expect(
        await prisma.factura.findUniqueOrThrow({
          where: { empresaId_numero: { empresaId: EMPRESA_INICIAL_ID, numero: creada.numero } },
        }),
      ).toEqual(antes);
    });
  });

  describe('filtros', function () {
    it('por defecto excluye las anuladas y conserva pendientes y pagadas', async function () {
      const pendiente = await crearFactura(idClienteA);
      const pagada = await crearFactura(idClienteA);
      const anulada = await crearFactura(idClienteA);
      await actualizar(pagada.numero, { estado: 'pagada' });
      await actualizar(anulada.numero, { estado: 'anulada' });

      const lista = await numeros('');

      expect(lista).toContain(pendiente.numero);
      expect(lista).toContain(pagada.numero);
      expect(lista).not.toContain(anulada.numero);
    });

    it.each([
      ['pendiente', 0],
      ['pagada', 1],
      ['anulada', 2],
    ] as const)('estado=%s devuelve solo ese estado', async function (estado, indice) {
      const creadas = [
        await crearFactura(idClienteA),
        await crearFactura(idClienteA),
        await crearFactura(idClienteA),
      ];
      await actualizar(creadas[1].numero, { estado: 'pagada' });
      await actualizar(creadas[2].numero, { estado: 'anulada' });

      const { facturas } = await consultar(`?estado=${estado}&porPagina=50`);

      expect(
        facturas.every(function (factura) {
          return factura.estado === estado;
        }),
      ).toBe(true);
      expect(
        facturas.map(function (factura) {
          return factura.numero;
        }),
      ).toContain(creadas[indice].numero);
    });

    it('filtra por cliente', async function () {
      const delA = await crearFactura(idClienteA);
      const delB = await crearFactura(idClienteB);

      const lista = await numeros(`?clienteId=${idClienteB}`);

      expect(lista).toContain(delB.numero);
      expect(lista).not.toContain(delA.numero);
    });

    it('un cliente sin facturas devuelve una página vacía', async function () {
      await crearFactura(idClienteA);

      await expect(consultar('?clienteId=99999999')).resolves.toMatchObject({
        facturas: [],
        total: 0,
        totalPaginas: 0,
      });
    });

    it('el rango de fechas incluye sus extremos y usa días de Bogotá', async function () {
      const antes = await crearFactura(idClienteA);
      const inicio = await crearFactura(idClienteA);
      const fin = await crearFactura(idClienteA);
      const despues = await crearFactura(idClienteA);
      await actualizar(antes.numero, { fecha: new Date('2025-03-10T04:59:59.999Z') });
      await actualizar(inicio.numero, { fecha: new Date('2025-03-10T05:00:00.000Z') });
      await actualizar(fin.numero, { fecha: new Date('2025-03-12T04:59:59.999Z') });
      await actualizar(despues.numero, { fecha: new Date('2025-03-12T05:00:00.000Z') });

      await expect(numeros('?desde=2025-03-10&hasta=2025-03-11')).resolves.toEqual([
        fin.numero,
        inicio.numero,
      ]);
    });

    it('combina estado, cliente y fechas', async function () {
      const objetivo = await crearFactura(idClienteA);
      const otroCliente = await crearFactura(idClienteB);
      const otroEstado = await crearFactura(idClienteA);
      for (const creada of [objetivo, otroCliente, otroEstado]) {
        await actualizar(creada.numero, { fecha: new Date('2025-04-10T15:00:00.000Z') });
      }
      await actualizar(objetivo.numero, { estado: 'anulada' });
      await actualizar(otroCliente.numero, { estado: 'anulada' });

      await expect(
        numeros(`?estado=anulada&clienteId=${idClienteA}&desde=2025-04-10&hasta=2025-04-10`),
      ).resolves.toEqual([objetivo.numero]);
    });

    it.each([
      '?estado=vigente',
      '?clienteId=abc',
      '?clienteId=0',
      '?desde=10-03-2025',
      '?desde=2025-02-30',
      '?hasta=ayer',
      '?desde=2025-03-11&hasta=2025-03-10',
    ])('rechaza %s con 400', async function (consulta) {
      await como(tokenEncargada, 'get', `${RUTA}${consulta}`).expect(400);
    });
  });

  describe('paginación', function () {
    it('por defecto usa la página 1 y 20 por página', async function () {
      await expect(consultar()).resolves.toMatchObject({ pagina: 1, porPagina: 20 });
    });

    it('recorre de la más reciente a la más antigua sin repetir ni saltar', async function () {
      const creadas = [
        await crearFactura(idClienteA),
        await crearFactura(idClienteA),
        await crearFactura(idClienteA),
      ];
      const total = await prisma.factura.count({ where: { estado: { not: 'anulada' } } });
      const totalPaginas = Math.ceil(total / 2);

      const lista: number[] = [];
      for (let numero = 1; numero <= totalPaginas; numero++) {
        const pagina = await consultar(`?pagina=${numero}&porPagina=2`);
        expect(pagina).toMatchObject({ total, pagina: numero, porPagina: 2, totalPaginas });
        lista.push(
          ...pagina.facturas.map(function (factura) {
            return factura.numero;
          }),
        );
      }

      expect(lista).toHaveLength(total);
      expect(new Set(lista).size).toBe(total);
      expect(lista.slice(0, 3)).toEqual([creadas[2].numero, creadas[1].numero, creadas[0].numero]);
    });

    it('una página después de la última viene vacía', async function () {
      await crearFactura(idClienteA);

      const pagina = await consultar('?pagina=9999&porPagina=50');

      expect(pagina.facturas).toEqual([]);
      expect(pagina.total).toBeGreaterThan(0);
    });

    it.each(['?porPagina=51', '?porPagina=0', '?porPagina=abc', '?pagina=0', '?pagina=1.5'])(
      'rechaza %s con 400',
      async function (consulta) {
        await como(tokenEncargada, 'get', `${RUTA}${consulta}`).expect(400);
      },
    );
  });

  describe('búsqueda de clientes', function () {
    const RUTA_CLIENTES = `${RUTA}/clientes`;
    const PREFIJO_NOMBRE = 'Zeta Facturas';
    const PREFIJO_TELEFONO_CLIENTE = '39900059';

    function crearClientes(nombres: string[], activo = true) {
      return prisma.cliente.createMany({
        data: nombres.map(function (nombre, indice) {
          return {
            empresaId: EMPRESA_INICIAL_ID,
            nombre,
            activo,
            telefono: `${PREFIJO_TELEFONO_CLIENTE}${activo ? 1 : 2}${String(indice).padStart(2, '0')}`,
            direccion: 'Calle privada 123',
          };
        }),
      });
    }

    async function buscar(busqueda: string, token = tokenEncargada) {
      const respuesta = await como(
        token,
        'get',
        `${RUTA_CLIENTES}?busqueda=${encodeURIComponent(busqueda)}`,
      ).expect(200);
      return respuesta.body as ClienteFiltroFacturas[];
    }

    function nombres(clientes: ClienteFiltroFacturas[]) {
      return clientes.map(function (cliente) {
        return cliente.nombre;
      });
    }

    afterEach(async function () {
      await prisma.cliente.deleteMany({
        where: { telefono: { startsWith: PREFIJO_TELEFONO_CLIENTE } },
      });
    });

    it('busca por parte del nombre sin distinguir mayúsculas y recorta espacios', async function () {
      await crearClientes([`${PREFIJO_NOMBRE} Norte`, `${PREFIJO_NOMBRE} Sur`, 'Otro comercio']);

      await expect(buscar('  zeta facturas no  ').then(nombres)).resolves.toEqual([
        `${PREFIJO_NOMBRE} Norte`,
      ]);
      await expect(buscar('FACTURAS S').then(nombres)).resolves.toEqual([`${PREFIJO_NOMBRE} Sur`]);
    });

    it('sin coincidencias devuelve una lista vacía', async function () {
      await expect(buscar('Nombre inexistente xyz')).resolves.toEqual([]);
    });

    it('trata % y _ como texto literal', async function () {
      await crearClientes([`${PREFIJO_NOMBRE} 100% algodón`, `${PREFIJO_NOMBRE} sin signo`]);

      await expect(buscar(`${PREFIJO_NOMBRE} 100%`).then(nombres)).resolves.toEqual([
        `${PREFIJO_NOMBRE} 100% algodón`,
      ]);
      await expect(buscar('%')).resolves.toHaveLength(1);
      await expect(buscar('_')).resolves.toEqual([]);
    });

    it('devuelve hasta 10 coincidencias en orden natural', async function () {
      await crearClientes(
        Array.from({ length: 12 }, function (_valor, indice) {
          return `${PREFIJO_NOMBRE} ${indice + 1}`;
        }),
      );

      const clientes = await buscar(PREFIJO_NOMBRE);

      expect(nombres(clientes)).toEqual(
        Array.from({ length: 10 }, function (_valor, indice) {
          return `${PREFIJO_NOMBRE} ${indice + 1}`;
        }),
      );
    });

    it('sin el parámetro devuelve como máximo 10 clientes', async function () {
      await crearClientes(
        Array.from({ length: 12 }, function (_valor, indice) {
          return `${PREFIJO_NOMBRE} ${indice + 1}`;
        }),
      );

      const respuesta = await como(tokenEncargada, 'get', RUTA_CLIENTES).expect(200);

      expect(respuesta.body).toHaveLength(10);
    });

    it('incluye clientes inactivos, que pueden tener facturas', async function () {
      await crearClientes([`${PREFIJO_NOMBRE} Inactivo`], false);

      await expect(buscar(`${PREFIJO_NOMBRE} Inactivo`).then(nombres)).resolves.toEqual([
        `${PREFIJO_NOMBRE} Inactivo`,
      ]);
    });

    it('solo expone id y nombre, y no busca por teléfono', async function () {
      await crearClientes([`${PREFIJO_NOMBRE} Privado`]);
      const telefono = `${PREFIJO_TELEFONO_CLIENTE}100`;

      const respuesta = await como(
        tokenEncargada,
        'get',
        `${RUTA_CLIENTES}?busqueda=${encodeURIComponent(`${PREFIJO_NOMBRE} Privado`)}`,
      ).expect(200);

      const [cliente] = respuesta.body as ClienteFiltroFacturas[];
      expect(Object.keys(cliente).sort()).toEqual(['id', 'nombre']);
      expect(respuesta.text).not.toContain(telefono);
      expect(respuesta.text).not.toContain('Calle privada');
      await expect(buscar(telefono)).resolves.toEqual([]);
    });

    it.each([`?busqueda=${'a'.repeat(101)}`, '?busqueda=a&busqueda=b'])(
      'rechaza %s con 400',
      async function (consulta) {
        await como(tokenEncargada, 'get', `${RUTA_CLIENTES}${consulta}`).expect(400);
      },
    );

    it('el dueño, la encargada y el desarrollador acceden', async function () {
      const desarrollador = await crearUsuarioPrueba('010', 'desarrollador');

      await buscar('a', tokenDueno);
      await buscar('a', tokenEncargada);
      await buscar('a', desarrollador.token);
    });

    it.each([
      [
        'empacador',
        function () {
          return tokenEmpacador;
        },
      ],
      [
        'distribuidor',
        function () {
          return tokenDistribuidor;
        },
      ],
      [
        'cliente',
        function () {
          return tokenCliente;
        },
      ],
    ])('el %s recibe 403', async function (_rol, token) {
      const respuesta = await como(token(), 'get', RUTA_CLIENTES).expect(403);

      expect((respuesta.body as { message: string }).message).toBe(MENSAJE_SIN_PERMISO);
    });

    it('sin sesión responde 401', async function () {
      await request(app.getHttpServer()).get(RUTA_CLIENTES).expect(401);
    });

    it('un permiso concedido da acceso y uno quitado lo retira con el mismo token', async function () {
      const empacador = await crearUsuarioPrueba('011', 'empacador');
      const encargada = await crearUsuarioPrueba('012', 'encargada');
      await como(empacador.token, 'get', RUTA_CLIENTES).expect(403);
      await como(encargada.token, 'get', RUTA_CLIENTES).expect(200);

      await ajustarPermisosDePrueba({
        data: [
          {
            usuarioId: empacador.id,
            permiso: 'facturas.ver',
            tipo: 'concedido',
            asignadoPorId: idEncargada,
          },
          {
            usuarioId: encargada.id,
            permiso: 'facturas.ver',
            tipo: 'quitado',
            asignadoPorId: idEncargada,
          },
        ],
      });

      await como(empacador.token, 'get', RUTA_CLIENTES).expect(200);
      await como(encargada.token, 'get', RUTA_CLIENTES).expect(403);
    });
  });

  describe('cliente por id', function () {
    const PREFIJO_TELEFONO_CLIENTE = '39900058';
    const NOMBRE = 'Zeta Cliente por id';

    function ruta(id: number | string) {
      return `${RUTA}/clientes/${id}`;
    }

    function crearCliente(sufijo: string, activo = true) {
      return prisma.cliente.create({
        data: {
          empresaId: EMPRESA_INICIAL_ID,
          nombre: NOMBRE,
          telefono: `${PREFIJO_TELEFONO_CLIENTE}${sufijo}`,
          direccion: 'Calle reservada 45',
          activo,
        },
      });
    }

    afterEach(async function () {
      await prisma.cliente.deleteMany({
        where: { telefono: { startsWith: PREFIJO_TELEFONO_CLIENTE } },
      });
    });

    it('devuelve únicamente id y nombre', async function () {
      const cliente = await crearCliente('001');

      const respuesta = await como(tokenEncargada, 'get', ruta(cliente.id)).expect(200);

      expect(respuesta.body).toEqual({ id: cliente.id, nombre: NOMBRE });
      expect(respuesta.text).not.toContain(cliente.telefono);
      expect(respuesta.text).not.toContain('Calle reservada');
    });

    it('devuelve un cliente inactivo', async function () {
      const cliente = await crearCliente('002', false);

      const respuesta = await como(tokenEncargada, 'get', ruta(cliente.id)).expect(200);

      expect(respuesta.body).toEqual({ id: cliente.id, nombre: NOMBRE });
    });

    it('un cliente inexistente responde 404', async function () {
      const respuesta = await como(tokenEncargada, 'get', ruta(99999999)).expect(404);

      expect((respuesta.body as { message: string }).message).toBe('El cliente no existe');
    });

    it.each(['abc', '1.5'])('el id inválido %s responde 400', async function (id) {
      await como(tokenEncargada, 'get', ruta(id)).expect(400);
    });

    it('la búsqueda por nombre sigue respondiendo una lista', async function () {
      const cliente = await crearCliente('003');

      const respuesta = await como(
        tokenEncargada,
        'get',
        `${RUTA}/clientes?busqueda=${encodeURIComponent(NOMBRE)}`,
      ).expect(200);

      expect(respuesta.body).toEqual([{ id: cliente.id, nombre: NOMBRE }]);
    });

    it('el dueño, la encargada y el desarrollador acceden', async function () {
      const desarrollador = await crearUsuarioPrueba('020', 'desarrollador');
      const cliente = await crearCliente('004');

      await como(tokenDueno, 'get', ruta(cliente.id)).expect(200);
      await como(tokenEncargada, 'get', ruta(cliente.id)).expect(200);
      await como(desarrollador.token, 'get', ruta(cliente.id)).expect(200);
    });

    it.each([
      [
        'empacador',
        function () {
          return tokenEmpacador;
        },
      ],
      [
        'distribuidor',
        function () {
          return tokenDistribuidor;
        },
      ],
      [
        'cliente',
        function () {
          return tokenCliente;
        },
      ],
    ])('el %s recibe 403', async function (_rol, token) {
      const cliente = await crearCliente('005');

      const respuesta = await como(token(), 'get', ruta(cliente.id)).expect(403);

      expect((respuesta.body as { message: string }).message).toBe(MENSAJE_SIN_PERMISO);
    });

    it('sin sesión responde 401', async function () {
      await request(app.getHttpServer()).get(ruta(1)).expect(401);
    });

    it('un permiso concedido da acceso y uno quitado lo retira con el mismo token', async function () {
      const empacador = await crearUsuarioPrueba('021', 'empacador');
      const encargada = await crearUsuarioPrueba('022', 'encargada');
      const cliente = await crearCliente('006');
      await como(empacador.token, 'get', ruta(cliente.id)).expect(403);
      await como(encargada.token, 'get', ruta(cliente.id)).expect(200);

      await ajustarPermisosDePrueba({
        data: [
          {
            usuarioId: empacador.id,
            permiso: 'facturas.ver',
            tipo: 'concedido',
            asignadoPorId: idEncargada,
          },
          {
            usuarioId: encargada.id,
            permiso: 'facturas.ver',
            tipo: 'quitado',
            asignadoPorId: idEncargada,
          },
        ],
      });

      await como(empacador.token, 'get', ruta(cliente.id)).expect(200);
      await como(encargada.token, 'get', ruta(cliente.id)).expect(403);
    });
  });

  describe('detalle', function () {
    let toalla: { varianteId: number; precio: number; nombre: string; codigo: string | null };
    let respaldoToalla: { stockActual: number; stockReservado: number };

    function ruta(numero: number | string) {
      return `${RUTA}/${numero}`;
    }

    async function crearFacturaConVariante() {
      const creado = await como(tokenEncargada, 'post', '/api/ventas/pedidos/por-cliente')
        .send({
          clienteId: idClienteA,
          lineas: [
            { varianteId, cantidad: 2, precioEsperado: precio },
            { varianteId: toalla.varianteId, cantidad: 1, precioEsperado: toalla.precio },
          ],
          claveIdempotencia: randomUUID(),
        })
        .expect(201);
      const { id, numero } = creado.body as { id: number; numero: number };
      idsPedidos.add(id);
      const detalle = await como(tokenEncargada, 'get', `/api/ventas/pedidos/${numero}`).expect(
        200,
      );
      const factura = await como(tokenEncargada, 'post', `/api/ventas/pedidos/${numero}/facturar`)
        .send({
          formaPago: 'financiado',
          plazoDias: 30,
          versionEsperada: (detalle.body as DetallePedidoEmpleado).version,
        })
        .expect(201);
      return { numero: (factura.body as FacturaEmpleado).numero, numeroPedido: numero };
    }

    beforeAll(async function () {
      const variante = await prisma.variante.findFirstOrThrow({
        where: { producto: { codigo: 'P-007' }, activo: true },
        orderBy: { id: 'asc' },
      });
      const vigente = await prisma.precio.findFirstOrThrow({
        where: { producto: { codigo: 'P-007' }, vigenteDesde: { lte: new Date() } },
        orderBy: { vigenteDesde: 'desc' },
      });
      respaldoToalla = {
        stockActual: variante.stockActual,
        stockReservado: variante.stockReservado,
      };
      toalla = {
        varianteId: variante.id,
        precio: Number(vigente.precio),
        nombre: variante.nombre,
        codigo: variante.codigo,
      };
    });

    afterEach(async function () {
      const ids = [...idsPedidos];
      await prisma.factura.deleteMany({ where: { pedidoId: { in: ids } } });
      await prisma.pedidoDetalle.deleteMany({ where: { pedidoId: { in: ids } } });
      await prisma.pedido.deleteMany({ where: { id: { in: ids } } });
      idsPedidos.clear();
      await prisma.variante.update({ where: { id: toalla.varianteId }, data: respaldoToalla });
    });

    it('devuelve pago, vencimiento, cliente, pedido y líneas con producto, variante, cantidad y precio', async function () {
      const creada = await crearFacturaConVariante();

      const respuesta = await como(tokenEncargada, 'get', ruta(creada.numero)).expect(200);

      const fila = await prisma.factura.findUniqueOrThrow({
        where: { empresaId_numero: { empresaId: EMPRESA_INICIAL_ID, numero: creada.numero } },
      });
      const cliente = await prisma.cliente.findUniqueOrThrow({ where: { id: idClienteA } });
      const total = precio * 2 + toalla.precio;
      expect(respuesta.body).toEqual({
        numero: creada.numero,
        fecha: fila.fecha.toISOString(),
        formaPago: 'financiado',
        plazoDias: 30,
        fechaVencimiento: fila.fechaVencimiento?.toISOString(),
        total,
        saldo: total,
        estado: 'pendiente',
        cliente: { id: idClienteA, nombre: cliente.nombre },
        pedido: { numero: creada.numeroPedido, estado: 'facturado' },
        planCuotas: null,
        pagos: [],
        lineas: [
          {
            varianteId,
            codigo: 'P-001',
            producto: expect.any(String) as string,
            variante: null,
            codigoVariante: null,
            cantidad: 2,
            precioUnitario: precio,
            subtotal: precio * 2,
          },
          {
            varianteId: toalla.varianteId,
            codigo: 'P-007',
            producto: expect.any(String) as string,
            variante: toalla.nombre,
            codigoVariante: toalla.codigo,
            cantidad: 1,
            precioUnitario: toalla.precio,
            subtotal: toalla.precio,
          },
        ],
      });
    });

    it('no expone teléfono, dirección, costos ni datos fiscales', async function () {
      const creada = await crearFacturaConVariante();
      const cliente = await prisma.cliente.findUniqueOrThrow({ where: { id: idClienteA } });

      const respuesta = await como(tokenEncargada, 'get', ruta(creada.numero)).expect(200);

      expect(clavesConCosto(respuesta.body)).toEqual([]);
      expect(
        buscarClaves(
          respuesta.body,
          /^(telefono|direccion|tieneCuenta|nit|cufe|dian|iva|impuestos?|resolucion|prefijo)$/i,
        ),
      ).toEqual([]);
      expect(respuesta.text).not.toContain(cliente.telefono);
      expect(respuesta.text).not.toContain(cliente.direccion);
      const cuerpo = respuesta.body as DetalleFacturaInterna;
      expect(Object.keys(cuerpo.cliente).sort()).toEqual(['id', 'nombre']);
      expect(Object.keys(cuerpo.pedido).sort()).toEqual(['estado', 'numero']);
    });

    it('una factura anulada también se consulta', async function () {
      const creada = await crearFactura(idClienteA);
      await actualizar(creada.numero, { estado: 'anulada' });

      const respuesta = await como(tokenEncargada, 'get', ruta(creada.numero)).expect(200);

      expect((respuesta.body as DetalleFacturaInterna).estado).toBe('anulada');
    });

    it('una factura inexistente responde 404', async function () {
      const respuesta = await como(tokenEncargada, 'get', ruta(99999999)).expect(404);

      expect((respuesta.body as { message: string }).message).toBe('La factura no existe');
    });

    it.each(['abc', '1.5', '-'])('el número inválido %s responde 400', async function (numero) {
      const respuesta = await como(tokenEncargada, 'get', ruta(numero)).expect(400);

      expect(JSON.stringify(respuesta.body)).toContain(
        'El número de factura debe ser un número entero',
      );
    });

    it('2e3 responde 400 con el mensaje de número entero inválido', async function () {
      const respuesta = await como(tokenEncargada, 'get', `${RUTA}/2e3`).expect(400);

      expect(respuesta.body).toMatchObject({
        statusCode: 400,
        message: ['El número de factura debe ser un número entero'],
      });
    });

    it('un número válido sigue llegando como entero al servicio', async function () {
      const creada = await crearFactura(idClienteA);

      const respuesta = await como(tokenEncargada, 'get', ruta(String(creada.numero))).expect(200);

      expect((respuesta.body as DetalleFacturaInterna).numero).toBe(creada.numero);
    });

    it('las rutas de clientes siguen respondiendo', async function () {
      await como(tokenEncargada, 'get', `${RUTA}/clientes?busqueda=a`).expect(200);
      await como(tokenEncargada, 'get', `${RUTA}/clientes/${idClienteA}`).expect(200);
    });

    it('el dueño, la encargada y el desarrollador acceden', async function () {
      const desarrollador = await crearUsuarioPrueba('030', 'desarrollador');
      const creada = await crearFactura(idClienteA);

      await como(tokenDueno, 'get', ruta(creada.numero)).expect(200);
      await como(tokenEncargada, 'get', ruta(creada.numero)).expect(200);
      await como(desarrollador.token, 'get', ruta(creada.numero)).expect(200);
    });

    it.each([
      [
        'empacador',
        function () {
          return tokenEmpacador;
        },
      ],
      [
        'distribuidor',
        function () {
          return tokenDistribuidor;
        },
      ],
      [
        'cliente',
        function () {
          return tokenCliente;
        },
      ],
    ])('el %s recibe 403', async function (_rol, token) {
      const creada = await crearFactura(idClienteA);

      const respuesta = await como(token(), 'get', ruta(creada.numero)).expect(403);

      expect((respuesta.body as { message: string }).message).toBe(MENSAJE_SIN_PERMISO);
    });

    it('sin sesión responde 401', async function () {
      await request(app.getHttpServer()).get(ruta(1)).expect(401);
    });

    it('un permiso concedido da acceso y uno quitado lo retira con el mismo token', async function () {
      const empacador = await crearUsuarioPrueba('031', 'empacador');
      const encargada = await crearUsuarioPrueba('032', 'encargada');
      const creada = await crearFactura(idClienteA);
      await como(empacador.token, 'get', ruta(creada.numero)).expect(403);
      await como(encargada.token, 'get', ruta(creada.numero)).expect(200);

      await ajustarPermisosDePrueba({
        data: [
          {
            usuarioId: empacador.id,
            permiso: 'facturas.ver',
            tipo: 'concedido',
            asignadoPorId: idEncargada,
          },
          {
            usuarioId: encargada.id,
            permiso: 'facturas.ver',
            tipo: 'quitado',
            asignadoPorId: idEncargada,
          },
        ],
      });

      await como(empacador.token, 'get', ruta(creada.numero)).expect(200);
      await como(encargada.token, 'get', ruta(creada.numero)).expect(403);
    });
  });

  describe('permisos', function () {
    it('el dueño, la encargada y el desarrollador acceden', async function () {
      const desarrollador = await crearUsuarioPrueba('001', 'desarrollador');

      await consultar('', tokenDueno);
      await consultar('', tokenEncargada);
      await consultar('', desarrollador.token);
    });

    it.each([
      [
        'empacador',
        function () {
          return tokenEmpacador;
        },
      ],
      [
        'distribuidor',
        function () {
          return tokenDistribuidor;
        },
      ],
      [
        'cliente',
        function () {
          return tokenCliente;
        },
      ],
    ])('el %s recibe 403', async function (_rol, token) {
      const respuesta = await como(token(), 'get', RUTA).expect(403);

      expect((respuesta.body as { message: string }).message).toBe(MENSAJE_SIN_PERMISO);
    });

    it('sin sesión responde 401', async function () {
      await request(app.getHttpServer()).get(RUTA).expect(401);
    });

    it('un permiso concedido da acceso y uno quitado lo retira con el mismo token', async function () {
      const empacador = await crearUsuarioPrueba('002', 'empacador');
      const encargada = await crearUsuarioPrueba('003', 'encargada');
      await como(empacador.token, 'get', RUTA).expect(403);
      await como(encargada.token, 'get', RUTA).expect(200);

      await ajustarPermisosDePrueba({
        data: [
          {
            usuarioId: empacador.id,
            permiso: 'facturas.ver',
            tipo: 'concedido',
            asignadoPorId: idEncargada,
          },
          {
            usuarioId: encargada.id,
            permiso: 'facturas.ver',
            tipo: 'quitado',
            asignadoPorId: idEncargada,
          },
        ],
      });

      await como(empacador.token, 'get', RUTA).expect(200);
      await como(encargada.token, 'get', RUTA).expect(403);
    });
  });
});
