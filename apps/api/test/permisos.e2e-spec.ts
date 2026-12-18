import 'dotenv/config';
import { randomUUID } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test, TestingModule } from '@nestjs/testing';
import { hash } from 'bcryptjs';
import request from 'supertest';
import {
  PERMISOS,
  PERMISOS_ROL_PREDETERMINADO,
  type CatalogoPermisos,
  type PaginaHistorialPermisos,
  type PedidoCliente,
  type PermisosUsuario,
  type PerfilUsuario,
  type RespuestaInicioSesion,
} from '@almacenity/tipos';
import { AppModule } from './../src/app.module';
import { configurarAplicacion } from './../src/comun/configurar-aplicacion';
import { cambiarUsuarioComoDesarrollador } from './acceso-desarrollador';
import { clavesConCosto } from './detector-claves';
import { EMPRESA_INICIAL_ID } from './../src/comun/contexto/contexto-peticion';
import {
  ajustarPermisosDePrueba,
  asignacionDeRol,
  borrarHistorialPermisosDePrueba,
  clientePropietario,
  quitarAjustesDePrueba,
} from './propietario';
import type { PrismaClient } from './../src/generated/prisma/client';
import { PrismaService } from './../src/prisma/prisma.service';
import type { RolDeSemilla } from './../prisma/roles-predeterminados';

const CONTRASENA_SEMILLA = process.env.SEMILLA_DUENO_CONTRASENA as string;
const CONTRASENA_PRUEBA = 'clave-permisos-1';
const PREFIJO_TELEFONO = '3990002';
const TELEFONO_DESARROLLADOR = `${PREFIJO_TELEFONO}001`;
const TELEFONO_DUENO = `${PREFIJO_TELEFONO}002`;
const TELEFONO_EMPACADOR = `${PREFIJO_TELEFONO}003`;
const TELEFONO_ENCARGADA = `${PREFIJO_TELEFONO}004`;
const MENSAJE_SIN_PERMISO = 'No tienes permiso para realizar esta acción';

type Metodo = 'get' | 'post' | 'put' | 'patch';

interface Ruta {
  metodo: Metodo;
  ruta: string;
}

interface EstadoVariante {
  id: number;
  stockActual: number;
  stockReservado: number;
}

describe('Permisos (e2e)', function () {
  let app: NestExpressApplication;
  let prisma: PrismaClient;
  let tokenDuenoSemilla: string;
  let tokenEncargada: string;
  let tokenEmpacador: string;
  let tokenDistribuidor: string;
  let tokenCliente: string;
  let tokenDesarrollador: string;
  let tokenDueno: string;
  let tokenEmpacadorPrueba: string;
  let idDesarrollador: number;
  let idDueno: number;
  let idEmpacadorPrueba: number;
  let idEncargadaPrueba: number;
  let idToalla: number;
  let idEscoba: number;
  let respaldo: EstadoVariante;
  const idsPedidos = new Set<number>();

  async function entrar(telefono: string, contrasena = CONTRASENA_SEMILLA) {
    const respuesta = await request(app.getHttpServer())
      .post('/api/seguridad/iniciar-sesion')
      .send({ telefono, contrasena })
      .expect(200);
    return respuesta.body as RespuestaInicioSesion;
  }

  function llamar(metodo: Metodo, ruta: string, token: string, cuerpo?: object) {
    const peticion = request(app.getHttpServer())
      [metodo](ruta)
      .set('Authorization', `Bearer ${token}`);
    return cuerpo ? peticion.send(cuerpo) : peticion;
  }

  async function crearUsuarioPrueba(telefono: string, rol: RolDeSemilla, nombre: string) {
    const usuario = await prisma.usuario.create({
      data: {
        nombre,
        telefono,
        ...(await asignacionDeRol(rol)),
        contrasenaHash: await hash(CONTRASENA_PRUEBA, 4),
      },
    });
    return usuario.id;
  }

  function ajustar(usuarioId: number, permiso: string, tipo: 'concedido' | 'quitado') {
    return ajustarPermisosDePrueba({ data: { usuarioId, permiso, tipo } });
  }

  async function crearPedidoCliente(): Promise<PedidoCliente> {
    const creado = await llamar('post', '/api/ventas/pedidos', tokenCliente, {
      lineas: [{ varianteId: idEscoba, cantidad: 1, precioEsperado: 9900 }],
      claveIdempotencia: randomUUID(),
    }).expect(201);
    const pedido = creado.body as PedidoCliente;
    idsPedidos.add(pedido.id);
    return pedido;
  }

  async function versionDe(numero: number, token: string): Promise<string> {
    const respuesta = await llamar('get', `/api/ventas/pedidos/${numero}`, token).expect(200);
    return (respuesta.body as { version: string }).version;
  }

  async function limpiarUsuariosPrueba() {
    const usuarios = await prisma.usuario.findMany({
      where: { telefono: { startsWith: PREFIJO_TELEFONO } },
      select: { id: true },
    });
    const ids = usuarios.map(function (usuario) {
      return usuario.id;
    });
    await borrarHistorialPermisosDePrueba({
      OR: [{ usuarioId: { in: ids } }, { realizadoPorId: { in: ids } }],
    });
    await quitarAjustesDePrueba({
      where: { OR: [{ usuarioId: { in: ids } }, { asignadoPorId: { in: ids } }] },
    });
    await prisma.cliente.deleteMany({ where: { usuarioId: { in: ids } } });
    await prisma.usuario.deleteMany({ where: { id: { in: ids } } });
  }

  beforeAll(async function () {
    const moduloPrueba: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduloPrueba.createNestApplication<NestExpressApplication>();
    configurarAplicacion(app);
    await app.init();
    process.env.CENTRAL_ORIGEN = '';
    prisma = clientePropietario();
    await limpiarUsuariosPrueba();

    idDesarrollador = await crearUsuarioPrueba(
      TELEFONO_DESARROLLADOR,
      'desarrollador',
      'Desarrollador e2e',
    );
    idDueno = await crearUsuarioPrueba(TELEFONO_DUENO, 'dueno', 'Dueño e2e');
    idEmpacadorPrueba = await crearUsuarioPrueba(TELEFONO_EMPACADOR, 'empacador', 'Empacador e2e');
    idEncargadaPrueba = await crearUsuarioPrueba(TELEFONO_ENCARGADA, 'encargada', 'Encargada e2e');

    tokenDuenoSemilla = (await entrar(process.env.SEMILLA_DUENO_TELEFONO as string)).tokenAcceso;
    tokenEncargada = (await entrar('3000000001')).tokenAcceso;
    tokenEmpacador = (await entrar('3000000002')).tokenAcceso;
    tokenDistribuidor = (await entrar('3000000003')).tokenAcceso;
    tokenCliente = (await entrar('3000000004')).tokenAcceso;
    tokenDesarrollador = (await entrar(TELEFONO_DESARROLLADOR, CONTRASENA_PRUEBA)).tokenAcceso;
    tokenDueno = (await entrar(TELEFONO_DUENO, CONTRASENA_PRUEBA)).tokenAcceso;
    tokenEmpacadorPrueba = (await entrar(TELEFONO_EMPACADOR, CONTRASENA_PRUEBA)).tokenAcceso;

    idToalla = (
      await prisma.producto.findUniqueOrThrow({
        where: { empresaId_codigo: { empresaId: EMPRESA_INICIAL_ID, codigo: 'P-007' } },
      })
    ).id;
    const escoba = await prisma.variante.findFirstOrThrow({
      where: { producto: { codigo: 'P-001' } },
      orderBy: { id: 'asc' },
    });
    idEscoba = escoba.id;
    respaldo = {
      id: escoba.id,
      stockActual: escoba.stockActual,
      stockReservado: escoba.stockReservado,
    };
  });

  afterEach(async function () {
    const ids = [...idsPedidos];
    await prisma.factura.deleteMany({ where: { pedidoId: { in: ids } } });
    await prisma.pedidoDetalle.deleteMany({ where: { pedidoId: { in: ids } } });
    await prisma.pedido.deleteMany({ where: { id: { in: ids } } });
    idsPedidos.clear();
    await prisma.variante.update({
      where: { id: respaldo.id },
      data: { stockActual: respaldo.stockActual, stockReservado: respaldo.stockReservado },
    });
    await quitarAjustesDePrueba({
      where: { usuarioId: { in: [idDueno, idEmpacadorPrueba] } },
    });
  });

  afterAll(async function () {
    await limpiarUsuariosPrueba();
    await app.close();
  });

  describe('dueño', function () {
    it('alcanza productos, usuarios, alertas, historial y pedidos de cualquiera, y factura', async function () {
      await llamar('get', '/api/inventario/productos', tokenDueno).expect(200);
      await llamar('get', `/api/inventario/productos/${idToalla}`, tokenDueno).expect(200);
      await llamar('get', '/api/inventario/categorias', tokenDueno).expect(200);
      await llamar('get', '/api/inventario/alertas-stock', tokenDueno).expect(200);
      await llamar('get', `/api/inventario/productos/${idToalla}/movimientos`, tokenDueno).expect(
        200,
      );
      await llamar('get', '/api/seguridad/usuarios', tokenDueno).expect(200);

      const pedido = await crearPedidoCliente();
      await llamar('get', `/api/ventas/pedidos/${pedido.numero}`, tokenDueno).expect(200);
      await llamar('post', `/api/ventas/pedidos/${pedido.numero}/facturar`, tokenDueno, {
        formaPago: 'contado',
        versionEsperada: await versionDe(pedido.numero, tokenDueno),
      }).expect(201);
    });

    it('edita y cancela pedidos de cualquiera', async function () {
      const pedido = await crearPedidoCliente();

      await llamar('post', `/api/ventas/pedidos/${pedido.numero}/cancelar`, tokenDueno, {
        motivo: 'Prueba de permisos',
        versionEsperada: await versionDe(pedido.numero, tokenDueno),
      }).expect(200);
    });

    it.each([
      { metodo: 'post', ruta: '/api/inventario/categorias' },
      { metodo: 'put', ruta: '/api/inventario/productos/1/ubicacion' },
      { metodo: 'post', ruta: '/api/inventario/movimientos/entradas' },
      { metodo: 'post', ruta: '/api/inventario/movimientos/salidas' },
      { metodo: 'post', ruta: '/api/ventas/pedidos/por-cliente' },
      { metodo: 'post', ruta: '/api/ventas/pedidos' },
      { metodo: 'get', ruta: '/api/ventas/mis-pedidos' },
    ] as Ruta[])('recibe 403 en $metodo $ruta', async function ({ metodo, ruta }: Ruta) {
      const respuesta = await llamar(metodo, ruta, tokenDueno, {}).expect(403);
      expect((respuesta.body as { message: string }).message).toBe(MENSAJE_SIN_PERMISO);
    });

    it('el dueño de la semilla tiene el mismo acceso', async function () {
      await llamar('get', '/api/seguridad/usuarios', tokenDuenoSemilla).expect(200);
      await llamar('get', '/api/inventario/ubicaciones', tokenDuenoSemilla).expect(200);
      await llamar('get', '/api/ventas/clientes', tokenDuenoSemilla).expect(200);
    });
  });

  describe('desarrollador', function () {
    it('su perfil trae solo los permisos de plataforma (D156)', async function () {
      const respuesta = await llamar('get', '/api/seguridad/perfil', tokenDesarrollador).expect(
        200,
      );

      expect((respuesta.body as PerfilUsuario).permisos).toEqual(['permisos.administrar']);
    });

    it.each([
      { metodo: 'get', ruta: '/api/inventario/productos' },
      { metodo: 'get', ruta: '/api/inventario/categorias' },
      { metodo: 'get', ruta: '/api/inventario/ubicaciones' },
      { metodo: 'get', ruta: '/api/inventario/alertas-stock' },
      { metodo: 'get', ruta: '/api/inventario/alertas-stock/resumen' },
      { metodo: 'get', ruta: '/api/seguridad/usuarios' },
      { metodo: 'get', ruta: '/api/ventas/clientes' },
      { metodo: 'post', ruta: '/api/inventario/categorias' },
      { metodo: 'post', ruta: '/api/inventario/productos' },
      { metodo: 'post', ruta: '/api/inventario/movimientos/entradas' },
      { metodo: 'post', ruta: '/api/inventario/movimientos/salidas' },
      { metodo: 'post', ruta: '/api/inventario/movimientos/ajustes' },
      { metodo: 'post', ruta: '/api/ventas/pedidos/por-cliente' },
      { metodo: 'post', ruta: '/api/ventas/clientes' },
    ] as Ruta[])('recibe 403 en $metodo $ruta', async function ({ metodo, ruta }: Ruta) {
      const respuesta = await llamar(metodo, ruta, tokenDesarrollador, {}).expect(403);
      expect((respuesta.body as { message: string }).message).toBe(MENSAJE_SIN_PERMISO);
    });

    it('no ve, factura ni cancela un pedido con cuerpos válidos, y el pedido no cambia', async function () {
      const { numero } = await crearPedidoCliente();
      const versionEsperada = await versionDe(numero, tokenDueno);
      const donde = { where: { empresaId_numero: { empresaId: EMPRESA_INICIAL_ID, numero } } };
      const antes = await prisma.pedido.findUniqueOrThrow(donde);

      await llamar('get', `/api/ventas/pedidos/${numero}`, tokenDesarrollador).expect(403);
      await llamar('post', `/api/ventas/pedidos/${numero}/facturar`, tokenDesarrollador, {
        formaPago: 'contado',
        versionEsperada,
      }).expect(403);
      await llamar('post', `/api/ventas/pedidos/${numero}/cancelar`, tokenDesarrollador, {
        motivo: 'Prueba de permisos',
        versionEsperada,
      }).expect(403);

      expect(await prisma.pedido.findUniqueOrThrow(donde)).toEqual(antes);
      expect(await prisma.factura.count({ where: { pedidoId: antes.id } })).toBe(0);
    });

    it('no tiene rol de empresa', async function () {
      expect(
        await prisma.usuario.findUniqueOrThrow({
          where: { id: idDesarrollador },
          select: { clase: true, rolId: true },
        }),
      ).toEqual({ clase: 'desarrollador', rolId: null });
    });
  });

  describe('usuarios desarrolladores', function () {
    it('el dueño no puede invitar a un desarrollador: el rol antiguo ya no se acepta', async function () {
      const respuesta = await llamar('post', '/api/seguridad/usuarios/invitaciones', tokenDueno, {
        nombre: 'Intruso',
        telefono: `${PREFIJO_TELEFONO}010`,
        correo: 'intruso@permisos-e2e.test',
        rol: 'desarrollador',
      }).expect(400);

      expect((respuesta.body as { message: string[] }).message).toContain(
        'La propiedad rol no está permitida',
      );
      expect(await prisma.usuario.count({ where: { telefono: `${PREFIJO_TELEFONO}010` } })).toBe(0);
    });

    it('el dueño no puede editar, desactivar ni restablecer la contraseña de un desarrollador', async function () {
      await llamar('patch', `/api/seguridad/usuarios/${idDesarrollador}`, tokenDueno, {
        nombre: 'Renombrado',
      }).expect(403);
      await llamar('patch', `/api/seguridad/usuarios/${idDesarrollador}`, tokenDueno, {
        activo: false,
      }).expect(403);
      await llamar(
        'post',
        `/api/seguridad/usuarios/${idDesarrollador}/restablecimiento`,
        tokenDueno,
        {},
      ).expect(404);
      await llamar('put', `/api/seguridad/usuarios/${idDesarrollador}/contrasena`, tokenDueno, {
        contrasena: 'otra-clave-123',
      }).expect(404);

      const desarrollador = await prisma.usuario.findUniqueOrThrow({
        where: { id: idDesarrollador },
      });
      expect(desarrollador).toMatchObject({ nombre: 'Desarrollador e2e', activo: true });
    });

    it('el dueño no puede convertir a un empleado en desarrollador', async function () {
      const antes = await prisma.usuario.findUniqueOrThrow({ where: { id: idEncargadaPrueba } });
      await llamar('patch', `/api/seguridad/usuarios/${idEncargadaPrueba}`, tokenDueno, {
        rol: 'desarrollador',
      }).expect(400);

      expect(
        await prisma.usuario.findUniqueOrThrow({
          where: { id: idEncargadaPrueba },
          select: { clase: true, rolId: true },
        }),
      ).toEqual({ clase: antes.clase, rolId: antes.rolId });
    });

    it('el desarrollador no invita usuarios de la empresa ni edita cuentas, tampoco la de otro desarrollador (D15, D156)', async function () {
      const rechazado = await llamar(
        'post',
        '/api/seguridad/usuarios/invitaciones',
        tokenDesarrollador,
        {
          nombre: 'Creado por el desarrollador',
          telefono: `${PREFIJO_TELEFONO}012`,
          correo: 'desarrollador.invita@permisos-e2e.test',
          rolId: (await asignacionDeRol('empacador')).rolId,
        },
      ).expect(403);
      expect((rechazado.body as { message: string }).message).toBe(MENSAJE_SIN_PERMISO);
      expect(await prisma.usuario.count({ where: { telefono: `${PREFIJO_TELEFONO}012` } })).toBe(0);
      const id = await crearUsuarioPrueba(
        `${PREFIJO_TELEFONO}011`,
        'desarrollador',
        'Segundo desarrollador',
      );

      await llamar('patch', `/api/seguridad/usuarios/${id}`, tokenDesarrollador, {
        nombre: 'Segundo desarrollador editado',
      }).expect(403);
      expect((await prisma.usuario.findUniqueOrThrow({ where: { id } })).nombre).toBe(
        'Segundo desarrollador',
      );
    });
  });

  describe('detector de costos', function () {
    async function detalleToalla(token: string): Promise<unknown> {
      const respuesta = await llamar('get', `/api/inventario/productos/${idToalla}`, token);
      expect(respuesta.status).toBe(200);
      return respuesta.body as unknown;
    }

    it.each([
      ['dueño', 'dueno'],
      ['encargada', 'encargada'],
    ])('%s ve costos', async function (_nombre, clave) {
      const tokens: Record<string, string> = {
        dueno: tokenDueno,
        encargada: tokenEncargada,
      };

      expect(clavesConCosto(await detalleToalla(tokens[clave]))).not.toEqual([]);
    });

    it('el desarrollador no llega al detalle de un producto ni a sus costos', async function () {
      const respuesta = await llamar(
        'get',
        `/api/inventario/productos/${idToalla}`,
        tokenDesarrollador,
      ).expect(403);
      expect(clavesConCosto(respuesta.body)).toEqual([]);
    });

    it('el empacador no ve costos', async function () {
      expect(clavesConCosto(await detalleToalla(tokenEmpacador))).toEqual([]);
      const listado = await llamar('get', '/api/inventario/productos', tokenEmpacador).expect(200);
      expect(clavesConCosto(listado.body)).toEqual([]);
    });

    it('el distribuidor y el cliente no llegan a inventario y sus respuestas no tienen costos', async function () {
      await llamar('get', `/api/inventario/productos/${idToalla}`, tokenDistribuidor).expect(403);
      await llamar('get', `/api/inventario/productos/${idToalla}`, tokenCliente).expect(403);

      const pedido = await crearPedidoCliente();
      const propio = await llamar(
        'get',
        `/api/ventas/mis-pedidos/${pedido.numero}`,
        tokenCliente,
      ).expect(200);
      const clientes = await llamar('get', '/api/ventas/clientes', tokenDistribuidor).expect(200);

      expect(clavesConCosto(pedido)).toEqual([]);
      expect(clavesConCosto(propio.body)).toEqual([]);
      expect(clavesConCosto(clientes.body)).toEqual([]);
    });

    it('un empacador con costos.ver concedido ve costos y al quitárselo deja de verlos', async function () {
      expect(clavesConCosto(await detalleToalla(tokenEmpacadorPrueba))).toEqual([]);

      await ajustar(idEmpacadorPrueba, 'costos.ver', 'concedido');
      expect(clavesConCosto(await detalleToalla(tokenEmpacadorPrueba))).not.toEqual([]);

      await quitarAjustesDePrueba({ where: { usuarioId: idEmpacadorPrueba } });
      expect(clavesConCosto(await detalleToalla(tokenEmpacadorPrueba))).toEqual([]);
    });

    it('una encargada sin costos.ver deja de verlos', async function () {
      const tokenEncargadaPrueba = (await entrar(TELEFONO_ENCARGADA, CONTRASENA_PRUEBA))
        .tokenAcceso;
      await ajustar(idEncargadaPrueba, 'costos.ver', 'quitado');
      try {
        expect(clavesConCosto(await detalleToalla(tokenEncargadaPrueba))).toEqual([]);
      } finally {
        await quitarAjustesDePrueba({ where: { usuarioId: idEncargadaPrueba } });
      }
    });
  });

  describe('consulta de permisos', function () {
    const RUTA_CATALOGO = '/api/seguridad/permisos/catalogo';

    function rutaPermisos(id: number | string) {
      return `/api/seguridad/usuarios/${id}/permisos`;
    }

    it('el desarrollador recibe el catálogo completo con sus ámbitos, sin exclusividades ni roles fijos', async function () {
      const respuesta = await llamar('get', RUTA_CATALOGO, tokenDesarrollador).expect(200);
      const catalogo = respuesta.body as CatalogoPermisos;

      expect(
        catalogo.map(function (permiso) {
          return permiso.codigo;
        }),
      ).toEqual([...PERMISOS]);
      expect(
        catalogo.find(function (permiso) {
          return permiso.codigo === 'costos.ver';
        }),
      ).toEqual({
        codigo: 'costos.ver',
        nombre: 'Ver costos',
        grupo: 'Productos',
        ambito: 'negocio',
      });
      expect(
        catalogo.find(function (permiso) {
          return permiso.codigo === 'permisos.administrar';
        })?.ambito,
      ).toBe('plataforma');
    });

    it('el catálogo incluye facturas.anular con ámbito de negocio', async function () {
      const respuesta = await llamar('get', RUTA_CATALOGO, tokenDesarrollador).expect(200);

      expect(
        (respuesta.body as CatalogoPermisos).find(function (permiso) {
          return permiso.codigo === 'facturas.anular';
        }),
      ).toEqual({
        codigo: 'facturas.anular',
        nombre: 'Anular facturas',
        grupo: 'Facturas',
        ambito: 'negocio',
      });
    });

    it('el perfil del dueño y la encargada trae facturas.anular; el de los demás no', async function () {
      const conPermiso = [tokenDuenoSemilla, tokenEncargada];
      const sinPermiso = [tokenEmpacador, tokenDistribuidor, tokenCliente, tokenDesarrollador];
      for (const token of conPermiso) {
        const perfil = await llamar('get', '/api/seguridad/perfil', token).expect(200);
        expect((perfil.body as PerfilUsuario).permisos).toContain('facturas.anular');
      }
      for (const token of sinPermiso) {
        const perfil = await llamar('get', '/api/seguridad/perfil', token).expect(200);
        expect((perfil.body as PerfilUsuario).permisos).not.toContain('facturas.anular');
      }
    });

    it('los permisos de un usuario salen de su rol y ya no muestran ajustes individuales', async function () {
      const respuesta = await llamar(
        'get',
        rutaPermisos(idEmpacadorPrueba),
        tokenDesarrollador,
      ).expect(200);

      expect(respuesta.body as PermisosUsuario).toMatchObject({
        usuarioId: idEmpacadorPrueba,
        clase: 'empleado',
        rolAsignado: { nombre: 'Empacador', clase: 'empleado' },
        efectivos: [...PERMISOS_ROL_PREDETERMINADO.empacador],
      });
      expect(Object.keys(respuesta.body as object).sort()).toEqual([
        'clase',
        'efectivos',
        'rolAsignado',
        'usuarioId',
      ]);
    });

    it('un desarrollador muestra solo los permisos de plataforma', async function () {
      const respuesta = await llamar(
        'get',
        rutaPermisos(idDesarrollador),
        tokenDesarrollador,
      ).expect(200);

      expect(respuesta.body).toMatchObject({
        usuarioId: idDesarrollador,
        clase: 'desarrollador',
        rolAsignado: null,
        efectivos: ['permisos.administrar'],
      });
    });

    it('el dueño, con roles.administrar, consulta ambas rutas', async function () {
      for (const token of [tokenDueno, tokenDuenoSemilla]) {
        for (const ruta of [RUTA_CATALOGO, rutaPermisos(idEmpacadorPrueba)]) {
          await llamar('get', ruta, token).expect(200);
        }
      }
    });

    it('la encargada recibe 403 en ambas rutas', async function () {
      for (const ruta of [RUTA_CATALOGO, rutaPermisos(idEmpacadorPrueba)]) {
        const respuesta = await llamar('get', ruta, tokenEncargada).expect(403);
        expect((respuesta.body as { message: string }).message).toBe(MENSAJE_SIN_PERMISO);
      }
    });

    it('sin token ambas rutas responden 401', async function () {
      await request(app.getHttpServer()).get(RUTA_CATALOGO).expect(401);
      await request(app.getHttpServer()).get(rutaPermisos(idEmpacadorPrueba)).expect(401);
    });

    it('un usuario inexistente responde 404 y un id inválido 400', async function () {
      const respuesta = await llamar('get', rutaPermisos(999999), tokenDesarrollador).expect(404);
      expect((respuesta.body as { message: string }).message).toBe('El usuario no existe');

      await llamar('get', rutaPermisos('abc'), tokenDesarrollador).expect(400);
    });
  });

  describe('historial de permisos', function () {
    const TOTAL = 25;
    const BASE = Date.parse('2026-10-01T12:00:00.000Z');
    let idOtroDesarrollador: number;

    function rutaHistorial(id: number | string, consulta = '') {
      return `/api/seguridad/usuarios/${id}/permisos/historial${consulta}`;
    }

    async function consultar(consulta = '', id: number | string = idEmpacadorPrueba) {
      const respuesta = await llamar('get', rutaHistorial(id, consulta), tokenDesarrollador);
      expect(respuesta.status).toBe(200);
      return respuesta.body as PaginaHistorialPermisos;
    }

    beforeAll(async function () {
      idOtroDesarrollador = await crearUsuarioPrueba(
        `${PREFIJO_TELEFONO}020`,
        'desarrollador',
        'Otro desarrollador e2e',
      );
      const acciones = ['conceder', 'quitar', 'restablecer'] as const;
      await prisma.usuarioPermisoHistorial.createMany({
        data: Array.from({ length: TOTAL }, function (_valor, indice) {
          return {
            empresaId: EMPRESA_INICIAL_ID,
            usuarioId: idEmpacadorPrueba,
            permiso: indice % 2 === 0 ? 'costos.ver' : 'ubicaciones.gestionar',
            accion: acciones[indice % 3],
            realizadoPorId: indice % 2 === 0 ? idDesarrollador : idOtroDesarrollador,
            fecha: new Date(BASE + Math.floor(indice / 2) * 60000),
          };
        }),
      });
      await prisma.usuarioPermisoHistorial.create({
        data: {
          empresaId: EMPRESA_INICIAL_ID,
          usuarioId: idDueno,
          permiso: 'ubicaciones.gestionar',
          accion: 'conceder',
          realizadoPorId: idDesarrollador,
          fecha: new Date(BASE + 3600000),
        },
      });
    });

    afterAll(async function () {
      await borrarHistorialPermisosDePrueba({ usuarioId: { in: [idEmpacadorPrueba, idDueno] } });
    });

    it('por defecto devuelve la página 1 con 20 entradas del usuario y el total', async function () {
      const pagina = await consultar();

      expect(pagina).toMatchObject({ total: TOTAL, pagina: 1, porPagina: 20, totalPaginas: 2 });
      expect(pagina.entradas).toHaveLength(20);
      for (const entrada of pagina.entradas) {
        expect(entrada.usuario).toEqual({ id: idEmpacadorPrueba, nombre: 'Empacador e2e' });
      }
    });

    it('ordena de la más reciente a la más antigua y desempata por id', async function () {
      const { entradas } = await consultar('?porPagina=50');

      expect(entradas).toHaveLength(TOTAL);
      for (let indice = 1; indice < entradas.length; indice++) {
        const anterior = entradas[indice - 1];
        const actual = entradas[indice];
        const fechaAnterior = Date.parse(anterior.fecha);
        const fechaActual = Date.parse(actual.fecha);
        expect(fechaAnterior).toBeGreaterThanOrEqual(fechaActual);
        if (fechaAnterior === fechaActual) {
          expect(anterior.id).toBeGreaterThan(actual.id);
        }
      }
      expect(entradas[0].fecha).toBe(new Date(BASE + 12 * 60000).toISOString());
      expect(entradas[TOTAL - 1].fecha).toBe(new Date(BASE).toISOString());
    });

    it('incluye quién realizó cada acción', async function () {
      const { entradas } = await consultar('?porPagina=50');
      const autores = new Map(
        entradas.map(function (entrada) {
          return [entrada.permiso, entrada.realizadoPor] as const;
        }),
      );

      expect(autores.get('costos.ver')).toEqual({
        id: idDesarrollador,
        nombre: 'Desarrollador e2e',
      });
      expect(autores.get('ubicaciones.gestionar')).toEqual({
        id: idOtroDesarrollador,
        nombre: 'Otro desarrollador e2e',
      });
      expect(
        new Set(
          entradas.map(function (entrada) {
            return entrada.accion;
          }),
        ),
      ).toEqual(new Set(['conceder', 'quitar', 'restablecer']));
    });

    it('las páginas siguen el mismo orden sin repetir ni saltar entradas', async function () {
      const completa = await consultar('?porPagina=50');
      const ids: number[] = [];
      for (const numero of [1, 2, 3]) {
        const pagina = await consultar(`?pagina=${numero}&porPagina=10`);
        expect(pagina).toMatchObject({ pagina: numero, porPagina: 10, totalPaginas: 3 });
        ids.push(
          ...pagina.entradas.map(function (entrada) {
            return entrada.id;
          }),
        );
      }

      expect(ids).toEqual(
        completa.entradas.map(function (entrada) {
          return entrada.id;
        }),
      );
    });

    it('una página después de la última viene vacía con el total', async function () {
      await expect(consultar('?pagina=4&porPagina=10')).resolves.toEqual({
        entradas: [],
        total: TOTAL,
        pagina: 4,
        porPagina: 10,
        totalPaginas: 3,
      });
    });

    it('un usuario sin historial devuelve una página vacía', async function () {
      await expect(consultar('', idEncargadaPrueba)).resolves.toEqual({
        entradas: [],
        total: 0,
        pagina: 1,
        porPagina: 20,
        totalPaginas: 0,
      });
    });

    it('no mezcla el historial de otros usuarios', async function () {
      const pagina = await consultar('', idDueno);

      expect(pagina.total).toBe(1);
      expect(pagina.entradas[0]).toMatchObject({
        usuario: { id: idDueno, nombre: 'Dueño e2e' },
        permiso: 'ubicaciones.gestionar',
        accion: 'conceder',
      });
    });

    it.each([
      ['?porPagina=51', 'El tamaño de página debe ser un número entero entre 1 y 50'],
      ['?porPagina=0', 'El tamaño de página debe ser un número entero entre 1 y 50'],
      ['?porPagina=abc', 'El tamaño de página debe ser un número entero entre 1 y 50'],
      ['?pagina=0', 'La página debe ser un número entero mayor o igual a 1'],
      ['?pagina=1.5', 'La página debe ser un número entero mayor o igual a 1'],
    ])('rechaza %s con 400', async function (consulta, mensaje) {
      const respuesta = await llamar(
        'get',
        rutaHistorial(idEmpacadorPrueba, consulta),
        tokenDesarrollador,
      ).expect(400);

      expect(JSON.stringify(respuesta.body)).toContain(mensaje);
    });

    it('acepta el máximo de 50 por página', async function () {
      const pagina = await consultar('?porPagina=50');

      expect(pagina).toMatchObject({ porPagina: 50, totalPaginas: 1 });
    });

    it('el dueño consulta el historial y la encargada recibe 403', async function () {
      await llamar('get', rutaHistorial(idEmpacadorPrueba), tokenDueno).expect(200);
      const respuesta = await llamar(
        'get',
        rutaHistorial(idEmpacadorPrueba),
        tokenEncargada,
      ).expect(403);
      expect((respuesta.body as { message: string }).message).toBe(MENSAJE_SIN_PERMISO);
    });

    it('sin token responde 401', async function () {
      await request(app.getHttpServer()).get(rutaHistorial(idEmpacadorPrueba)).expect(401);
    });

    it('un usuario inexistente responde 404 y un id inválido 400', async function () {
      const respuesta = await llamar('get', rutaHistorial(999999), tokenDesarrollador).expect(404);
      expect((respuesta.body as { message: string }).message).toBe('El usuario no existe');

      await llamar('get', rutaHistorial('abc'), tokenDesarrollador).expect(400);
    });
  });

  describe('carreras al cambiar el rol', function () {
    function patch(id: number, cuerpo: object, token = tokenDueno) {
      return llamar('patch', `/api/seguridad/usuarios/${id}`, token, cuerpo);
    }

    function enviar(peticion: request.Test): Promise<request.Response> {
      return peticion.then(function (respuesta) {
        return respuesta;
      });
    }

    async function esperarBloqueo() {
      for (let intento = 0; intento < 100; intento++) {
        const filas = await app.get(PrismaService).$queryRaw<{ esperando: bigint }[]>`
          SELECT count(*) AS esperando
          FROM pg_stat_activity
          WHERE datname = current_database() AND wait_event_type = 'Lock'`;
        if (Number(filas[0].esperando) > 0) {
          return;
        }
        await new Promise(function (resolver) {
          setTimeout(resolver, 50);
        });
      }
      throw new Error('La petición nunca quedó esperando el bloqueo');
    }

    async function activosDe(clase: 'dueno' | 'desarrollador', ids: number[]) {
      return prisma.usuario.count({ where: { clase, activo: true, id: { in: ids } } });
    }

    it('revalida con el rol bloqueado: un dueño no puede cambiar a quien pasó a desarrollador mientras esperaba', async function () {
      const idObjetivo = await crearUsuarioPrueba(
        `${PREFIJO_TELEFONO}060`,
        'encargada',
        'Objetivo carrera e2e',
      );
      const idEmpacadorRol = (await asignacionDeRol('empacador')).rolId as number;
      let enCurso: Promise<request.Response> | null = null;

      await prisma.$transaction(
        async function (tx) {
          await tx.$queryRaw`SELECT id FROM usuarios WHERE id = ${idObjetivo} FOR UPDATE`;
          await tx.usuario.update({
            where: { id: idObjetivo },
            data: { clase: 'desarrollador', rolId: null },
          });
          enCurso = enviar(patch(idObjetivo, { rolId: idEmpacadorRol }, tokenDueno));
          await esperarBloqueo();
        },
        { timeout: 15000 },
      );
      const respuesta = await (enCurso as unknown as Promise<request.Response>);

      expect(respuesta.status).toBe(403);
      expect((respuesta.body as { message: string }).message).toBe(
        'El rol de un desarrollador no se asigna ni se cambia desde una empresa',
      );
      const objetivo = await prisma.usuario.findUniqueOrThrow({ where: { id: idObjetivo } });
      expect(objetivo).toMatchObject({ clase: 'desarrollador', rolId: null });
      expect(await prisma.usuarioPermisoHistorial.count({ where: { usuarioId: idObjetivo } })).toBe(
        0,
      );
      await prisma.usuario.update({ where: { id: idObjetivo }, data: { activo: false } });
    });

    it('dos cambios simultáneos no pueden dejar cero dueños activos ni cambios parciales', async function () {
      const idA = await crearUsuarioPrueba(`${PREFIJO_TELEFONO}070`, 'dueno', 'Dueño A e2e');
      const idB = await crearUsuarioPrueba(`${PREFIJO_TELEFONO}071`, 'dueno', 'Dueño B e2e');
      const tokenA = (await entrar(`${PREFIJO_TELEFONO}070`, CONTRASENA_PRUEBA)).tokenAcceso;
      const otros = await prisma.usuario.findMany({
        where: { clase: 'dueno', activo: true, id: { notIn: [idA, idB] } },
        select: { id: true },
      });
      const idsOtros = otros.map(function (usuario) {
        return usuario.id;
      });
      const rolDueno = await asignacionDeRol('dueno');
      const idEncargadaRol = (await asignacionDeRol('encargada')).rolId as number;
      await prisma.usuario.updateMany({ where: { id: { in: idsOtros } }, data: { activo: false } });
      try {
        for (let ronda = 0; ronda < 4; ronda++) {
          await prisma.usuario.updateMany({
            where: { id: { in: [idA, idB] } },
            data: { ...rolDueno, activo: true },
          });

          const respuestas = await Promise.all([
            cambiarUsuarioComoDesarrollador(app, EMPRESA_INICIAL_ID, idDesarrollador, idA, {
              activo: false,
            }),
            enviar(patch(idB, { rolId: idEncargadaRol }, tokenA)),
          ]);

          const estados = respuestas
            .map(function (respuesta) {
              return respuesta.status;
            })
            .sort();
          expect(estados[0]).toBe(200);
          expect([400, 401]).toContain(estados[1]);
          expect(await activosDe('dueno', [idA, idB])).toBe(1);
          const a = await prisma.usuario.findUniqueOrThrow({ where: { id: idA } });
          const b = await prisma.usuario.findUniqueOrThrow({ where: { id: idB } });
          if (b.rolId === idEncargadaRol) {
            expect(b.clase).toBe('empleado');
            expect(a).toMatchObject({ clase: 'dueno', activo: true });
          } else {
            expect(b).toMatchObject({ clase: 'dueno', activo: true });
            expect(a.activo).toBe(false);
          }
        }
      } finally {
        await prisma.usuario.updateMany({
          where: { id: { in: idsOtros } },
          data: { activo: true },
        });
        await prisma.usuario.updateMany({
          where: { id: { in: [idA, idB] } },
          data: { activo: false },
        });
      }
    });

    it('la regla del servicio impide que dos bajas mutuas de desarrolladores dejen cero desarrolladores activos', async function () {
      const idSegundo = await crearUsuarioPrueba(
        `${PREFIJO_TELEFONO}080`,
        'desarrollador',
        'Segundo desarrollador carrera e2e',
      );
      const otros = await prisma.usuario.findMany({
        where: {
          clase: 'desarrollador',
          activo: true,
          id: { notIn: [idDesarrollador, idSegundo] },
        },
        select: { id: true },
      });
      const idsOtros = otros.map(function (usuario) {
        return usuario.id;
      });
      await prisma.usuario.updateMany({ where: { id: { in: idsOtros } }, data: { activo: false } });
      try {
        for (let ronda = 0; ronda < 4; ronda++) {
          await prisma.usuario.updateMany({
            where: { id: { in: [idDesarrollador, idSegundo] } },
            data: { activo: true },
          });

          const respuestas = await Promise.all([
            cambiarUsuarioComoDesarrollador(app, EMPRESA_INICIAL_ID, idDesarrollador, idSegundo, {
              activo: false,
            }),
            cambiarUsuarioComoDesarrollador(app, EMPRESA_INICIAL_ID, idSegundo, idDesarrollador, {
              activo: false,
            }),
          ]);

          const estados = respuestas.map(function (respuesta) {
            return respuesta.status;
          });
          expect(
            estados.filter(function (estado) {
              return estado === 200;
            }),
          ).toHaveLength(1);
          expect(
            estados.every(function (estado) {
              return [200, 400].includes(estado);
            }),
          ).toBe(true);
          expect(await activosDe('desarrollador', [idDesarrollador, idSegundo])).toBe(1);
          const primero = await prisma.usuario.findUniqueOrThrow({
            where: { id: idDesarrollador },
          });
          const segundo = await prisma.usuario.findUniqueOrThrow({ where: { id: idSegundo } });
          if (estados[0] === 200) {
            expect(segundo.activo).toBe(false);
            expect(primero).toMatchObject({ clase: 'desarrollador', activo: true });
          } else {
            expect(primero).toMatchObject({ clase: 'desarrollador', activo: false });
            expect(segundo).toMatchObject({ clase: 'desarrollador', activo: true });
          }
        }
      } finally {
        await prisma.usuario.update({
          where: { id: idDesarrollador },
          data: { activo: true },
        });
        await prisma.usuario.update({ where: { id: idSegundo }, data: { activo: false } });
        await prisma.usuario.updateMany({
          where: { id: { in: idsOtros } },
          data: { activo: true },
        });
        await borrarHistorialPermisosDePrueba({ usuarioId: idDesarrollador });
      }
    });
  });
});
