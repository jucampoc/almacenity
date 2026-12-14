import 'dotenv/config';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test, TestingModule } from '@nestjs/testing';
import { hash } from 'bcryptjs';
import request from 'supertest';
import type { ClienteFiltroPedidos, Permiso, RespuestaInicioSesion } from '@almacenity/tipos';
import { AppModule } from './../src/app.module';
import { EMPRESA_INICIAL_ID } from './../src/comun/contexto/contexto-peticion';
import { configurarAplicacion } from './../src/comun/configurar-aplicacion';
import { numeroPedidoNuevo } from './numeracion-prueba';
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
const CONTRASENA_PRUEBA = 'clave-clientes-pedidos-1';
const PREFIJO_TELEFONO = '3990008';
const PREFIJO_TELEFONO_CLIENTE = '3990009';
const PREFIJO_NOMBRE = 'Zeta Pedidos';
const DIRECCION = 'Calle reservada 77';
const RUTA = '/api/ventas/pedidos/clientes';
const MENSAJE_SIN_PERMISO = 'No tienes permiso para realizar esta acción';

describe('Clientes para el filtro de pedidos (e2e)', function () {
  let app: NestExpressApplication;
  let prisma: PrismaClient;
  let tokenDueno: string;
  let tokenEncargada: string;
  let tokenEmpacador: string;
  let tokenDistribuidor: string;
  let tokenCliente: string;
  let idEncargada: number;
  let idDistribuidor: number;
  let contadorClientes = 0;

  async function entrar(telefono: string, contrasena = CONTRASENA_SEMILLA) {
    const respuesta = await request(app.getHttpServer())
      .post('/api/seguridad/iniciar-sesion')
      .send({ telefono, contrasena })
      .expect(200);
    return (respuesta.body as RespuestaInicioSesion).tokenAcceso;
  }

  function como(token: string, ruta: string) {
    return request(app.getHttpServer()).get(ruta).set('Authorization', `Bearer ${token}`);
  }

  async function buscar(busqueda: string | null, token = tokenEncargada) {
    const ruta = busqueda === null ? RUTA : `${RUTA}?busqueda=${encodeURIComponent(busqueda)}`;
    const respuesta = await como(token, ruta).expect(200);
    return respuesta.body as ClienteFiltroPedidos[];
  }

  function nombres(clientes: ClienteFiltroPedidos[]) {
    return clientes.map(function (cliente) {
      return cliente.nombre;
    });
  }

  async function crearCliente(nombre: string, activo = true) {
    contadorClientes += 1;
    return prisma.cliente.create({
      data: {
        empresaId: EMPRESA_INICIAL_ID,
        nombre,
        activo,
        telefono: `${PREFIJO_TELEFONO_CLIENTE}${String(contadorClientes).padStart(3, '0')}`,
        direccion: DIRECCION,
      },
    });
  }

  async function crearPedido(clienteId: number, creadoPorId: number) {
    return prisma.pedido.create({
      data: {
        empresaId: EMPRESA_INICIAL_ID,
        numero: await numeroPedidoNuevo(prisma),
        clienteId,
        creadoPorId,
        total: 9900,
      },
    });
  }

  async function crearClienteConPedido(nombre: string, creadoPorId = idEncargada, activo = true) {
    const cliente = await crearCliente(nombre, activo);
    await crearPedido(cliente.id, creadoPorId);
    return cliente;
  }

  async function crearUsuarioPrueba(sufijo: string, rol: RolDeSemilla) {
    const telefono = `${PREFIJO_TELEFONO}${sufijo}`;
    const usuario = await prisma.usuario.create({
      data: {
        nombre: `Clientes pedidos e2e ${sufijo}`,
        telefono,
        ...(await asignacionDeRol(rol)),
        contrasenaHash: await hash(CONTRASENA_PRUEBA, 4),
      },
    });
    return { id: usuario.id, token: await entrar(telefono, CONTRASENA_PRUEBA) };
  }

  function ajustarPermiso(usuarioId: number, permiso: Permiso, tipo: 'concedido' | 'quitado') {
    return ajustarPermisosDePrueba({
      data: { usuarioId, permiso, tipo, asignadoPorId: idEncargada },
    });
  }

  async function limpiar() {
    const cliente = { telefono: { startsWith: PREFIJO_TELEFONO_CLIENTE } };
    const usuario = { telefono: { startsWith: PREFIJO_TELEFONO } };
    await prisma.pedido.deleteMany({ where: { OR: [{ cliente }, { creadoPor: usuario }] } });
    await prisma.cliente.deleteMany({ where: cliente });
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
    await limpiar();
    tokenDueno = await entrar(process.env.SEMILLA_DUENO_TELEFONO as string);
    tokenEncargada = await entrar('3000000001');
    tokenEmpacador = await entrar('3000000002');
    tokenDistribuidor = await entrar('3000000003');
    tokenCliente = await entrar('3000000004');
    idEncargada = (
      await prisma.usuario.findUniqueOrThrow({ where: usuarioDeEmpresaInicial('3000000001') })
    ).id;
    idDistribuidor = (
      await prisma.usuario.findUniqueOrThrow({ where: usuarioDeEmpresaInicial('3000000003') })
    ).id;
  });

  afterEach(async function () {
    await limpiar();
  });

  afterAll(async function () {
    await app.close();
  });

  describe('autorización', function () {
    it('el dueño, la encargada, el distribuidor y el desarrollador acceden', async function () {
      const desarrollador = await crearUsuarioPrueba('001', 'desarrollador');

      for (const token of [tokenDueno, tokenEncargada, tokenDistribuidor, desarrollador.token]) {
        const respuesta = await como(token, RUTA).expect(200);
        expect(Array.isArray(respuesta.body)).toBe(true);
      }
    });

    it.each([
      [
        'empacador',
        function () {
          return tokenEmpacador;
        },
      ],
      [
        'cliente',
        function () {
          return tokenCliente;
        },
      ],
    ])('el %s recibe 403', async function (_rol, token) {
      const respuesta = await como(token(), RUTA).expect(403);

      expect((respuesta.body as { message: string }).message).toBe(MENSAJE_SIN_PERMISO);
    });

    it('sin sesión responde 401', async function () {
      await request(app.getHttpServer()).get(RUTA).expect(401);
    });

    it('conceder pedidos.ver_propios da acceso y quitar pedidos.ver_todos lo retira', async function () {
      const empacador = await crearUsuarioPrueba('002', 'empacador');
      const encargada = await crearUsuarioPrueba('003', 'encargada');
      await como(empacador.token, RUTA).expect(403);
      await como(encargada.token, RUTA).expect(200);

      await ajustarPermiso(empacador.id, 'pedidos.ver_propios', 'concedido');
      await ajustarPermiso(encargada.id, 'pedidos.ver_todos', 'quitado');

      await expect(buscar(null, empacador.token)).resolves.toEqual([]);
      await como(encargada.token, RUTA).expect(403);
    });
  });

  describe('alcance', function () {
    it('con pedidos.ver_todos incluye a los clientes con pedidos de cualquier creador', async function () {
      await crearClienteConPedido(`${PREFIJO_NOMBRE} Alfa`, idEncargada);
      await crearClienteConPedido(`${PREFIJO_NOMBRE} Beta`, idDistribuidor);
      await crearCliente(`${PREFIJO_NOMBRE} Sin pedidos`);

      for (const token of [tokenEncargada, tokenDueno]) {
        await expect(buscar(PREFIJO_NOMBRE, token).then(nombres)).resolves.toEqual([
          `${PREFIJO_NOMBRE} Alfa`,
          `${PREFIJO_NOMBRE} Beta`,
        ]);
      }
    });

    it('con pedidos.ver_propios solo incluye a los clientes de los pedidos que creó', async function () {
      const propio = await crearClienteConPedido(`${PREFIJO_NOMBRE} Propio`, idDistribuidor);
      await crearClienteConPedido(`${PREFIJO_NOMBRE} Ajeno`, idEncargada);
      const mixto = await crearClienteConPedido(`${PREFIJO_NOMBRE} Mixto`, idEncargada);
      await crearPedido(mixto.id, idDistribuidor);

      await expect(buscar(PREFIJO_NOMBRE, tokenDistribuidor)).resolves.toEqual([
        { id: mixto.id, nombre: `${PREFIJO_NOMBRE} Mixto` },
        { id: propio.id, nombre: `${PREFIJO_NOMBRE} Propio` },
      ]);
    });

    it('sin el parámetro, quien solo ve lo propio no recibe clientes ajenos', async function () {
      await crearClienteConPedido(`${PREFIJO_NOMBRE} Ajeno`, idEncargada);
      const distribuidor = await crearUsuarioPrueba('004', 'distribuidor');

      await expect(buscar(null, distribuidor.token)).resolves.toEqual([]);
    });

    it('nunca incluye clientes sin pedidos', async function () {
      await crearCliente(`${PREFIJO_NOMBRE} Sin pedidos`);

      await expect(buscar(PREFIJO_NOMBRE)).resolves.toEqual([]);
    });

    it('incluye clientes inactivos con pedidos visibles', async function () {
      await crearClienteConPedido(`${PREFIJO_NOMBRE} Inactivo`, idDistribuidor, false);

      await expect(buscar(PREFIJO_NOMBRE).then(nombres)).resolves.toEqual([
        `${PREFIJO_NOMBRE} Inactivo`,
      ]);
      await expect(buscar(PREFIJO_NOMBRE, tokenDistribuidor).then(nombres)).resolves.toEqual([
        `${PREFIJO_NOMBRE} Inactivo`,
      ]);
    });

    it('incluye clientes cuyos pedidos están cancelados', async function () {
      const cliente = await crearCliente(`${PREFIJO_NOMBRE} Cancelado`);
      await prisma.pedido.create({
        data: {
          empresaId: EMPRESA_INICIAL_ID,
          numero: await numeroPedidoNuevo(prisma),
          clienteId: cliente.id,
          creadoPorId: idEncargada,
          total: 9900,
          estado: 'cancelado',
        },
      });

      await expect(buscar(PREFIJO_NOMBRE).then(nombres)).resolves.toEqual([
        `${PREFIJO_NOMBRE} Cancelado`,
      ]);
    });

    it('conceder pedidos.ver_todos amplía el alcance con el mismo token', async function () {
      const distribuidor = await crearUsuarioPrueba('005', 'distribuidor');
      await crearClienteConPedido(`${PREFIJO_NOMBRE} Ajeno`, idEncargada);
      await expect(buscar(PREFIJO_NOMBRE, distribuidor.token)).resolves.toEqual([]);

      await ajustarPermiso(distribuidor.id, 'pedidos.ver_todos', 'concedido');

      await expect(buscar(PREFIJO_NOMBRE, distribuidor.token).then(nombres)).resolves.toEqual([
        `${PREFIJO_NOMBRE} Ajeno`,
      ]);
    });

    it('quitar pedidos.ver_todos y conceder ver_propios limita a lo que creó', async function () {
      const encargada = await crearUsuarioPrueba('006', 'encargada');
      await crearClienteConPedido(`${PREFIJO_NOMBRE} Ajeno`, idEncargada);
      await crearClienteConPedido(`${PREFIJO_NOMBRE} Propio`, encargada.id);
      await ajustarPermiso(encargada.id, 'pedidos.ver_todos', 'quitado');
      await ajustarPermiso(encargada.id, 'pedidos.ver_propios', 'concedido');

      await expect(buscar(PREFIJO_NOMBRE, encargada.token).then(nombres)).resolves.toEqual([
        `${PREFIJO_NOMBRE} Propio`,
      ]);
    });
  });

  describe('datos devueltos', function () {
    it('solo expone id y nombre, sin teléfono ni dirección', async function () {
      const cliente = await crearClienteConPedido(`${PREFIJO_NOMBRE} Privado`);

      const respuesta = await como(
        tokenEncargada,
        `${RUTA}?busqueda=${encodeURIComponent(`${PREFIJO_NOMBRE} Privado`)}`,
      ).expect(200);

      expect(respuesta.body).toEqual([{ id: cliente.id, nombre: `${PREFIJO_NOMBRE} Privado` }]);
      expect(respuesta.text).not.toContain(cliente.telefono);
      expect(respuesta.text).not.toContain(DIRECCION);
    });

    it('no busca por teléfono', async function () {
      const cliente = await crearClienteConPedido(`${PREFIJO_NOMBRE} Telefono`);

      await expect(buscar(cliente.telefono)).resolves.toEqual([]);
      await expect(buscar((cliente.telefono ?? '').slice(-6))).resolves.toEqual([]);
    });

    it('consultar no modifica clientes ni pedidos', async function () {
      const cliente = await crearClienteConPedido(`${PREFIJO_NOMBRE} Intacto`);
      const antes = await prisma.cliente.findUniqueOrThrow({
        where: { id: cliente.id },
        include: { pedidos: true },
      });

      await buscar(PREFIJO_NOMBRE);

      await expect(
        prisma.cliente.findUniqueOrThrow({ where: { id: cliente.id }, include: { pedidos: true } }),
      ).resolves.toEqual(antes);
    });
  });

  describe('búsqueda', function () {
    it('busca por parte del nombre sin distinguir mayúsculas y recorta espacios', async function () {
      await crearClienteConPedido(`${PREFIJO_NOMBRE} Norte`);
      await crearClienteConPedido(`${PREFIJO_NOMBRE} Sur`);

      await expect(buscar('  zeta pedidos no  ').then(nombres)).resolves.toEqual([
        `${PREFIJO_NOMBRE} Norte`,
      ]);
      await expect(buscar('PEDIDOS S').then(nombres)).resolves.toEqual([`${PREFIJO_NOMBRE} Sur`]);
    });

    it('sin coincidencias devuelve una lista vacía', async function () {
      await crearClienteConPedido(`${PREFIJO_NOMBRE} Norte`);

      await expect(buscar('Nombre inexistente xyz')).resolves.toEqual([]);
    });

    it('trata % y _ como texto literal', async function () {
      await crearClienteConPedido(`${PREFIJO_NOMBRE} 100% algodón`);
      await crearClienteConPedido(`${PREFIJO_NOMBRE} sin signo`);

      await expect(buscar(`${PREFIJO_NOMBRE} 100%`).then(nombres)).resolves.toEqual([
        `${PREFIJO_NOMBRE} 100% algodón`,
      ]);
      const conPorcentaje = await buscar('%');
      expect(nombres(conPorcentaje)).toContain(`${PREFIJO_NOMBRE} 100% algodón`);
      expect(
        nombres(conPorcentaje).every(function (nombre) {
          return nombre.includes('%');
        }),
      ).toBe(true);
      expect(
        nombres(await buscar('_')).every(function (nombre) {
          return nombre.includes('_');
        }),
      ).toBe(true);
    });

    it('devuelve hasta 10 coincidencias en orden natural', async function () {
      for (const indice of [12, 3, 10, 1, 11, 2, 9, 4, 8, 5, 7, 6]) {
        await crearClienteConPedido(`${PREFIJO_NOMBRE} ${indice}`);
      }

      await expect(buscar(PREFIJO_NOMBRE).then(nombres)).resolves.toEqual(
        Array.from({ length: 10 }, function (_valor, indice) {
          return `${PREFIJO_NOMBRE} ${indice + 1}`;
        }),
      );
    });

    it('sin el parámetro o con búsqueda vacía devuelve como máximo 10 clientes', async function () {
      for (let indice = 1; indice <= 12; indice++) {
        await crearClienteConPedido(`${PREFIJO_NOMBRE} ${indice}`);
      }

      await expect(buscar(null)).resolves.toHaveLength(10);
      await expect(buscar('')).resolves.toHaveLength(10);
      await expect(buscar('   ')).resolves.toHaveLength(10);
    });

    it.each([`?busqueda=${'a'.repeat(101)}`, '?busqueda=a&busqueda=b'])(
      'rechaza %s con 400',
      async function (consulta) {
        await como(tokenEncargada, `${RUTA}${consulta}`).expect(400);
      },
    );

    it('acepta una búsqueda de 100 caracteres', async function () {
      await expect(buscar('a'.repeat(100))).resolves.toEqual([]);
    });
  });

  describe('cliente por id', function () {
    const MENSAJE_INEXISTENTE = 'El cliente no existe';

    function ruta(id: number | string) {
      return `${RUTA}/${id}`;
    }

    async function obtener(id: number | string, token = tokenEncargada) {
      const respuesta = await como(token, ruta(id)).expect(200);
      return respuesta.body as ClienteFiltroPedidos;
    }

    async function noEncontrado(id: number | string, token = tokenEncargada) {
      const respuesta = await como(token, ruta(id)).expect(404);
      expect((respuesta.body as { message: string }).message).toBe(MENSAJE_INEXISTENTE);
    }

    describe('autorización', function () {
      it('el dueño, la encargada y el desarrollador resuelven un cliente con pedidos', async function () {
        const desarrollador = await crearUsuarioPrueba('010', 'desarrollador');
        const cliente = await crearClienteConPedido(`${PREFIJO_NOMBRE} Acceso`);

        for (const token of [tokenDueno, tokenEncargada, desarrollador.token]) {
          await expect(obtener(cliente.id, token)).resolves.toEqual({
            id: cliente.id,
            nombre: `${PREFIJO_NOMBRE} Acceso`,
          });
        }
      });

      it.each([
        [
          'empacador',
          function () {
            return tokenEmpacador;
          },
        ],
        [
          'cliente',
          function () {
            return tokenCliente;
          },
        ],
      ])('el %s recibe 403 aunque el cliente tenga pedidos', async function (_rol, token) {
        const cliente = await crearClienteConPedido(`${PREFIJO_NOMBRE} Prohibido`);

        const respuesta = await como(token(), ruta(cliente.id)).expect(403);

        expect((respuesta.body as { message: string }).message).toBe(MENSAJE_SIN_PERMISO);
        expect(respuesta.text).not.toContain(`${PREFIJO_NOMBRE} Prohibido`);
      });

      it('sin sesión responde 401', async function () {
        const cliente = await crearClienteConPedido(`${PREFIJO_NOMBRE} Anonimo`);

        await request(app.getHttpServer()).get(ruta(cliente.id)).expect(401);
      });

      it('conceder pedidos.ver_propios da acceso y quitar pedidos.ver_todos lo retira', async function () {
        const empacador = await crearUsuarioPrueba('011', 'empacador');
        const encargada = await crearUsuarioPrueba('012', 'encargada');
        const propio = await crearClienteConPedido(`${PREFIJO_NOMBRE} Empaque`, empacador.id);
        await como(empacador.token, ruta(propio.id)).expect(403);
        await como(encargada.token, ruta(propio.id)).expect(200);

        await ajustarPermiso(empacador.id, 'pedidos.ver_propios', 'concedido');
        await ajustarPermiso(encargada.id, 'pedidos.ver_todos', 'quitado');

        await expect(obtener(propio.id, empacador.token)).resolves.toEqual({
          id: propio.id,
          nombre: `${PREFIJO_NOMBRE} Empaque`,
        });
        await como(encargada.token, ruta(propio.id)).expect(403);
      });
    });

    describe('alcance', function () {
      it('con pedidos.ver_todos resuelve clientes con pedidos de cualquier creador', async function () {
        const deDistribuidor = await crearClienteConPedido(
          `${PREFIJO_NOMBRE} Del distribuidor`,
          idDistribuidor,
        );

        await expect(obtener(deDistribuidor.id)).resolves.toEqual({
          id: deDistribuidor.id,
          nombre: `${PREFIJO_NOMBRE} Del distribuidor`,
        });
      });

      it('con pedidos.ver_propios resuelve los suyos y responde 404 a los ajenos', async function () {
        const propio = await crearClienteConPedido(`${PREFIJO_NOMBRE} Propio`, idDistribuidor);
        const ajeno = await crearClienteConPedido(`${PREFIJO_NOMBRE} Ajeno`, idEncargada);
        const mixto = await crearClienteConPedido(`${PREFIJO_NOMBRE} Mixto`, idEncargada);
        await crearPedido(mixto.id, idDistribuidor);

        await expect(obtener(propio.id, tokenDistribuidor)).resolves.toEqual({
          id: propio.id,
          nombre: `${PREFIJO_NOMBRE} Propio`,
        });
        await expect(obtener(mixto.id, tokenDistribuidor)).resolves.toEqual({
          id: mixto.id,
          nombre: `${PREFIJO_NOMBRE} Mixto`,
        });
        const respuesta = await como(tokenDistribuidor, ruta(ajeno.id)).expect(404);
        expect((respuesta.body as { message: string }).message).toBe(MENSAJE_INEXISTENTE);
        expect(respuesta.text).not.toContain(`${PREFIJO_NOMBRE} Ajeno`);
      });

      it('un cliente existente sin pedidos responde 404 incluso con pedidos.ver_todos', async function () {
        const cliente = await crearCliente(`${PREFIJO_NOMBRE} Sin pedidos`);

        await noEncontrado(cliente.id);
        await noEncontrado(cliente.id, tokenDueno);
      });

      it('resuelve clientes inactivos con pedidos visibles', async function () {
        const inactivo = await crearClienteConPedido(
          `${PREFIJO_NOMBRE} Inactivo`,
          idDistribuidor,
          false,
        );

        for (const token of [tokenEncargada, tokenDistribuidor]) {
          await expect(obtener(inactivo.id, token)).resolves.toEqual({
            id: inactivo.id,
            nombre: `${PREFIJO_NOMBRE} Inactivo`,
          });
        }
      });

      it('resuelve clientes cuyos pedidos visibles están cancelados', async function () {
        const cliente = await crearCliente(`${PREFIJO_NOMBRE} Cancelado`);
        await prisma.pedido.create({
          data: {
            empresaId: EMPRESA_INICIAL_ID,
            numero: await numeroPedidoNuevo(prisma),
            clienteId: cliente.id,
            creadoPorId: idDistribuidor,
            total: 9900,
            estado: 'cancelado',
          },
        });

        await expect(obtener(cliente.id, tokenDistribuidor)).resolves.toEqual({
          id: cliente.id,
          nombre: `${PREFIJO_NOMBRE} Cancelado`,
        });
      });

      it('conceder pedidos.ver_todos amplía el alcance con el mismo token', async function () {
        const distribuidor = await crearUsuarioPrueba('013', 'distribuidor');
        const ajeno = await crearClienteConPedido(`${PREFIJO_NOMBRE} Ajeno`, idEncargada);
        await noEncontrado(ajeno.id, distribuidor.token);

        await ajustarPermiso(distribuidor.id, 'pedidos.ver_todos', 'concedido');

        await expect(obtener(ajeno.id, distribuidor.token)).resolves.toEqual({
          id: ajeno.id,
          nombre: `${PREFIJO_NOMBRE} Ajeno`,
        });
      });

      it('coincide con la búsqueda: lo que se resuelve por id también aparece al buscar', async function () {
        const propio = await crearClienteConPedido(`${PREFIJO_NOMBRE} Coherente`, idDistribuidor);
        const ajeno = await crearClienteConPedido(`${PREFIJO_NOMBRE} Oculto`, idEncargada);

        await expect(buscar(PREFIJO_NOMBRE, tokenDistribuidor)).resolves.toEqual([
          { id: propio.id, nombre: `${PREFIJO_NOMBRE} Coherente` },
        ]);
        await obtener(propio.id, tokenDistribuidor);
        await noEncontrado(ajeno.id, tokenDistribuidor);
      });
    });

    describe('respuesta', function () {
      it('devuelve únicamente id y nombre, sin teléfono ni dirección', async function () {
        const cliente = await crearClienteConPedido(`${PREFIJO_NOMBRE} Privado`);

        const respuesta = await como(tokenEncargada, ruta(cliente.id)).expect(200);

        expect(respuesta.body).toEqual({ id: cliente.id, nombre: `${PREFIJO_NOMBRE} Privado` });
        expect(Object.keys(respuesta.body as object).sort()).toEqual(['id', 'nombre']);
        expect(respuesta.text).not.toContain(cliente.telefono);
        expect(respuesta.text).not.toContain(DIRECCION);
      });

      it.each([99999999, 0, -1, 2147483648, 99999999999])(
        'el cliente inexistente %s responde 404',
        async function (id) {
          await noEncontrado(id);
        },
      );
    });

    describe('validación del id', function () {
      it.each(['abc', '1.5', '2e3', '1a', '%20', '0x10'])(
        'el id %s responde 400',
        async function (id) {
          const respuesta = await como(tokenEncargada, ruta(id)).expect(400);

          expect((respuesta.body as { message: string[] }).message).toEqual([
            'El id debe ser un número entero',
          ]);
        },
      );

      it('la búsqueda sin id sigue respondiendo una lista', async function () {
        const cliente = await crearClienteConPedido(`${PREFIJO_NOMBRE} Lista`);

        await expect(buscar(`${PREFIJO_NOMBRE} Lista`)).resolves.toEqual([
          { id: cliente.id, nombre: `${PREFIJO_NOMBRE} Lista` },
        ]);
      });
    });
  });
});
