import './compra-local';
import 'dotenv/config';
import { randomUUID } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test, TestingModule } from '@nestjs/testing';
import { hash } from 'bcryptjs';
import request from 'supertest';
import type {
  ClienteResumen,
  PaginaClientes,
  RespuestaInicioSesion,
  RolEmpresa,
} from '@almacenity/tipos';
import { MENSAJE_TELEFONO_CLIENTE_NO_DISPONIBLE } from './../src/comun/clientes/telefono-cliente';
import { AppModule } from './../src/app.module';
import { EMPRESA_INICIAL_ID } from './../src/comun/contexto/contexto-peticion';
import { configurarAplicacion } from './../src/comun/configurar-aplicacion';
import type { PrismaClient } from './../src/generated/prisma/client';
import type { RolDeSemilla } from './../prisma/roles-predeterminados';
import { numeroPedidoNuevo } from './numeracion-prueba';
import { asignacionDeRol, clientePropietario, usuarioDeEmpresaInicial } from './propietario';

const CONTRASENA_SEMILLA = process.env.SEMILLA_DUENO_CONTRASENA as string;
const CONTRASENA_PRUEBA = 'clave-perfiles-clientes-1';
const PREFIJO_USUARIO = '3990131';
const PREFIJO_CLIENTE = '3990132';
const RUTA = '/api/ventas/clientes';
const MENSAJE_SIN_PERMISO = 'No tienes permiso para realizar esta acción';
const MENSAJE_INEXISTENTE = 'El cliente no existe';
const MENSAJE_SIN_CLIENTE =
  'Tu usuario no tiene un registro de cliente activo. Comunícate con la bodega para hacer pedidos.';
const MENSAJE_CLIENTE_NO_DISPONIBLE = 'El cliente no existe o está inactivo';
const MENSAJE_REACTIVAR_SOLO_ADMINISTRADOR =
  'Solo el Administrador de la empresa puede reactivar perfiles de clientes';
const USUARIOS_PERMANENTES = [`${PREFIJO_USUARIO}001`, `${PREFIJO_USUARIO}002`];

type Metodo = 'get' | 'post' | 'patch';

describe('Perfiles de clientes: actualizar, desactivar y reactivar (e2e)', function () {
  let app: NestExpressApplication;
  let prisma: PrismaClient;
  let tokenDueno: string;
  let tokenEncargada: string;
  let tokenDistribuidor: string;
  let tokenEmpacador: string;
  let tokenAdminTienda: string;
  let tokenDesarrollador: string;
  let idDueno: number;
  let idAdminTienda: number;
  let contador = 0;

  async function entrar(telefono: string, contrasena = CONTRASENA_SEMILLA) {
    const respuesta = await request(app.getHttpServer())
      .post('/api/seguridad/iniciar-sesion')
      .send({ telefono, contrasena })
      .expect(200);
    return (respuesta.body as RespuestaInicioSesion).tokenAcceso;
  }

  function como(token: string, metodo: Metodo, ruta: string) {
    return request(app.getHttpServer())[metodo](ruta).set('Authorization', `Bearer ${token}`);
  }

  async function crearUsuario(sufijo: string, rol: RolDeSemilla) {
    const telefono = `${PREFIJO_USUARIO}${sufijo}`;
    const usuario = await prisma.usuario.create({
      data: {
        nombre: `Perfiles e2e ${sufijo}`,
        telefono,
        ...(await asignacionDeRol(rol)),
        contrasenaHash: await hash(CONTRASENA_PRUEBA, 4),
      },
    });
    return { id: usuario.id, telefono };
  }

  function telefonoNuevo() {
    contador += 1;
    return `${PREFIJO_CLIENTE}${String(contador).padStart(3, '0')}`;
  }

  async function crearPerfil(
    datos: { activo?: boolean; usuarioId?: number; telefono?: string } = {},
  ) {
    return prisma.cliente.create({
      data: {
        empresaId: EMPRESA_INICIAL_ID,
        nombre: `Perfil e2e ${contador + 1}`,
        telefono: datos.telefono ?? telefonoNuevo(),
        direccion: 'Calle de perfiles 1',
        activo: datos.activo ?? true,
        usuarioId: datos.usuarioId ?? null,
      },
    });
  }

  async function idsDe(token: string, ruta: string) {
    const respuesta = await como(token, 'get', ruta).expect(200);
    return (respuesta.body as PaginaClientes).clientes.map(function (cliente) {
      return cliente.id;
    });
  }

  async function historialDe(clienteId: number) {
    return prisma.clienteEstadoHistorial.findMany({
      where: { clienteId },
      orderBy: { id: 'asc' },
    });
  }

  async function borrarHistorial(clientes: object) {
    await prisma.$transaction(async function (tx) {
      await tx.$executeRawUnsafe(
        'ALTER TABLE "clientes_estado_historial" DISABLE TRIGGER "clientes_estado_historial_inmutable"',
      );
      await tx.clienteEstadoHistorial.deleteMany({ where: { cliente: clientes } });
      await tx.$executeRawUnsafe(
        'ALTER TABLE "clientes_estado_historial" ENABLE TRIGGER "clientes_estado_historial_inmutable"',
      );
    });
  }

  async function limpiar() {
    const cliente = { telefono: { startsWith: PREFIJO_CLIENTE } };
    const usuario = {
      OR: [
        { telefono: { startsWith: PREFIJO_USUARIO, notIn: USUARIOS_PERMANENTES } },
        { telefono: { startsWith: PREFIJO_CLIENTE } },
      ],
    };
    await borrarHistorial({ OR: [cliente, { usuario }] });
    await prisma.pedido.deleteMany({ where: { OR: [{ cliente }, { cliente: { usuario } }] } });
    await prisma.cliente.deleteMany({ where: { OR: [cliente, { usuario }] } });
    await prisma.usuario.deleteMany({ where: usuario });
  }

  beforeAll(async function () {
    const modulo: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = modulo.createNestApplication<NestExpressApplication>();
    configurarAplicacion(app);
    await app.init();
    prisma = clientePropietario();
    await limpiar();
    tokenDueno = await entrar(process.env.SEMILLA_DUENO_TELEFONO as string);
    tokenEncargada = await entrar('3000000001');
    tokenEmpacador = await entrar('3000000002');
    tokenDistribuidor = await entrar('3000000003');
    const adminTienda = await crearUsuario('001', 'administrador_tienda');
    idAdminTienda = adminTienda.id;
    tokenAdminTienda = await entrar(adminTienda.telefono, CONTRASENA_PRUEBA);
    const desarrollador = await crearUsuario('002', 'desarrollador');
    tokenDesarrollador = await entrar(desarrollador.telefono, CONTRASENA_PRUEBA);
    idDueno = (
      await prisma.usuario.findUniqueOrThrow({
        where: usuarioDeEmpresaInicial(process.env.SEMILLA_DUENO_TELEFONO as string),
      })
    ).id;
  });

  afterEach(async function () {
    await limpiar();
    contador = 0;
  });

  afterAll(async function () {
    await prisma.usuario.deleteMany({ where: { telefono: { startsWith: PREFIJO_USUARIO } } });
    await app.close();
  });

  describe('autorización', function () {
    it('sin clientes.gestionar, ni la encargada ni el distribuidor ni el empacador actualizan, listan inactivos, desactivan ni reactivan', async function () {
      const perfil = await crearPerfil();
      for (const token of [tokenEncargada, tokenDistribuidor, tokenEmpacador]) {
        for (const [metodo, ruta] of [
          ['patch', `${RUTA}/${perfil.id}`],
          ['get', `${RUTA}/inactivos`],
          ['post', `${RUTA}/${perfil.id}/desactivar`],
          ['post', `${RUTA}/${perfil.id}/reactivar`],
        ] as [Metodo, string][]) {
          const respuesta = await como(token, metodo, ruta).send({ nombre: 'X' });
          expect(respuesta.status).toBe(403);
          expect((respuesta.body as { message: string }).message).toBe(MENSAJE_SIN_PERMISO);
        }
      }
      expect((await prisma.cliente.findUniqueOrThrow({ where: { id: perfil.id } })).activo).toBe(
        true,
      );
    });

    it('sin sesión responde 401', async function () {
      await request(app.getHttpServer()).post(`${RUTA}/1/desactivar`).expect(401);
    });

    it('el rol Encargada no trae clientes.gestionar por defecto y, si el Administrador se lo asigna, la encargada puede gestionar perfiles (D155)', async function () {
      const roles = (await como(tokenDueno, 'get', '/api/seguridad/roles').expect(200))
        .body as RolEmpresa[];
      const encargada = roles.find(function (rol) {
        return rol.nombre === 'Encargada' && rol.predeterminado;
      }) as RolEmpresa;
      expect(encargada.permisos).not.toContain('clientes.gestionar');
      const perfil = await crearPerfil();

      const conPermiso = (
        await como(tokenDueno, 'patch', `/api/seguridad/roles/${encargada.id}`)
          .send({
            permisos: [...encargada.permisos, 'clientes.gestionar'],
            versionEsperada: encargada.version,
          })
          .expect(200)
      ).body as RolEmpresa;
      try {
        expect(conPermiso.permisos).toContain('clientes.gestionar');
        await como(tokenEncargada, 'patch', `${RUTA}/${perfil.id}`)
          .send({ nombre: 'Corregido por la encargada' })
          .expect(200);
        await como(tokenEncargada, 'post', `${RUTA}/${perfil.id}/desactivar`).expect(204);
        const reactivacion = await como(
          tokenEncargada,
          'post',
          `${RUTA}/${perfil.id}/reactivar`,
        ).expect(403);
        expect((reactivacion.body as { message: string }).message).toBe(
          MENSAJE_REACTIVAR_SOLO_ADMINISTRADOR,
        );
        await como(tokenDueno, 'post', `${RUTA}/${perfil.id}/reactivar`).expect(204);
      } finally {
        await como(tokenDueno, 'patch', `/api/seguridad/roles/${encargada.id}`)
          .send({ permisos: encargada.permisos, versionEsperada: conPermiso.version })
          .expect(200);
      }
      await como(tokenEncargada, 'post', `${RUTA}/${perfil.id}/desactivar`).expect(403);
    });
  });

  describe('reactivación reservada al Administrador de la empresa (D157)', function () {
    it('el Administrador de tienda y el desarrollador, con clientes.gestionar, reciben 403 sin cambiar el perfil ni el historial', async function () {
      const perfil = await crearPerfil({ activo: false });

      for (const token of [tokenAdminTienda, tokenDesarrollador]) {
        const respuesta = await como(token, 'post', `${RUTA}/${perfil.id}/reactivar`).expect(403);
        expect((respuesta.body as { message: string }).message).toBe(
          MENSAJE_REACTIVAR_SOLO_ADMINISTRADOR,
        );
      }

      expect((await prisma.cliente.findUniqueOrThrow({ where: { id: perfil.id } })).activo).toBe(
        false,
      );
      expect(await historialDe(perfil.id)).toEqual([]);
    });

    it('el Administrador de tienda puede desactivar y el Administrador de la empresa reactiva', async function () {
      const perfil = await crearPerfil();

      await como(tokenAdminTienda, 'post', `${RUTA}/${perfil.id}/desactivar`).expect(204);
      await como(tokenDueno, 'post', `${RUTA}/${perfil.id}/reactivar`).expect(204);

      expect((await prisma.cliente.findUniqueOrThrow({ where: { id: perfil.id } })).activo).toBe(
        true,
      );
    });
  });

  describe('auditoría del estado (D159)', function () {
    it('registra quién desactivó y reactivó, y cuándo, sin datos del perfil ni credenciales; los reintentos no agregan filas', async function () {
      const perfil = await crearPerfil();
      const inicio = new Date();

      await como(tokenAdminTienda, 'post', `${RUTA}/${perfil.id}/desactivar`).expect(204);
      await como(tokenAdminTienda, 'post', `${RUTA}/${perfil.id}/desactivar`).expect(204);
      await como(tokenDueno, 'post', `${RUTA}/${perfil.id}/reactivar`).expect(204);
      await como(tokenDueno, 'post', `${RUTA}/${perfil.id}/reactivar`).expect(204);

      const historial = await historialDe(perfil.id);
      expect(
        historial.map(function (fila) {
          return {
            empresaId: fila.empresaId,
            accion: fila.accion,
            realizadoPorId: fila.realizadoPorId,
            origen: fila.origen,
          };
        }),
      ).toEqual([
        {
          empresaId: EMPRESA_INICIAL_ID,
          accion: 'desactivado',
          realizadoPorId: idAdminTienda,
          origen: 'persona',
        },
        {
          empresaId: EMPRESA_INICIAL_ID,
          accion: 'reactivado',
          realizadoPorId: idDueno,
          origen: 'persona',
        },
      ]);
      for (const fila of historial) {
        expect(Object.keys(fila).sort()).toEqual(
          [
            'accion',
            'actualizadoEn',
            'clienteId',
            'creadoEn',
            'empresaId',
            'fecha',
            'id',
            'origen',
            'realizadoPorId',
          ].sort(),
        );
        expect(fila.fecha.getTime()).toBeGreaterThanOrEqual(inicio.getTime() - 1000);
      }
    });

    it('un intento rechazado (403, 404 o 409) no deja registro', async function () {
      const inactivo = await crearPerfil({ activo: false });
      await crearPerfil({ telefono: inactivo.telefono ?? undefined });

      await como(tokenAdminTienda, 'post', `${RUTA}/${inactivo.id}/reactivar`).expect(403);
      await como(tokenDueno, 'post', `${RUTA}/${inactivo.id}/reactivar`).expect(409);
      await como(tokenDueno, 'post', `${RUTA}/2147483647/desactivar`).expect(404);

      expect(await historialDe(inactivo.id)).toEqual([]);
    });

    it('el historial no se modifica ni se borra', async function () {
      const perfil = await crearPerfil();
      await como(tokenDueno, 'post', `${RUTA}/${perfil.id}/desactivar`).expect(204);
      const [fila] = await historialDe(perfil.id);

      await expect(
        prisma.clienteEstadoHistorial.update({
          where: { id: fila.id },
          data: { accion: 'reactivado' },
        }),
      ).rejects.toThrow(/clientes_estado_historial_inmutable/);
      await expect(
        prisma.clienteEstadoHistorial.delete({ where: { id: fila.id } }),
      ).rejects.toThrow(/clientes_estado_historial_inmutable/);
      expect(await historialDe(perfil.id)).toEqual([fila]);
    });
  });

  describe('desactivar', function () {
    it('conserva el perfil, su historial y la cuenta; deja de listarse y no se puede comprar con él', async function () {
      const titular = await crearUsuario('010', 'cliente');
      const perfil = await crearPerfil({ usuarioId: titular.id, telefono: titular.telefono });
      const pedido = await prisma.pedido.create({
        data: {
          empresaId: EMPRESA_INICIAL_ID,
          numero: await numeroPedidoNuevo(prisma),
          clienteId: perfil.id,
          creadoPorId: titular.id,
          total: 9900,
        },
      });
      const tokenTitular = await entrar(titular.telefono, CONTRASENA_PRUEBA);

      await como(tokenAdminTienda, 'post', `${RUTA}/${perfil.id}/desactivar`).expect(204);

      expect(await prisma.pedido.findUniqueOrThrow({ where: { id: pedido.id } })).toEqual(pedido);

      expect(await prisma.cliente.findUniqueOrThrow({ where: { id: perfil.id } })).toMatchObject({
        activo: false,
        usuarioId: titular.id,
        nombre: perfil.nombre,
        telefono: perfil.telefono,
      });
      expect(await prisma.pedido.findUnique({ where: { id: pedido.id } })).not.toBeNull();
      expect((await prisma.usuario.findUniqueOrThrow({ where: { id: titular.id } })).activo).toBe(
        true,
      );
      await entrar(titular.telefono, CONTRASENA_PRUEBA);

      expect(await idsDe(tokenAdminTienda, RUTA)).not.toContain(perfil.id);
      expect(await idsDe(tokenAdminTienda, `${RUTA}/inactivos`)).toContain(perfil.id);
      await como(tokenAdminTienda, 'get', `${RUTA}/${perfil.id}`).expect(404);
      const edicion = await como(tokenAdminTienda, 'patch', `${RUTA}/${perfil.id}`)
        .send({ nombre: 'No aplica' })
        .expect(404);
      expect((edicion.body as { message: string }).message).toBe(MENSAJE_INEXISTENTE);

      const propio = await como(tokenTitular, 'post', '/api/ventas/pedidos')
        .send({
          lineas: [{ varianteId: 1, cantidad: 1, precioEsperado: 1000 }],
          claveIdempotencia: randomUUID(),
        })
        .expect(403);
      expect((propio.body as { message: string }).message).toBe(MENSAJE_SIN_CLIENTE);
      const porEmpleado = await como(tokenEncargada, 'post', '/api/ventas/pedidos/por-cliente')
        .send({
          clienteId: perfil.id,
          lineas: [{ varianteId: 1, cantidad: 1, precioEsperado: 1000 }],
          claveIdempotencia: randomUUID(),
        })
        .expect(400);
      expect((porEmpleado.body as { message: string }).message).toBe(MENSAJE_CLIENTE_NO_DISPONIBLE);
      expect(await prisma.pedido.findUniqueOrThrow({ where: { id: pedido.id } })).toEqual(pedido);
    });

    it('la persona titular sigue consultando el historial de pedidos de su perfil inactivo, con el pedido pendiente intacto (D158)', async function () {
      const titular = await crearUsuario('011', 'cliente');
      const perfil = await crearPerfil({ usuarioId: titular.id, telefono: titular.telefono });
      const pendiente = await prisma.pedido.create({
        data: {
          empresaId: EMPRESA_INICIAL_ID,
          numero: await numeroPedidoNuevo(prisma),
          clienteId: perfil.id,
          creadoPorId: titular.id,
          total: 4500,
        },
      });
      const tokenTitular = await entrar(titular.telefono, CONTRASENA_PRUEBA);

      await como(tokenDueno, 'post', `${RUTA}/${perfil.id}/desactivar`).expect(204);

      const lista = (await como(tokenTitular, 'get', '/api/ventas/mis-pedidos').expect(200))
        .body as { pedidos: { numero: number; estado: string }[]; total: number };
      expect(lista.total).toBe(1);
      expect(lista.pedidos[0]).toMatchObject({ numero: pendiente.numero, estado: 'pendiente' });
      const detalle = (
        await como(tokenTitular, 'get', `/api/ventas/mis-pedidos/${pendiente.numero}`).expect(200)
      ).body as { numero: number; estado: string };
      expect(detalle).toMatchObject({ numero: pendiente.numero, estado: 'pendiente' });
      await como(tokenTitular, 'get', '/api/ventas/mis-pedidos/2147483647').expect(404);

      const otro = await crearUsuario('012', 'cliente');
      await crearPerfil({ usuarioId: otro.id, telefono: otro.telefono });
      const ajeno = await entrar(otro.telefono, CONTRASENA_PRUEBA);
      await como(ajeno, 'get', `/api/ventas/mis-pedidos/${pendiente.numero}`).expect(404);

      expect(await prisma.pedido.findUniqueOrThrow({ where: { id: pendiente.id } })).toEqual(
        pendiente,
      );
    });

    it('es idempotente y responde 404 a un perfil inexistente', async function () {
      const perfil = await crearPerfil({ activo: false });

      await como(tokenDueno, 'post', `${RUTA}/${perfil.id}/desactivar`).expect(204);
      await como(tokenDueno, 'post', `${RUTA}/2147483647/desactivar`).expect(404);
      expect((await prisma.cliente.findUniqueOrThrow({ where: { id: perfil.id } })).activo).toBe(
        false,
      );
    });
  });

  describe('teléfono y reactivación', function () {
    it('el teléfono de un perfil inactivo se puede usar en otro perfil, y reactivar el anterior responde 409 mientras el nuevo esté activo', async function () {
      const anterior = await crearPerfil({ activo: false });

      const creado = (
        await como(tokenAdminTienda, 'post', RUTA)
          .send({ nombre: 'Perfil nuevo', telefono: anterior.telefono, direccion: 'Calle 2' })
          .expect(201)
      ).body as ClienteResumen;
      expect(creado.tieneCuenta).toBe(false);
      expect(
        (await prisma.cliente.findUniqueOrThrow({ where: { id: anterior.id } })).usuarioId,
      ).toBeNull();

      const conflicto = await como(tokenDueno, 'post', `${RUTA}/${anterior.id}/reactivar`).expect(
        409,
      );
      expect(conflicto.body).toEqual({
        statusCode: 409,
        message: MENSAJE_TELEFONO_CLIENTE_NO_DISPONIBLE,
        error: 'Conflict',
      });
      expect((await prisma.cliente.findUniqueOrThrow({ where: { id: anterior.id } })).activo).toBe(
        false,
      );

      await como(tokenAdminTienda, 'post', `${RUTA}/${creado.id}/desactivar`).expect(204);
      await como(tokenDueno, 'post', `${RUTA}/${anterior.id}/reactivar`).expect(204);

      expect(await idsDe(tokenDueno, RUTA)).toContain(anterior.id);
      expect(await idsDe(tokenDueno, `${RUTA}/inactivos`)).toContain(creado.id);
      await como(tokenDueno, 'post', `${RUTA}/${anterior.id}/reactivar`).expect(204);
    });

    it('el registro heredado de HU-12 no vincula una cuenta nueva con un perfil inactivo del mismo teléfono', async function () {
      const inactivo = await crearPerfil({ activo: false });

      await request(app.getHttpServer())
        .post('/api/seguridad/registro')
        .set('X-Forwarded-For', '203.0.113.131')
        .send({
          nombre: 'Registro sobre inactivo',
          telefono: inactivo.telefono,
          direccion: 'Calle 3',
          contrasena: CONTRASENA_PRUEBA,
        })
        .expect(201);

      const cuenta = await prisma.usuario.findUniqueOrThrow({
        where: usuarioDeEmpresaInicial(inactivo.telefono ?? ''),
      });
      expect(await prisma.cliente.findUniqueOrThrow({ where: { id: inactivo.id } })).toMatchObject({
        usuarioId: null,
        activo: false,
      });
      expect(
        await prisma.cliente.findUniqueOrThrow({ where: { usuarioId: cuenta.id } }),
      ).toMatchObject({ activo: true, nombre: 'Registro sobre inactivo' });
    });
  });
});
