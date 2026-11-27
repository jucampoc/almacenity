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
  type PaginaHistorialPermisos,
  type PedidoCliente,
  type PermisosUsuario,
  type PerfilUsuario,
  type RespuestaInicioSesion,
  type Rol,
} from '@almacenity/tipos';
import { AppModule } from './../src/app.module';
import { configurarAplicacion } from './../src/comun/configurar-aplicacion';
import { clavesConCosto } from './detector-claves';
import { EMPRESA_INICIAL_ID } from './../src/comun/contexto/contexto-peticion';
import { clientePropietario } from './propietario';
import type { PrismaClient } from './../src/generated/prisma/client';
import { PrismaService } from './../src/prisma/prisma.service';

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
    await prisma.usuarioPermisoHistorial.deleteMany({
      where: { OR: [{ usuarioId: { in: ids } }, { realizadoPorId: { in: ids } }] },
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
      { metodo: 'put', ruta: '/api/inventario/productos/1/ubicacion' },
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
      await llamar('get', '/api/inventario/ubicaciones', tokenDuenoSemilla).expect(200);
      await llamar('get', '/api/ventas/clientes', tokenDuenoSemilla).expect(403);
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
      await llamar('get', '/api/ventas/clientes', tokenDueno).expect(403);

      await ajustar(idDueno, 'clientes.registrar', 'concedido');

      await llamar('get', '/api/ventas/clientes', tokenDueno).expect(200);
      const perfil = await llamar('get', '/api/seguridad/perfil', tokenDueno).expect(200);
      expect((perfil.body as PerfilUsuario).permisos).toContain('clientes.registrar');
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

    it('una concesión antigua de cuadres.registrar queda guardada para auditoría pero no tiene efecto', async function () {
      await ajustar(idEmpacadorPrueba, 'cuadres.registrar', 'concedido');

      const perfil = await llamar('get', '/api/seguridad/perfil', tokenEmpacadorPrueba).expect(200);
      expect((perfil.body as PerfilUsuario).permisos).toEqual([...PERMISOS_POR_ROL.empacador]);
      const permisos = (
        await llamar(
          'get',
          `/api/seguridad/usuarios/${idEmpacadorPrueba}/permisos`,
          tokenDesarrollador,
        ).expect(200)
      ).body as PermisosUsuario;
      expect(permisos.efectivos).toEqual([...PERMISOS_POR_ROL.empacador]);
      expect(permisos.ajustes).toEqual([
        expect.objectContaining({ permiso: 'cuadres.registrar', tipo: 'concedido' }),
      ]);
      const catalogo = (
        await llamar('get', '/api/seguridad/permisos/catalogo', tokenDesarrollador).expect(200)
      ).body as CatalogoPermisos;
      expect(
        catalogo.some(function (permiso) {
          return (permiso.codigo as string) === 'cuadres.registrar';
        }),
      ).toBe(false);
      for (const estado of ['concedido', 'quitado', 'por_defecto']) {
        const respuesta = await llamar(
          'put',
          `/api/seguridad/usuarios/${idEmpacadorPrueba}/permisos/cuadres.registrar`,
          tokenDesarrollador,
          { estado },
        ).expect(400);
        expect((respuesta.body as { message: string }).message).toBe('El permiso no existe');
      }
      expect(
        await prisma.usuarioPermiso.count({
          where: { usuarioId: idEmpacadorPrueba, permiso: 'cuadres.registrar' },
        }),
      ).toBe(1);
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

    it('el desarrollador no crea desarrolladores desde la empresa, pero sí edita a otro desarrollador', async function () {
      const creado = await llamar('post', '/api/seguridad/usuarios', tokenDesarrollador, {
        nombre: 'Segundo desarrollador',
        telefono: `${PREFIJO_TELEFONO}011`,
        contrasena: CONTRASENA_PRUEBA,
        rol: 'desarrollador',
      }).expect(403);
      expect((creado.body as { message: string }).message).toBe(
        'El rol desarrollador se asigna y se retira desde la plataforma, no desde una empresa',
      );
      expect(await prisma.usuario.count({ where: { telefono: `${PREFIJO_TELEFONO}011` } })).toBe(0);
      const id = await crearUsuarioPrueba(
        `${PREFIJO_TELEFONO}011`,
        'desarrollador',
        'Segundo desarrollador',
      );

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
        ambito: 'negocio',
        exclusivoDe: null,
        rolesPorDefecto: ['desarrollador', 'dueno', 'encargada'],
      });
      expect(
        catalogo.find(function (permiso) {
          return permiso.codigo === 'permisos.administrar';
        })?.exclusivoDe,
      ).toBe('desarrollador');
    });

    it('el catálogo incluye facturas.anular para el desarrollador, el dueño y la encargada', async function () {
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
        exclusivoDe: null,
        rolesPorDefecto: ['desarrollador', 'dueno', 'encargada'],
      });
    });

    it('el perfil del dueño, la encargada y el desarrollador trae facturas.anular; el de los demás no', async function () {
      const conPermiso = [tokenDuenoSemilla, tokenEncargada, tokenDesarrollador];
      const sinPermiso = [tokenEmpacador, tokenDistribuidor, tokenCliente];
      for (const token of conPermiso) {
        const perfil = await llamar('get', '/api/seguridad/perfil', token).expect(200);
        expect((perfil.body as PerfilUsuario).permisos).toContain('facturas.anular');
      }
      for (const token of sinPermiso) {
        const perfil = await llamar('get', '/api/seguridad/perfil', token).expect(200);
        expect((perfil.body as PerfilUsuario).permisos).not.toContain('facturas.anular');
      }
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
          usuarioId: idDueno,
          permiso: 'ubicaciones.gestionar',
          accion: 'conceder',
          realizadoPorId: idDesarrollador,
          fecha: new Date(BASE + 3600000),
        },
      });
    });

    afterAll(async function () {
      await prisma.usuarioPermisoHistorial.deleteMany({
        where: { usuarioId: { in: [idEmpacadorPrueba, idDueno] } },
      });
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

    it.each([
      ['el dueño', 'dueno'],
      ['el dueño de la semilla', 'duenoSemilla'],
      ['la encargada', 'encargada'],
    ])('%s recibe 403', async function (_nombre, clave) {
      const tokens: Record<string, string> = {
        dueno: tokenDueno,
        duenoSemilla: tokenDuenoSemilla,
        encargada: tokenEncargada,
      };

      const respuesta = await llamar('get', rutaHistorial(idEmpacadorPrueba), tokens[clave]).expect(
        403,
      );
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

  describe('cambio de permisos', function () {
    let tokenEncargadaPrueba: string;
    let idDesarrolladorDestino: number;

    function rutaCambio(id: number | string, codigo: string) {
      return `/api/seguridad/usuarios/${id}/permisos/${codigo}`;
    }

    function cambiar(
      id: number | string,
      codigo: string,
      cuerpo: object,
      token = tokenDesarrollador,
    ) {
      return llamar('put', rutaCambio(id, codigo), token, cuerpo);
    }

    async function historialDe(id: number) {
      const respuesta = await llamar(
        'get',
        `/api/seguridad/usuarios/${id}/permisos/historial?porPagina=50`,
        tokenDesarrollador,
      ).expect(200);
      return respuesta.body as PaginaHistorialPermisos;
    }

    async function mensajeDe(respuesta: Promise<request.Response>) {
      return ((await respuesta).body as { message: string }).message;
    }

    beforeAll(async function () {
      tokenEncargadaPrueba = (await entrar(TELEFONO_ENCARGADA, CONTRASENA_PRUEBA)).tokenAcceso;
      idDesarrolladorDestino = await crearUsuarioPrueba(
        `${PREFIJO_TELEFONO}030`,
        'desarrollador',
        'Desarrollador destino e2e',
      );
    });

    afterEach(async function () {
      const ids = [idEncargadaPrueba, idEmpacadorPrueba, idDueno];
      await prisma.usuarioPermisoHistorial.deleteMany({ where: { usuarioId: { in: ids } } });
      await prisma.usuarioPermiso.deleteMany({ where: { usuarioId: { in: ids } } });
    });

    it('conceder usuarios.gestionar a una encargada le da acceso con su mismo token y queda en el historial', async function () {
      await llamar('get', '/api/seguridad/usuarios', tokenEncargadaPrueba).expect(403);

      const respuesta = await cambiar(idEncargadaPrueba, 'usuarios.gestionar', {
        estado: 'concedido',
      }).expect(200);

      expect((respuesta.body as PermisosUsuario).efectivos).toContain('usuarios.gestionar');
      await llamar('get', '/api/seguridad/usuarios', tokenEncargadaPrueba).expect(200);
      const ajuste = await prisma.usuarioPermiso.findUniqueOrThrow({
        where: {
          usuarioId_permiso: { usuarioId: idEncargadaPrueba, permiso: 'usuarios.gestionar' },
        },
      });
      expect(ajuste).toMatchObject({ tipo: 'concedido', asignadoPorId: idDesarrollador });
      const { entradas } = await historialDe(idEncargadaPrueba);
      expect(entradas).toHaveLength(1);
      expect(entradas[0]).toMatchObject({
        usuario: { id: idEncargadaPrueba, nombre: 'Encargada e2e' },
        permiso: 'usuarios.gestionar',
        accion: 'conceder',
        realizadoPor: { id: idDesarrollador, nombre: 'Desarrollador e2e' },
      });
    });

    it('quitarlo deja ese mismo token con 403, elimina el ajuste y registra quitar', async function () {
      await cambiar(idEncargadaPrueba, 'usuarios.gestionar', { estado: 'concedido' }).expect(200);
      await llamar('get', '/api/seguridad/usuarios', tokenEncargadaPrueba).expect(200);

      const respuesta = await cambiar(idEncargadaPrueba, 'usuarios.gestionar', {
        estado: 'quitado',
      }).expect(200);

      expect((respuesta.body as PermisosUsuario).ajustes).toEqual([]);
      await llamar('get', '/api/seguridad/usuarios', tokenEncargadaPrueba).expect(403);
      expect(await prisma.usuarioPermiso.count({ where: { usuarioId: idEncargadaPrueba } })).toBe(
        0,
      );
      const { entradas } = await historialDe(idEncargadaPrueba);
      expect(
        entradas.map(function (entrada) {
          return entrada.accion;
        }),
      ).toEqual(['quitar', 'conceder']);
    });

    it('quitar un permiso del rol y restablecerlo por defecto', async function () {
      await cambiar(idEncargadaPrueba, 'categorias.gestionar', { estado: 'quitado' }).expect(200);
      await llamar('post', '/api/inventario/categorias', tokenEncargadaPrueba, {}).expect(403);

      const respuesta = await cambiar(idEncargadaPrueba, 'categorias.gestionar', {
        estado: 'por_defecto',
      }).expect(200);

      expect((respuesta.body as PermisosUsuario).efectivos).toContain('categorias.gestionar');
      await llamar('post', '/api/inventario/categorias', tokenEncargadaPrueba, {}).expect(400);
      const { entradas } = await historialDe(idEncargadaPrueba);
      expect(
        entradas.map(function (entrada) {
          return entrada.accion;
        }),
      ).toEqual(['restablecer', 'quitar']);
    });

    it('un reintento con el mismo estado responde 200 sin escribir historial', async function () {
      await cambiar(idEmpacadorPrueba, 'costos.ver', { estado: 'concedido' }).expect(200);
      const ajuste = await prisma.usuarioPermiso.findFirstOrThrow({
        where: { usuarioId: idEmpacadorPrueba },
      });

      const reintento = await cambiar(idEmpacadorPrueba, 'costos.ver', {
        estado: 'concedido',
      }).expect(200);

      expect((reintento.body as PermisosUsuario).efectivos).toContain('costos.ver');
      expect((await historialDe(idEmpacadorPrueba)).total).toBe(1);
      const despues = await prisma.usuarioPermiso.findFirstOrThrow({
        where: { usuarioId: idEmpacadorPrueba },
      });
      expect(despues.actualizadoEn).toEqual(ajuste.actualizadoEn);
    });

    it.each([
      ['concedido', 'productos.ver'],
      ['quitado', 'costos.ver'],
      ['por_defecto', 'costos.ver'],
    ])(
      'el estado %s sobre %s que ya coincide con el rol no escribe nada',
      async function (estado, codigo) {
        await cambiar(idEmpacadorPrueba, codigo, { estado }).expect(200);

        expect((await historialDe(idEmpacadorPrueba)).total).toBe(0);
        expect(await prisma.usuarioPermiso.count({ where: { usuarioId: idEmpacadorPrueba } })).toBe(
          0,
        );
      },
    );

    it('los cambios simultáneos del mismo usuario dejan ajuste e historial coherentes', async function () {
      const estados = Array.from({ length: 12 }, function (_valor, indice) {
        return indice % 2 === 0 ? 'concedido' : 'quitado';
      });

      const respuestas = await Promise.all(
        estados.map(function (estado) {
          return cambiar(idEmpacadorPrueba, 'costos.ver', { estado });
        }),
      );

      for (const respuesta of respuestas) {
        expect(respuesta.status).toBe(200);
      }
      const { entradas } = await historialDe(idEmpacadorPrueba);
      for (let indice = 1; indice < entradas.length; indice++) {
        expect(entradas[indice].accion).not.toBe(entradas[indice - 1].accion);
      }
      const ajustes = await prisma.usuarioPermiso.findMany({
        where: { usuarioId: idEmpacadorPrueba },
      });
      if (entradas[0].accion === 'conceder') {
        expect(ajustes).toEqual([
          expect.objectContaining({ permiso: 'costos.ver', tipo: 'concedido' }),
        ]);
      } else {
        expect(ajustes).toEqual([]);
      }
    });

    it.each([
      ['un código desconocido', 'inventado.todo', 'El permiso no existe'],
      [
        'un permiso exclusivo del cliente',
        'mis_pedidos.ver',
        'El permiso mis_pedidos.ver es exclusivo del rol cliente y no se puede cambiar a un usuario con rol encargada',
      ],
      [
        'administrar permisos',
        'permisos.administrar',
        'El permiso permisos.administrar es exclusivo del rol desarrollador y no se puede cambiar a un usuario con rol encargada',
      ],
    ])('rechaza %s con 400', async function (_caso, codigo, mensaje) {
      expect(
        await mensajeDe(cambiar(idEncargadaPrueba, codigo, { estado: 'concedido' }).expect(400)),
      ).toBe(mensaje);
      expect(await prisma.usuarioPermiso.count({ where: { usuarioId: idEncargadaPrueba } })).toBe(
        0,
      );
    });

    it('rechaza cambiar los permisos de un desarrollador y los propios', async function () {
      expect(
        await mensajeDe(
          cambiar(idDesarrolladorDestino, 'costos.ver', { estado: 'quitado' }).expect(400),
        ),
      ).toBe('Los permisos de un desarrollador no se pueden cambiar: siempre tiene todos');
      expect(
        await mensajeDe(cambiar(idDesarrollador, 'costos.ver', { estado: 'quitado' }).expect(400)),
      ).toBe('No puedes cambiar tus propios permisos');
      expect(
        await prisma.usuarioPermiso.count({
          where: { usuarioId: { in: [idDesarrollador, idDesarrolladorDestino] } },
        }),
      ).toBe(0);
    });

    it.each([[{}], [{ estado: 'conceder' }], [{ estado: null }]])(
      'rechaza el cuerpo %p con 400',
      async function (cuerpo) {
        await cambiar(idEncargadaPrueba, 'costos.ver', cuerpo).expect(400);
      },
    );

    it('un usuario inexistente responde 404 y un id inválido 400', async function () {
      expect(
        await mensajeDe(cambiar(999999, 'costos.ver', { estado: 'concedido' }).expect(404)),
      ).toBe('El usuario no existe');
      await cambiar('abc', 'costos.ver', { estado: 'concedido' }).expect(400);
    });

    it.each([
      ['el dueño', 'dueno'],
      ['el dueño de la semilla', 'duenoSemilla'],
      ['la encargada', 'encargada'],
      ['el empacador', 'empacador'],
      ['el distribuidor', 'distribuidor'],
      ['el cliente', 'cliente'],
    ])('%s recibe 403', async function (_nombre, clave) {
      const tokens: Record<string, string> = {
        dueno: tokenDueno,
        duenoSemilla: tokenDuenoSemilla,
        encargada: tokenEncargada,
        empacador: tokenEmpacador,
        distribuidor: tokenDistribuidor,
        cliente: tokenCliente,
      };

      expect(
        await mensajeDe(
          cambiar(idEmpacadorPrueba, 'costos.ver', { estado: 'concedido' }, tokens[clave]).expect(
            403,
          ),
        ),
      ).toBe(MENSAJE_SIN_PERMISO);
      expect(await prisma.usuarioPermiso.count({ where: { usuarioId: idEmpacadorPrueba } })).toBe(
        0,
      );
    });

    it('sin token responde 401', async function () {
      await request(app.getHttpServer())
        .put(rutaCambio(idEmpacadorPrueba, 'costos.ver'))
        .send({ estado: 'concedido' })
        .expect(401);
    });
  });

  describe('restablecimiento de permisos', function () {
    let tokenEncargadaPrueba: string;
    let idDesarrolladorDestino: number;

    function rutaRestablecer(id: number | string) {
      return `/api/seguridad/usuarios/${id}/permisos/restablecer`;
    }

    function restablecer(id: number | string, token = tokenDesarrollador) {
      return llamar('post', rutaRestablecer(id), token);
    }

    function cambiar(id: number, codigo: string, estado: string) {
      return llamar('put', `/api/seguridad/usuarios/${id}/permisos/${codigo}`, tokenDesarrollador, {
        estado,
      }).expect(200);
    }

    async function historialDe(id: number, consulta = '?porPagina=50') {
      const respuesta = await llamar(
        'get',
        `/api/seguridad/usuarios/${id}/permisos/historial${consulta}`,
        tokenDesarrollador,
      ).expect(200);
      return respuesta.body as PaginaHistorialPermisos;
    }

    async function prepararAjustes() {
      await cambiar(idEncargadaPrueba, 'usuarios.gestionar', 'concedido');
      await cambiar(idEncargadaPrueba, 'categorias.gestionar', 'quitado');
      await cambiar(idEncargadaPrueba, 'reportes.ver', 'concedido');
    }

    beforeAll(async function () {
      tokenEncargadaPrueba = (await entrar(TELEFONO_ENCARGADA, CONTRASENA_PRUEBA)).tokenAcceso;
      idDesarrolladorDestino = await crearUsuarioPrueba(
        `${PREFIJO_TELEFONO}040`,
        'desarrollador',
        'Desarrollador a restablecer e2e',
      );
    });

    afterEach(async function () {
      const ids = [idEncargadaPrueba, idEmpacadorPrueba, idDesarrolladorDestino];
      await prisma.usuarioPermisoHistorial.deleteMany({ where: { usuarioId: { in: ids } } });
      await prisma.usuarioPermiso.deleteMany({ where: { usuarioId: { in: ids } } });
    });

    it('elimina varios ajustes, devuelve los permisos del rol y el mismo token recupera el acceso por defecto', async function () {
      await prepararAjustes();
      await llamar('get', '/api/seguridad/usuarios', tokenEncargadaPrueba).expect(200);
      await llamar('post', '/api/inventario/categorias', tokenEncargadaPrueba, {}).expect(403);

      const respuesta = await restablecer(idEncargadaPrueba).expect(200);

      expect(respuesta.body).toEqual({
        usuarioId: idEncargadaPrueba,
        rol: 'encargada',
        efectivos: [...PERMISOS_POR_ROL.encargada],
        porDefecto: [...PERMISOS_POR_ROL.encargada],
        ajustes: [],
      });
      expect(await prisma.usuarioPermiso.count({ where: { usuarioId: idEncargadaPrueba } })).toBe(
        0,
      );
      await llamar('get', '/api/seguridad/usuarios', tokenEncargadaPrueba).expect(403);
      await llamar('post', '/api/inventario/categorias', tokenEncargadaPrueba, {}).expect(400);
    });

    it('registra un restablecer por cada ajuste eliminado con el desarrollador como autor', async function () {
      await prepararAjustes();

      await restablecer(idEncargadaPrueba).expect(200);

      const historial = await historialDe(idEncargadaPrueba);
      expect(historial.total).toBe(6);
      const restablecidas = historial.entradas.slice(0, 3);
      for (const entrada of restablecidas) {
        expect(entrada).toMatchObject({
          usuario: { id: idEncargadaPrueba, nombre: 'Encargada e2e' },
          accion: 'restablecer',
          realizadoPor: { id: idDesarrollador, nombre: 'Desarrollador e2e' },
        });
      }
      expect(
        restablecidas
          .map(function (entrada) {
            return entrada.permiso;
          })
          .sort(),
      ).toEqual(['categorias.gestionar', 'reportes.ver', 'usuarios.gestionar']);
      expect(
        historial.entradas.slice(3).map(function (entrada) {
          return entrada.accion;
        }),
      ).toEqual(['conceder', 'quitar', 'conceder']);
    });

    it('elimina también ajustes guardados sin normalizar', async function () {
      await ajustar(idEmpacadorPrueba, 'productos.ver', 'concedido');
      await ajustar(idEmpacadorPrueba, 'costos.ver', 'quitado');

      await restablecer(idEmpacadorPrueba).expect(200);

      expect(await prisma.usuarioPermiso.count({ where: { usuarioId: idEmpacadorPrueba } })).toBe(
        0,
      );
      expect((await historialDe(idEmpacadorPrueba)).total).toBe(2);
    });

    it('un reintento sin ajustes responde 200 sin escribir historial', async function () {
      await prepararAjustes();
      await restablecer(idEncargadaPrueba).expect(200);
      const antes = await historialDe(idEncargadaPrueba);

      const reintento = await restablecer(idEncargadaPrueba).expect(200);

      expect((reintento.body as PermisosUsuario).ajustes).toEqual([]);
      expect(await historialDe(idEncargadaPrueba)).toEqual(antes);
    });

    it('un usuario sin ajustes nunca cambiados responde sus permisos sin historial', async function () {
      const respuesta = await restablecer(idEmpacadorPrueba).expect(200);

      expect((respuesta.body as PermisosUsuario).efectivos).toEqual([
        ...PERMISOS_POR_ROL.empacador,
      ]);
      expect((await historialDe(idEmpacadorPrueba)).total).toBe(0);
    });

    it('el historial paginado conserva el orden y no repite ni salta entradas', async function () {
      await prepararAjustes();
      await restablecer(idEncargadaPrueba).expect(200);

      const completo = await historialDe(idEncargadaPrueba);
      const ids: number[] = [];
      for (const numero of [1, 2, 3]) {
        const pagina = await historialDe(idEncargadaPrueba, `?pagina=${numero}&porPagina=2`);
        expect(pagina).toMatchObject({ total: 6, pagina: numero, porPagina: 2, totalPaginas: 3 });
        ids.push(
          ...pagina.entradas.map(function (entrada) {
            return entrada.id;
          }),
        );
      }

      expect(ids).toEqual(
        completo.entradas.map(function (entrada) {
          return entrada.id;
        }),
      );
      const primeraPagina = await historialDe(idEncargadaPrueba, '?porPagina=3');
      expect(
        primeraPagina.entradas.every(function (entrada) {
          return entrada.accion === 'restablecer';
        }),
      ).toBe(true);
    });

    it('rechaza a un usuario desarrollador y los propios permisos con 400', async function () {
      await ajustar(idDesarrolladorDestino, 'costos.ver', 'quitado');

      const destino = await restablecer(idDesarrolladorDestino).expect(400);
      expect((destino.body as { message: string }).message).toBe(
        'Los permisos de un desarrollador no se pueden cambiar: siempre tiene todos',
      );
      const propio = await restablecer(idDesarrollador).expect(400);
      expect((propio.body as { message: string }).message).toBe(
        'No puedes restablecer tus propios permisos',
      );
      expect(
        await prisma.usuarioPermiso.count({ where: { usuarioId: idDesarrolladorDestino } }),
      ).toBe(1);
      expect((await historialDe(idDesarrolladorDestino)).total).toBe(0);
    });

    it('un usuario inexistente responde 404 y un id inválido 400', async function () {
      const respuesta = await restablecer(999999).expect(404);
      expect((respuesta.body as { message: string }).message).toBe('El usuario no existe');

      await restablecer('abc').expect(400);
    });

    it.each([
      ['el dueño', 'dueno'],
      ['el dueño de la semilla', 'duenoSemilla'],
      ['la encargada', 'encargada'],
      ['el empacador', 'empacador'],
      ['el distribuidor', 'distribuidor'],
      ['el cliente', 'cliente'],
    ])('%s recibe 403 sin borrar ajustes', async function (_nombre, clave) {
      const tokens: Record<string, string> = {
        dueno: tokenDueno,
        duenoSemilla: tokenDuenoSemilla,
        encargada: tokenEncargada,
        empacador: tokenEmpacador,
        distribuidor: tokenDistribuidor,
        cliente: tokenCliente,
      };
      await ajustar(idEmpacadorPrueba, 'costos.ver', 'concedido');

      const respuesta = await restablecer(idEmpacadorPrueba, tokens[clave]).expect(403);

      expect((respuesta.body as { message: string }).message).toBe(MENSAJE_SIN_PERMISO);
      expect(await prisma.usuarioPermiso.count({ where: { usuarioId: idEmpacadorPrueba } })).toBe(
        1,
      );
    });

    it('sin token responde 401', async function () {
      await request(app.getHttpServer()).post(rutaRestablecer(idEmpacadorPrueba)).expect(401);
    });
  });

  describe('limpieza de ajustes al cambiar el rol', function () {
    let idRotativo: number;

    function cambiarRol(rol: Rol, token = tokenDesarrollador) {
      return llamar('patch', `/api/seguridad/usuarios/${idRotativo}`, token, { rol });
    }

    function cambiarPermiso(codigo: string, estado: string) {
      return llamar(
        'put',
        `/api/seguridad/usuarios/${idRotativo}/permisos/${codigo}`,
        tokenDesarrollador,
        {
          estado,
        },
      );
    }

    async function ajustesActuales() {
      const ajustes = await prisma.usuarioPermiso.findMany({
        where: { usuarioId: idRotativo },
        orderBy: { permiso: 'asc' },
      });
      return ajustes.map(function (ajuste) {
        return [ajuste.permiso, ajuste.tipo];
      });
    }

    async function historial() {
      return prisma.usuarioPermisoHistorial.findMany({
        where: { usuarioId: idRotativo },
        orderBy: { id: 'asc' },
      });
    }

    async function prepararAjustesDeEncargada() {
      await cambiarPermiso('usuarios.gestionar', 'concedido').expect(200);
      await cambiarPermiso('reportes.ver', 'concedido').expect(200);
      await cambiarPermiso('empaque.gestionar', 'concedido').expect(200);
      await cambiarPermiso('categorias.gestionar', 'quitado').expect(200);
      await cambiarPermiso('costos.ver', 'quitado').expect(200);
      await ajustar(idRotativo, 'mis_pedidos.ver', 'concedido');
      await prisma.usuarioPermisoHistorial.deleteMany({ where: { usuarioId: idRotativo } });
    }

    beforeAll(async function () {
      idRotativo = await crearUsuarioPrueba(`${PREFIJO_TELEFONO}050`, 'encargada', 'Rotativo e2e');
    });

    beforeEach(async function () {
      await prisma.usuario.update({ where: { id: idRotativo }, data: { rol: 'encargada' } });
    });

    afterEach(async function () {
      await prisma.usuarioPermisoHistorial.deleteMany({ where: { usuarioId: idRotativo } });
      await prisma.usuarioPermiso.deleteMany({ where: { usuarioId: idRotativo } });
    });

    it('al pasar a empacador elimina los ajustes inválidos o innecesarios y conserva los demás', async function () {
      await prepararAjustesDeEncargada();

      await cambiarRol('empacador').expect(200);

      expect(await ajustesActuales()).toEqual([
        ['reportes.ver', 'concedido'],
        ['usuarios.gestionar', 'concedido'],
      ]);
      const permisos = await llamar(
        'get',
        `/api/seguridad/usuarios/${idRotativo}/permisos`,
        tokenDesarrollador,
      ).expect(200);
      expect((permisos.body as PermisosUsuario).efectivos).toEqual([
        'usuarios.gestionar',
        'productos.ver',
        'ubicaciones.gestionar',
        'empaque.gestionar',
        'reportes.ver',
      ]);
    });

    it('registra un restablecer por cada ajuste eliminado con el desarrollador como autor', async function () {
      await prepararAjustesDeEncargada();

      await cambiarRol('empacador').expect(200);

      const entradas = await historial();
      expect(
        entradas
          .map(function (entrada) {
            return entrada.permiso;
          })
          .sort(),
      ).toEqual(['categorias.gestionar', 'costos.ver', 'empaque.gestionar', 'mis_pedidos.ver']);
      for (const entrada of entradas) {
        expect(entrada).toMatchObject({ accion: 'restablecer', realizadoPorId: idDesarrollador });
      }
      const pagina = await llamar(
        'get',
        `/api/seguridad/usuarios/${idRotativo}/permisos/historial`,
        tokenDesarrollador,
      ).expect(200);
      expect((pagina.body as PaginaHistorialPermisos).total).toBe(4);
    });

    it('si el dueño cambia el rol, el autor del historial es el dueño', async function () {
      await cambiarPermiso('costos.ver', 'quitado').expect(200);
      await prisma.usuarioPermisoHistorial.deleteMany({ where: { usuarioId: idRotativo } });

      await cambiarRol('distribuidor', tokenDueno).expect(200);

      expect(await ajustesActuales()).toEqual([]);
      expect(await historial()).toEqual([
        expect.objectContaining({
          permiso: 'costos.ver',
          accion: 'restablecer',
          realizadoPorId: idDueno,
        }),
      ]);
    });

    it('pasar a desarrollador se rechaza y conserva los ajustes', async function () {
      await prepararAjustesDeEncargada();
      const antes = await ajustesActuales();
      const historialAntes = await historial();

      await cambiarRol('desarrollador').expect(403);

      expect(await ajustesActuales()).toEqual(antes);
      expect(await historial()).toEqual(historialAntes);
      expect((await prisma.usuario.findUniqueOrThrow({ where: { id: idRotativo } })).rol).toBe(
        'encargada',
      );
    });

    it.each([
      ['con el mismo rol', { rol: 'encargada' }],
      ['sin rol', { nombre: 'Rotativo renombrado e2e' }],
    ])('una edición %s no limpia ni agrega historial', async function (_caso, cuerpo) {
      await prepararAjustesDeEncargada();
      const antes = await ajustesActuales();

      await llamar(
        'patch',
        `/api/seguridad/usuarios/${idRotativo}`,
        tokenDesarrollador,
        cuerpo,
      ).expect(200);

      expect(await ajustesActuales()).toEqual(antes);
      expect(await historial()).toEqual([]);
    });

    it('si la limpieza falla, el cambio de rol también se revierte', async function () {
      await prepararAjustesDeEncargada();
      const antes = await ajustesActuales();
      await clientePropietario().$executeRawUnsafe(`
        CREATE OR REPLACE FUNCTION e2e_fallar_historial() RETURNS trigger AS $$
        BEGIN
          RAISE EXCEPTION 'fallo forzado por la prueba';
        END;
        $$ LANGUAGE plpgsql`);
      await clientePropietario().$executeRawUnsafe(`
        CREATE TRIGGER e2e_fallar_historial BEFORE INSERT ON usuario_permisos_historial
        FOR EACH ROW WHEN (NEW.usuario_id = ${idRotativo}) EXECUTE FUNCTION e2e_fallar_historial()`);
      try {
        const respuesta = await cambiarRol('empacador');
        expect(respuesta.status).toBe(500);
      } finally {
        await clientePropietario().$executeRawUnsafe(
          'DROP TRIGGER IF EXISTS e2e_fallar_historial ON usuario_permisos_historial',
        );
        await clientePropietario().$executeRawUnsafe(
          'DROP FUNCTION IF EXISTS e2e_fallar_historial()',
        );
      }

      const usuario = await prisma.usuario.findUniqueOrThrow({ where: { id: idRotativo } });
      expect(usuario.rol).toBe('encargada');
      expect(await ajustesActuales()).toEqual(antes);
      expect(await historial()).toEqual([]);
    });

    it('un cambio de rol simultáneo con un cambio de permiso deja ajustes válidos para el rol final', async function () {
      for (let intento = 0; intento < 5; intento++) {
        await prisma.usuarioPermiso.deleteMany({ where: { usuarioId: idRotativo } });
        await prisma.usuario.update({ where: { id: idRotativo }, data: { rol: 'encargada' } });

        const [rol, permiso] = await Promise.all([
          cambiarRol('empacador'),
          cambiarPermiso('empaque.gestionar', 'concedido'),
        ]);

        expect(rol.status).toBe(200);
        expect(permiso.status).toBe(200);
        expect(await ajustesActuales()).toEqual([]);
      }
    });
  });

  describe('carreras al cambiar el rol', function () {
    function patch(id: number, cuerpo: object, token = tokenDesarrollador) {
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

    async function activosDe(rol: Rol, ids: number[]) {
      return prisma.usuario.count({ where: { rol, activo: true, id: { in: ids } } });
    }

    it('revalida con el rol bloqueado: un dueño no puede cambiar a quien pasó a desarrollador mientras esperaba', async function () {
      const idObjetivo = await crearUsuarioPrueba(
        `${PREFIJO_TELEFONO}060`,
        'encargada',
        'Objetivo carrera e2e',
      );
      let enCurso: Promise<request.Response> | null = null;

      await prisma.$transaction(
        async function (tx) {
          await tx.$queryRaw`SELECT id FROM usuarios WHERE id = ${idObjetivo} FOR UPDATE`;
          await tx.usuario.update({ where: { id: idObjetivo }, data: { rol: 'desarrollador' } });
          enCurso = enviar(patch(idObjetivo, { rol: 'empacador' }, tokenDueno));
          await esperarBloqueo();
        },
        { timeout: 15000 },
      );
      const respuesta = await (enCurso as unknown as Promise<request.Response>);

      expect(respuesta.status).toBe(403);
      expect((respuesta.body as { message: string }).message).toBe(MENSAJE_SOLO_DESARROLLADOR);
      const objetivo = await prisma.usuario.findUniqueOrThrow({ where: { id: idObjetivo } });
      expect(objetivo.rol).toBe('desarrollador');
      expect(await prisma.usuarioPermisoHistorial.count({ where: { usuarioId: idObjetivo } })).toBe(
        0,
      );
      await prisma.usuario.update({ where: { id: idObjetivo }, data: { activo: false } });
    });

    it('dos cambios simultáneos no pueden dejar cero dueños activos ni cambios parciales', async function () {
      const idA = await crearUsuarioPrueba(`${PREFIJO_TELEFONO}070`, 'dueno', 'Dueño A e2e');
      const idB = await crearUsuarioPrueba(`${PREFIJO_TELEFONO}071`, 'dueno', 'Dueño B e2e');
      const otros = await prisma.usuario.findMany({
        where: { rol: 'dueno', activo: true, id: { notIn: [idA, idB] } },
        select: { id: true },
      });
      const idsOtros = otros.map(function (usuario) {
        return usuario.id;
      });
      await prisma.usuario.updateMany({ where: { id: { in: idsOtros } }, data: { activo: false } });
      try {
        for (let ronda = 0; ronda < 4; ronda++) {
          await prisma.usuarioPermisoHistorial.deleteMany({ where: { usuarioId: idB } });
          await prisma.usuarioPermiso.deleteMany({ where: { usuarioId: idB } });
          await prisma.usuario.updateMany({
            where: { id: { in: [idA, idB] } },
            data: { rol: 'dueno', activo: true },
          });
          await ajustar(idB, 'usuarios.gestionar', 'quitado');

          const respuestas = await Promise.all([
            patch(idA, { activo: false }),
            patch(idB, { rol: 'encargada' }),
          ]);

          expect(
            respuestas
              .map(function (respuesta) {
                return respuesta.status;
              })
              .sort(),
          ).toEqual([200, 400]);
          const rechazada = respuestas.find(function (respuesta) {
            return respuesta.status === 400;
          });
          expect((rechazada?.body as { message: string }).message).toBe(
            'Debe quedar al menos un dueño activo',
          );
          expect(await activosDe('dueno', [idA, idB])).toBe(1);
          const b = await prisma.usuario.findUniqueOrThrow({ where: { id: idB } });
          const ajustesB = await prisma.usuarioPermiso.count({ where: { usuarioId: idB } });
          const historialB = await prisma.usuarioPermisoHistorial.findMany({
            where: { usuarioId: idB },
          });
          if (b.rol === 'encargada') {
            expect(ajustesB).toBe(0);
            expect(historialB).toEqual([
              expect.objectContaining({
                permiso: 'usuarios.gestionar',
                accion: 'restablecer',
                realizadoPorId: idDesarrollador,
              }),
            ]);
            expect((await prisma.usuario.findUniqueOrThrow({ where: { id: idA } })).activo).toBe(
              true,
            );
          } else {
            expect(b.activo).toBe(true);
            expect(ajustesB).toBe(1);
            expect(historialB).toEqual([]);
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

    it('dos desarrolladores que se desactivan mutuamente no dejan cero desarrolladores activos', async function () {
      const idSegundo = await crearUsuarioPrueba(
        `${PREFIJO_TELEFONO}080`,
        'desarrollador',
        'Segundo desarrollador carrera e2e',
      );
      const tokenSegundo = (await entrar(`${PREFIJO_TELEFONO}080`, CONTRASENA_PRUEBA)).tokenAcceso;
      const otros = await prisma.usuario.findMany({
        where: {
          rol: 'desarrollador',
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
            data: { rol: 'desarrollador', activo: true },
          });

          const respuestas = await Promise.all([
            patch(idSegundo, { activo: false }, tokenDesarrollador),
            patch(idDesarrollador, { activo: false }, tokenSegundo),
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
              return [200, 400, 401].includes(estado);
            }),
          ).toBe(true);
          expect(await activosDe('desarrollador', [idDesarrollador, idSegundo])).toBe(1);
          const primero = await prisma.usuario.findUniqueOrThrow({
            where: { id: idDesarrollador },
          });
          const segundo = await prisma.usuario.findUniqueOrThrow({ where: { id: idSegundo } });
          if (estados[0] === 200) {
            expect(segundo.activo).toBe(false);
            expect(primero).toMatchObject({ rol: 'desarrollador', activo: true });
          } else {
            expect(primero).toMatchObject({ rol: 'desarrollador', activo: false });
            expect(segundo).toMatchObject({ rol: 'desarrollador', activo: true });
          }
        }
      } finally {
        await prisma.usuario.update({
          where: { id: idDesarrollador },
          data: { rol: 'desarrollador', activo: true },
        });
        await prisma.usuario.update({ where: { id: idSegundo }, data: { activo: false } });
        await prisma.usuario.updateMany({
          where: { id: { in: idsOtros } },
          data: { activo: true },
        });
        await prisma.usuarioPermisoHistorial.deleteMany({ where: { usuarioId: idDesarrollador } });
      }
    });
  });
});
