import 'dotenv/config';
import { randomUUID } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import type {
  ClienteResumen,
  ErrorPrecioCambiado,
  ErrorStockInsuficiente,
  LineaSolicitudPedido,
  PaginaClientes,
  PaginaMisPedidos,
  PedidoConCliente,
  RespuestaInicioSesion,
  VarianteCarrito,
} from '@almacenity/tipos';
import { AppModule } from './../src/app.module';
import { MENSAJE_TELEFONO_CLIENTE_NO_DISPONIBLE } from './../src/comun/clientes/telefono-cliente';
import { EMPRESA_INICIAL_ID } from './../src/comun/contexto/contexto-peticion';
import { configurarAplicacion } from './../src/comun/configurar-aplicacion';
import { clavesConCosto } from './detector-claves';
import type { PrismaClient } from './../src/generated/prisma/client';
import { clientePropietario, usuarioDeEmpresaInicial } from './propietario';
import { huellaDe } from './huella-e2e';

const CONTRASENA_SEMILLA = process.env.SEMILLA_DUENO_CONTRASENA as string;
const RUTA_CLIENTES = '/api/ventas/clientes';
const RUTA_POR_CLIENTE = '/api/ventas/pedidos/por-cliente';
const PREFIJO_TELEFONOS = '305988';
const TELEFONO_NUEVO = '3059880010';
const CODIGOS = ['P-001', 'P-002', 'P-003', 'P-006'];

interface EstadoVariante {
  id: number;
  stockActual: number;
  stockReservado: number;
}

describe('Pedidos a nombre de un cliente (e2e)', function () {
  let app: NestExpressApplication;
  let prisma: PrismaClient;
  let tokenEncargada: string;
  let tokenEmpacador: string;
  let tokenDistribuidor: string;
  let tokenCliente: string;
  let idDistribuidor: number;
  let idEsquina: number;
  let idClienteSemilla: number;
  let idInactivo: number;
  const variantes: Record<string, number> = {};
  const respaldo: EstadoVariante[] = [];
  const idsPedidos = new Set<number>();
  const idsPrecios: number[] = [];
  const respuestas: unknown[] = [];

  async function entrar(telefono: string) {
    const respuesta = await request(app.getHttpServer())
      .post('/api/seguridad/iniciar-sesion')
      .send({ telefono, contrasena: CONTRASENA_SEMILLA })
      .expect(200);
    return (respuesta.body as RespuestaInicioSesion).tokenAcceso;
  }

  async function obtener(token: string, ruta: string) {
    const respuesta = await request(app.getHttpServer())
      .get(ruta)
      .set('Authorization', `Bearer ${token}`);
    respuestas.push(respuesta.body);
    return respuesta;
  }

  async function enviar(token: string, ruta: string, cuerpo: object) {
    const respuesta = await request(app.getHttpServer())
      .post(ruta)
      .set('Authorization', `Bearer ${token}`)
      .send(cuerpo);
    respuestas.push(respuesta.body);
    if (ruta === RUTA_POR_CLIENTE && (respuesta.status === 200 || respuesta.status === 201)) {
      idsPedidos.add((respuesta.body as PedidoConCliente).id);
    }
    return respuesta;
  }

  async function linea(codigo: string, cantidad: number): Promise<LineaSolicitudPedido> {
    const varianteId = variantes[codigo];
    const respuesta = await request(app.getHttpServer())
      .get(`/api/catalogo/variantes?ids=${varianteId}`)
      .expect(200);
    const precio = (respuesta.body as VarianteCarrito[])[0].precio;
    return { varianteId, cantidad, precioEsperado: precio };
  }

  function pedir(
    token: string,
    clienteId: number,
    lineas: LineaSolicitudPedido[],
    clave: string = randomUUID(),
  ) {
    return enviar(token, RUTA_POR_CLIENTE, { clienteId, lineas, claveIdempotencia: clave });
  }

  async function reservado(codigo: string): Promise<number> {
    return (await prisma.variante.findUniqueOrThrow({ where: { id: variantes[codigo] } }))
      .stockReservado;
  }

  function nombres(pagina: PaginaClientes): string[] {
    return pagina.clientes.map(function (cliente) {
      return cliente.nombre;
    });
  }

  beforeAll(async function () {
    const moduloPrueba: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduloPrueba.createNestApplication<NestExpressApplication>();
    configurarAplicacion(app);
    await app.init();
    prisma = clientePropietario();
    tokenEncargada = await entrar('3000000001');
    tokenEmpacador = await entrar('3000000002');
    tokenDistribuidor = await entrar('3000000003');
    tokenCliente = await entrar('3000000004');
    idDistribuidor = (
      await prisma.usuario.findUniqueOrThrow({ where: usuarioDeEmpresaInicial('3000000003') })
    ).id;
    idEsquina = (await prisma.cliente.findFirstOrThrow({ where: { telefono: '3000000101' } })).id;
    idClienteSemilla = (
      await prisma.cliente.findFirstOrThrow({ where: { usuario: { telefono: '3000000004' } } })
    ).id;
    idInactivo = (
      await prisma.cliente.create({
        data: {
          empresaId: EMPRESA_INICIAL_ID,
          nombre: 'Tienda Cerrada E2E',
          telefono: `${PREFIJO_TELEFONOS}0099`,
          direccion: 'Calle 0',
          activo: false,
        },
      })
    ).id;
    for (const codigo of CODIGOS) {
      const variante = await prisma.variante.findFirstOrThrow({
        where: { producto: { codigo } },
        orderBy: { id: 'asc' },
      });
      variantes[codigo] = variante.id;
      respaldo.push({
        id: variante.id,
        stockActual: variante.stockActual,
        stockReservado: variante.stockReservado,
      });
    }
  });

  afterAll(async function () {
    const ids = [...idsPedidos];
    await prisma.pedidoDetalle.deleteMany({ where: { pedidoId: { in: ids } } });
    await prisma.pedido.deleteMany({ where: { id: { in: ids } } });
    await prisma.precio.deleteMany({ where: { id: { in: idsPrecios } } });
    for (const guardado of respaldo) {
      await prisma.variante.update({
        where: { id: guardado.id },
        data: { stockActual: guardado.stockActual, stockReservado: guardado.stockReservado },
      });
    }
    await prisma.cliente.deleteMany({
      where: { telefono: { startsWith: PREFIJO_TELEFONOS }, usuarioId: null },
    });
    await app.close();
  });

  describe('clientes', function () {
    it('el distribuidor busca por nombre sin distinguir mayúsculas, solo entre activos', async function () {
      const respuesta = await obtener(tokenDistribuidor, `${RUTA_CLIENTES}?busqueda=TIENDA`);

      expect(respuesta.status).toBe(200);
      const pagina = respuesta.body as PaginaClientes;
      expect(nombres(pagina)).toEqual(['Tienda La Esquina']);
      expect(pagina.clientes[0]).toEqual({
        id: idEsquina,
        nombre: 'Tienda La Esquina',
        telefono: '3000000101',
        direccion: 'Calle 10 # 5-20',
        tieneCuenta: false,
        correoContacto: null,
        correoContactoVerificado: false,
      });
      expect(pagina).toMatchObject({ total: 1, pagina: 1, porPagina: 20, totalPaginas: 1 });
    });

    it.each(['3000000101', '300 000 0101', '300-000-0101'])(
      'busca por teléfono comparando solo dígitos (%s)',
      async function (busqueda) {
        const respuesta = await obtener(
          tokenDistribuidor,
          `${RUTA_CLIENTES}?busqueda=${encodeURIComponent(busqueda)}`,
        );

        expect(nombres(respuesta.body as PaginaClientes)).toEqual(['Tienda La Esquina']);
      },
    );

    it('sin búsqueda lista los activos en orden natural y marca quién tiene cuenta', async function () {
      const respuesta = await obtener(tokenEncargada, RUTA_CLIENTES);
      const pagina = respuesta.body as PaginaClientes;

      expect(nombres(pagina)).toEqual([
        'Cliente de prueba',
        'Miscelánea El Centro',
        'Tienda La Esquina',
      ]);
      expect(pagina.clientes[0].tieneCuenta).toBe(true);
      expect(nombres(pagina)).not.toContain('Tienda Cerrada E2E');
    });

    it('obtiene un cliente por id y responde 404 si no existe o está inactivo', async function () {
      const encontrado = await obtener(tokenDistribuidor, `${RUTA_CLIENTES}/${idEsquina}`);
      expect(encontrado.status).toBe(200);
      expect((encontrado.body as ClienteResumen).nombre).toBe('Tienda La Esquina');

      for (const id of [999999, idInactivo]) {
        const respuesta = await obtener(tokenDistribuidor, `${RUTA_CLIENTES}/${id}`);
        expect(respuesta.status).toBe(404);
        expect(respuesta.body).toMatchObject({ message: 'El cliente no existe' });
      }
    });

    it('registra un cliente y el mismo teléfono con espacios responde un 409 genérico (D167)', async function () {
      const creado = await enviar(tokenDistribuidor, RUTA_CLIENTES, {
        nombre: 'Tienda Nueva E2E',
        telefono: TELEFONO_NUEVO,
        direccion: 'Carrera 9 # 9-09',
      });

      expect(creado.status).toBe(201);
      const cliente = creado.body as ClienteResumen;
      expect(cliente).toEqual({
        id: expect.any(Number) as number,
        nombre: 'Tienda Nueva E2E',
        telefono: TELEFONO_NUEVO,
        direccion: 'Carrera 9 # 9-09',
        tieneCuenta: false,
        correoContacto: null,
        correoContactoVerificado: false,
      });

      const repetido = await enviar(tokenEncargada, RUTA_CLIENTES, {
        nombre: 'Otra tienda',
        telefono: '305 988 0010',
        direccion: 'Calle 1',
      });

      expect(repetido.status).toBe(409);
      expect(repetido.body).toEqual({
        statusCode: 409,
        message: MENSAJE_TELEFONO_CLIENTE_NO_DISPONIBLE,
        error: 'Conflict',
      });
      expect(
        await prisma.rechazoTelefonoCliente.findMany({
          where: { telefonoHmac: huellaDe(1, TELEFONO_NUEVO) },
          select: { clienteId: true, operacion: true, telefono: true },
        }),
      ).toEqual([{ clienteId: cliente.id, operacion: 'alta', telefono: null }]);
      expect(await prisma.cliente.count({ where: { telefono: TELEFONO_NUEVO } })).toBe(1);
    });

    it('el teléfono de un empleado responde 409 sin revelar sus datos', async function () {
      const respuesta = await enviar(tokenDistribuidor, RUTA_CLIENTES, {
        nombre: 'Intento',
        telefono: '3000000001',
        direccion: 'Calle 1',
      });

      expect(respuesta.status).toBe(409);
      expect(respuesta.body).toEqual({
        statusCode: 409,
        message: MENSAJE_TELEFONO_CLIENTE_NO_DISPONIBLE,
        error: 'Conflict',
      });
    });

    it('valida el formato con las reglas del registro', async function () {
      const respuesta = await enviar(tokenDistribuidor, RUTA_CLIENTES, {
        nombre: 'Sin teléfono válido',
        telefono: '300abc',
        direccion: '',
      });

      expect(respuesta.status).toBe(400);
      expect((respuesta.body as { message: string[] }).message).toEqual([
        'El teléfono solo puede contener dígitos',
        'La dirección es obligatoria para un cliente',
      ]);
    });
  });

  describe('pedido a nombre de un cliente', function () {
    it('el distribuidor crea un pedido para Tienda La Esquina', async function () {
      const antes = await reservado('P-001');

      const respuesta = await pedir(tokenDistribuidor, idEsquina, [
        await linea('P-001', 2),
        await linea('P-003', 1),
      ]);

      expect(respuesta.status).toBe(201);
      const pedido = respuesta.body as PedidoConCliente;
      expect(pedido).toMatchObject({
        estado: 'pendiente',
        total: 2 * 9900 + 42000,
        cliente: { id: idEsquina, nombre: 'Tienda La Esquina', tieneCuenta: false },
      });
      expect(await reservado('P-001')).toBe(antes + 2);
      const guardado = await prisma.pedido.findUniqueOrThrow({ where: { id: pedido.id } });
      expect(guardado).toMatchObject({
        clienteId: idEsquina,
        creadoPorId: idDistribuidor,
        distribuidorId: null,
        estado: 'pendiente',
        origen: 'persona',
      });
    });

    it('la encargada crea un pedido para el cliente con cuenta y este lo ve en mis pedidos', async function () {
      const respuesta = await pedir(tokenEncargada, idClienteSemilla, [await linea('P-006', 1)]);

      expect(respuesta.status).toBe(201);
      const pedido = respuesta.body as PedidoConCliente;
      expect(pedido.cliente).toMatchObject({ id: idClienteSemilla, tieneCuenta: true });
      const mios = await obtener(tokenCliente, '/api/ventas/mis-pedidos');
      expect(
        (mios.body as PaginaMisPedidos).pedidos.map(function (resumen) {
          return resumen.numero;
        }),
      ).toContain(pedido.numero);
      const detalle = await obtener(tokenCliente, `/api/ventas/mis-pedidos/${pedido.numero}`);
      expect(detalle.status).toBe(200);
    });

    it('un pedido para el cliente nuevo queda a su nombre', async function () {
      const nuevo = await prisma.cliente.findFirstOrThrow({ where: { telefono: TELEFONO_NUEVO } });

      const respuesta = await pedir(tokenDistribuidor, nuevo.id, [await linea('P-001', 1)]);

      expect(respuesta.status).toBe(201);
      expect((respuesta.body as PedidoConCliente).cliente.nombre).toBe('Tienda Nueva E2E');
    });

    it('stock insuficiente responde el mismo 409 de HU-13 y no reserva nada', async function () {
      await prisma.variante.update({
        where: { id: variantes['P-002'] },
        data: { stockActual: 3, stockReservado: 1 },
      });
      const antes = await reservado('P-001');

      const respuesta = await pedir(tokenDistribuidor, idEsquina, [
        await linea('P-001', 1),
        await linea('P-002', 3),
      ]);

      expect(respuesta.status).toBe(409);
      expect(respuesta.body as ErrorStockInsuficiente).toEqual({
        statusCode: 409,
        message: 'Algunos productos no tienen stock suficiente',
        error: 'Conflict',
        lineas: [
          {
            varianteId: variantes['P-002'],
            nombre: 'Trapero de algodón',
            solicitado: 3,
            disponible: 2,
            motivo: 'stock',
          },
        ],
      });
      expect(await reservado('P-001')).toBe(antes);
      expect(await reservado('P-002')).toBe(1);
    });

    it('precio cambiado responde el mismo 409 de HU-13 y no reserva nada', async function () {
      const lineaOlla = await linea('P-003', 1);
      const variante = await prisma.variante.findUniqueOrThrow({
        where: { id: variantes['P-003'] },
        include: { producto: { include: { precios: true } } },
      });
      const nuevo = await prisma.precio.create({
        data: {
          empresaId: EMPRESA_INICIAL_ID,
          productoId: variante.productoId,
          precio: 43000,
          vigenteDesde: new Date(Date.now() - 1000),
          usuarioId: variante.producto.precios[0].usuarioId,
        },
      });
      idsPrecios.push(nuevo.id);
      const antes = await reservado('P-003');

      const respuesta = await pedir(tokenEncargada, idEsquina, [lineaOlla]);

      expect(respuesta.status).toBe(409);
      expect(respuesta.body as ErrorPrecioCambiado).toEqual({
        statusCode: 409,
        message: 'El precio de algunos productos cambió',
        error: 'Conflict',
        lineas: [
          {
            varianteId: variantes['P-003'],
            nombre: 'Olla de aluminio 20 cm',
            precioEsperado: 42000,
            precioActual: 43000,
          },
        ],
      });
      expect(await reservado('P-003')).toBe(antes);
      await prisma.precio.delete({ where: { id: nuevo.id } });
      idsPrecios.pop();
    });

    it('la misma clave del mismo empleado devuelve el pedido existente; de otro empleado, 409', async function () {
      const clave = randomUUID();
      const lineas = [await linea('P-001', 1)];
      const antes = await reservado('P-001');

      const primera = await pedir(tokenDistribuidor, idEsquina, lineas, clave);
      const segunda = await pedir(tokenDistribuidor, idEsquina, lineas, clave);
      const ajena = await pedir(tokenEncargada, idEsquina, lineas, clave);

      expect(primera.status).toBe(201);
      expect(segunda.status).toBe(200);
      expect(segunda.body).toEqual(primera.body);
      expect(await reservado('P-001')).toBe(antes + 1);
      expect(ajena.status).toBe(409);
      expect(ajena.body).toMatchObject({
        message: 'La clave de idempotencia ya se usó en otro pedido',
      });
      expect(await prisma.pedido.count({ where: { claveIdempotencia: clave } })).toBe(1);
    });

    it.each([
      [
        'inexistente',
        function () {
          return 999999;
        },
      ],
      [
        'inactivo',
        function () {
          return idInactivo;
        },
      ],
    ])('un cliente %s responde 400', async function (_caso, clienteId) {
      const antes = await reservado('P-001');

      const respuesta = await pedir(tokenDistribuidor, clienteId(), [await linea('P-001', 1)]);

      expect(respuesta.status).toBe(400);
      expect(respuesta.body).toMatchObject({ message: 'El cliente no existe o está inactivo' });
      expect(await reservado('P-001')).toBe(antes);
    });

    it('valida el formato igual que el pedido del cliente', async function () {
      const sinCliente = await enviar(tokenDistribuidor, RUTA_POR_CLIENTE, {
        lineas: [await linea('P-001', 1)],
        claveIdempotencia: randomUUID(),
      });
      const claveInvalida = await pedir(
        tokenDistribuidor,
        idEsquina,
        [await linea('P-001', 1)],
        'x',
      );
      const repetida = await linea('P-001', 1);
      const repetidas = await pedir(tokenDistribuidor, idEsquina, [repetida, repetida]);

      expect(sinCliente.status).toBe(400);
      expect((sinCliente.body as { message: string[] }).message).toEqual([
        'El cliente es obligatorio',
      ]);
      expect(claveInvalida.status).toBe(400);
      expect(repetidas.status).toBe(400);
    });
  });

  describe('acceso', function () {
    it.each([
      [
        'cliente',
        function () {
          return tokenCliente;
        },
      ],
      [
        'empacador',
        function () {
          return tokenEmpacador;
        },
      ],
    ])(
      '%s recibe 403 en las rutas de clientes y de pedido por cliente',
      async function (_rol, token) {
        expect((await obtener(token(), RUTA_CLIENTES)).status).toBe(403);
        expect((await obtener(token(), `${RUTA_CLIENTES}/${idEsquina}`)).status).toBe(403);
        expect(
          (
            await enviar(token(), RUTA_CLIENTES, {
              nombre: 'X',
              telefono: `${PREFIJO_TELEFONOS}0077`,
              direccion: 'Calle',
            })
          ).status,
        ).toBe(403);
        expect((await pedir(token(), idEsquina, [await linea('P-001', 1)])).status).toBe(403);
      },
    );

    it('sin sesión responde 401', async function () {
      await request(app.getHttpServer()).get(RUTA_CLIENTES).expect(401);
      await request(app.getHttpServer()).get(`${RUTA_CLIENTES}/${idEsquina}`).expect(401);
      await request(app.getHttpServer()).post(RUTA_CLIENTES).send({}).expect(401);
      await request(app.getHttpServer()).post(RUTA_POR_CLIENTE).send({}).expect(401);
    });

    it('ninguna respuesta incluye claves de costo, tampoco para la encargada', function () {
      expect(respuestas.length).toBeGreaterThan(20);
      for (const cuerpo of respuestas) {
        expect(clavesConCosto(cuerpo)).toEqual([]);
      }
    });
  });
});
