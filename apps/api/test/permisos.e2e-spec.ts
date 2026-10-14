import 'dotenv/config';
import { randomUUID } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test, TestingModule } from '@nestjs/testing';
import { hash } from 'bcryptjs';
import request from 'supertest';
import {
  PERMISOS,
  PERMISOS_POR_ROL,
  type CatalogoPermisos,
  type PedidoCliente,
  type PermisosUsuario,
  type PerfilUsuario,
  type RespuestaInicioSesion,
  type Rol,
} from '@almacenity/tipos';
import { AppModule } from './../src/app.module';
import { configurarAplicacion } from './../src/comun/configurar-aplicacion';
import { PrismaService } from './../src/prisma/prisma.service';
import { clavesConCosto } from './detector-claves';

const CONTRASENA_SEMILLA = process.env.SEMILLA_DUENO_CONTRASENA as string;
const CONTRASENA_PRUEBA = 'clave-permisos-1';
const PREFIJO_TELEFONO = '3990002';
const TELEFONO_DESARROLLADOR = `${PREFIJO_TELEFONO}001`;
const TELEFONO_DUENO = `${PREFIJO_TELEFONO}002`;
const TELEFONO_EMPACADOR = `${PREFIJO_TELEFONO}003`;
const TELEFONO_ENCARGADA = `${PREFIJO_TELEFONO}004`;
const MENSAJE_SIN_PERMISO = 'No tienes permiso para realizar esta acción';
const MENSAJE_SOLO_DESARROLLADOR =
  'Solo un desarrollador puede crear o modificar usuarios desarrolladores';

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
  let prisma: PrismaService;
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

  async function crearUsuarioPrueba(telefono: string, rol: Rol, nombre: string) {
    const usuario = await prisma.usuario.create({
      data: {
        nombre,
        telefono,
        rol,
        contrasenaHash: await hash(CONTRASENA_PRUEBA, 4),
      },
    });
    return usuario.id;
  }

  function ajustar(usuarioId: number, permiso: string, tipo: 'concedido' | 'quitado') {
    return prisma.usuarioPermiso.upsert({
      where: { usuarioId_permiso: { usuarioId, permiso } },
      update: { tipo, asignadoPorId: idDesarrollador },
      create: { usuarioId, permiso, tipo, asignadoPorId: idDesarrollador },
    });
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
    await prisma.usuarioPermiso.deleteMany({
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
    prisma = app.get(PrismaService);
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

    idToalla = (await prisma.producto.findUniqueOrThrow({ where: { codigo: 'P-007' } })).id;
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
    await prisma.usuarioPermiso.deleteMany({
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
      { metodo: 'get', ruta: '/api/inventario/ubicaciones' },
      { metodo: 'post', ruta: '/api/inventario/movimientos/entradas' },
      { metodo: 'post', ruta: '/api/inventario/movimientos/salidas' },
      { metodo: 'post', ruta: '/api/ventas/pedidos/por-cliente' },
      { metodo: 'get', ruta: '/api/ventas/clientes' },
      { metodo: 'post', ruta: '/api/ventas/pedidos' },
      { metodo: 'get', ruta: '/api/ventas/mis-pedidos' },
    ] as Ruta[])('recibe 403 en $metodo $ruta', async function ({ metodo, ruta }: Ruta) {
      const respuesta = await llamar(metodo, ruta, tokenDueno, {}).expect(403);
      expect((respuesta.body as { message: string }).message).toBe(MENSAJE_SIN_PERMISO);
    });

    it('el dueño de la semilla tiene el mismo acceso', async function () {
      await llamar('get', '/api/seguridad/usuarios', tokenDuenoSemilla).expect(200);
      await llamar('get', '/api/inventario/ubicaciones', tokenDuenoSemilla).expect(403);
    });
  });

  describe('desarrollador', function () {
    it('su perfil trae todos los permisos', async function () {
      const respuesta = await llamar('get', '/api/seguridad/perfil', tokenDesarrollador).expect(
        200,
      );

      expect((respuesta.body as PerfilUsuario).permisos).toEqual([...PERMISOS]);
    });

    it.each([
      { metodo: 'get', ruta: '/api/inventario/productos' },
      { metodo: 'get', ruta: '/api/inventario/categorias' },
      { metodo: 'get', ruta: '/api/inventario/ubicaciones' },
      { metodo: 'get', ruta: '/api/inventario/alertas-stock' },
      { metodo: 'get', ruta: '/api/inventario/alertas-stock/resumen' },
      { metodo: 'get', ruta: '/api/seguridad/usuarios' },
      { metodo: 'get', ruta: '/api/ventas/clientes' },
    ] as Ruta[])('alcanza $metodo $ruta', async function ({ metodo, ruta }: Ruta) {
      await llamar(metodo, ruta, tokenDesarrollador).expect(200);
    });

    it.each([
      { metodo: 'post', ruta: '/api/inventario/categorias' },
      { metodo: 'post', ruta: '/api/inventario/productos' },
      { metodo: 'post', ruta: '/api/inventario/movimientos/entradas' },
      { metodo: 'post', ruta: '/api/inventario/movimientos/salidas' },
      { metodo: 'post', ruta: '/api/inventario/movimientos/ajustes' },
      { metodo: 'post', ruta: '/api/ventas/pedidos/por-cliente' },
      { metodo: 'post', ruta: '/api/ventas/clientes' },
      { metodo: 'post', ruta: '/api/seguridad/usuarios' },
    ] as Ruta[])(
      'pasa la autorización de $metodo $ruta (400 por el cuerpo vacío)',
      async function ({ metodo, ruta }: Ruta) {
        await llamar(metodo, ruta, tokenDesarrollador, {}).expect(400);
      },
    );

    it('ve, factura y cancela pedidos de cualquiera', async function () {
      const facturado = await crearPedidoCliente();
      await llamar('post', `/api/ventas/pedidos/${facturado.numero}/facturar`, tokenDesarrollador, {
        formaPago: 'contado',
        versionEsperada: await versionDe(facturado.numero, tokenDesarrollador),
      }).expect(201);

      const cancelado = await crearPedidoCliente();
      await llamar('post', `/api/ventas/pedidos/${cancelado.numero}/cancelar`, tokenDesarrollador, {
        motivo: 'Prueba de permisos',
        versionEsperada: await versionDe(cancelado.numero, tokenDesarrollador),
      }).expect(200);
    });

    it('un permiso quitado no le afecta', async function () {
      await ajustar(idDesarrollador, 'usuarios.gestionar', 'quitado');
      try {
        await llamar('get', '/api/seguridad/usuarios', tokenDesarrollador).expect(200);
      } finally {
        await prisma.usuarioPermiso.deleteMany({ where: { usuarioId: idDesarrollador } });
      }
    });
  });

  describe('permisos por usuario', function () {
    it('un permiso concedido da acceso en la siguiente petición con el mismo token', async function () {
      await llamar('get', '/api/inventario/ubicaciones', tokenDueno).expect(403);

      await ajustar(idDueno, 'ubicaciones.gestionar', 'concedido');

      await llamar('get', '/api/inventario/ubicaciones', tokenDueno).expect(200);
      const perfil = await llamar('get', '/api/seguridad/perfil', tokenDueno).expect(200);
      expect((perfil.body as PerfilUsuario).permisos).toContain('ubicaciones.gestionar');
    });

    it('un permiso quitado retira el acceso en la siguiente petición y vuelve al borrarlo', async function () {
      await llamar('get', '/api/seguridad/usuarios', tokenDueno).expect(200);

      await ajustar(idDueno, 'usuarios.gestionar', 'quitado');
      await llamar('get', '/api/seguridad/usuarios', tokenDueno).expect(403);

      await prisma.usuarioPermiso.deleteMany({ where: { usuarioId: idDueno } });
      await llamar('get', '/api/seguridad/usuarios', tokenDueno).expect(200);
    });

    it('los permisos exclusivos del cliente no se pueden conceder a un empleado', async function () {
      await ajustar(idDueno, 'mis_pedidos.ver', 'concedido');
      await ajustar(idDueno, 'mis_pedidos.crear', 'concedido');

      await llamar('get', '/api/ventas/mis-pedidos', tokenDueno).expect(403);
      await llamar('post', '/api/ventas/pedidos', tokenDueno, {}).expect(403);
      const perfil = await llamar('get', '/api/seguridad/perfil', tokenDueno).expect(200);
      expect((perfil.body as PerfilUsuario).permisos).not.toContain('mis_pedidos.ver');
    });

    it('administrar permisos no se puede conceder a otro rol', async function () {
      await ajustar(idDueno, 'permisos.administrar', 'concedido');

      const perfil = await llamar('get', '/api/seguridad/perfil', tokenDueno).expect(200);
      expect((perfil.body as PerfilUsuario).permisos).not.toContain('permisos.administrar');
    });
  });

  describe('usuarios desarrolladores', function () {
    it('el dueño no puede crear un desarrollador', async function () {
      const respuesta = await llamar('post', '/api/seguridad/usuarios', tokenDueno, {
        nombre: 'Intruso',
        telefono: `${PREFIJO_TELEFONO}010`,
        contrasena: CONTRASENA_PRUEBA,
        rol: 'desarrollador',
      }).expect(403);

      expect((respuesta.body as { message: string }).message).toBe(MENSAJE_SOLO_DESARROLLADOR);
      expect(await prisma.usuario.count({ where: { telefono: `${PREFIJO_TELEFONO}010` } })).toBe(0);
    });

    it('el dueño no puede editar, desactivar ni cambiar la contraseña de un desarrollador', async function () {
      await llamar('patch', `/api/seguridad/usuarios/${idDesarrollador}`, tokenDueno, {
        nombre: 'Renombrado',
      }).expect(403);
      await llamar('patch', `/api/seguridad/usuarios/${idDesarrollador}`, tokenDueno, {
        activo: false,
      }).expect(403);
      await llamar('put', `/api/seguridad/usuarios/${idDesarrollador}/contrasena`, tokenDueno, {
        contrasena: 'otra-clave-123',
      }).expect(403);

      const desarrollador = await prisma.usuario.findUniqueOrThrow({
        where: { id: idDesarrollador },
      });
      expect(desarrollador).toMatchObject({ nombre: 'Desarrollador e2e', activo: true });
    });

    it('el dueño no puede convertir a un empleado en desarrollador', async function () {
      await llamar('patch', `/api/seguridad/usuarios/${idEncargadaPrueba}`, tokenDueno, {
        rol: 'desarrollador',
      }).expect(403);

      expect(
        (await prisma.usuario.findUniqueOrThrow({ where: { id: idEncargadaPrueba } })).rol,
      ).toBe('encargada');
    });

    it('el desarrollador sí puede crear y editar desarrolladores', async function () {
      const creado = await llamar('post', '/api/seguridad/usuarios', tokenDesarrollador, {
        nombre: 'Segundo desarrollador',
        telefono: `${PREFIJO_TELEFONO}011`,
        contrasena: CONTRASENA_PRUEBA,
        rol: 'desarrollador',
      }).expect(201);
      const id = (creado.body as { id: number }).id;

      await llamar('patch', `/api/seguridad/usuarios/${id}`, tokenDesarrollador, {
        nombre: 'Segundo desarrollador editado',
      }).expect(200);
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
      ['desarrollador', 'desarrollador'],
    ])('%s ve costos', async function (_nombre, clave) {
      const tokens: Record<string, string> = {
        dueno: tokenDueno,
        encargada: tokenEncargada,
        desarrollador: tokenDesarrollador,
      };

      expect(clavesConCosto(await detalleToalla(tokens[clave]))).not.toEqual([]);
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

      await prisma.usuarioPermiso.deleteMany({ where: { usuarioId: idEmpacadorPrueba } });
      expect(clavesConCosto(await detalleToalla(tokenEmpacadorPrueba))).toEqual([]);
    });

    it('una encargada sin costos.ver deja de verlos', async function () {
      const tokenEncargadaPrueba = (await entrar(TELEFONO_ENCARGADA, CONTRASENA_PRUEBA))
        .tokenAcceso;
      await ajustar(idEncargadaPrueba, 'costos.ver', 'quitado');
      try {
        expect(clavesConCosto(await detalleToalla(tokenEncargadaPrueba))).toEqual([]);
      } finally {
        await prisma.usuarioPermiso.deleteMany({ where: { usuarioId: idEncargadaPrueba } });
      }
    });
  });

  describe('consulta de permisos', function () {
    const RUTA_CATALOGO = '/api/seguridad/permisos/catalogo';

    function rutaPermisos(id: number | string) {
      return `/api/seguridad/usuarios/${id}/permisos`;
    }

    it('el desarrollador recibe el catálogo completo con roles por defecto y exclusivos', async function () {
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
        exclusivoDe: null,
        rolesPorDefecto: ['desarrollador', 'dueno', 'encargada'],
      });
      expect(
        catalogo.find(function (permiso) {
          return permiso.codigo === 'permisos.administrar';
        })?.exclusivoDe,
      ).toBe('desarrollador');
    });

    it('el desarrollador ve los permisos de un usuario con sus ajustes y quién los asignó', async function () {
      await ajustar(idEmpacadorPrueba, 'costos.ver', 'concedido');
      await ajustar(idEmpacadorPrueba, 'ubicaciones.gestionar', 'quitado');

      const respuesta = await llamar(
        'get',
        rutaPermisos(idEmpacadorPrueba),
        tokenDesarrollador,
      ).expect(200);
      const permisos = respuesta.body as PermisosUsuario;

      expect(permisos).toMatchObject({
        usuarioId: idEmpacadorPrueba,
        rol: 'empacador',
        efectivos: ['productos.ver', 'costos.ver', 'empaque.gestionar'],
        porDefecto: [...PERMISOS_POR_ROL.empacador],
      });
      expect(permisos.ajustes).toEqual([
        {
          permiso: 'costos.ver',
          tipo: 'concedido',
          asignadoPor: { id: idDesarrollador, nombre: 'Desarrollador e2e' },
          fecha: expect.any(String) as string,
        },
        {
          permiso: 'ubicaciones.gestionar',
          tipo: 'quitado',
          asignadoPor: { id: idDesarrollador, nombre: 'Desarrollador e2e' },
          fecha: expect.any(String) as string,
        },
      ]);
      expect(Number.isNaN(Date.parse(permisos.ajustes[0].fecha))).toBe(false);
    });

    it('un desarrollador muestra todos los permisos efectivos', async function () {
      const respuesta = await llamar(
        'get',
        rutaPermisos(idDesarrollador),
        tokenDesarrollador,
      ).expect(200);

      expect(respuesta.body).toMatchObject({
        usuarioId: idDesarrollador,
        rol: 'desarrollador',
        efectivos: [...PERMISOS],
        ajustes: [],
      });
    });

    it.each([
      ['el dueño', 'dueno'],
      ['el dueño de la semilla', 'duenoSemilla'],
      ['la encargada', 'encargada'],
    ])('%s recibe 403 en ambas rutas', async function (_nombre, clave) {
      const tokens: Record<string, string> = {
        dueno: tokenDueno,
        duenoSemilla: tokenDuenoSemilla,
        encargada: tokenEncargada,
      };

      for (const ruta of [RUTA_CATALOGO, rutaPermisos(idEmpacadorPrueba)]) {
        const respuesta = await llamar('get', ruta, tokens[clave]).expect(403);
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
});
