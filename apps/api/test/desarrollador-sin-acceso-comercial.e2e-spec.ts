import 'dotenv/config';
import { RequestMethod } from '@nestjs/common';
import { METHOD_METADATA, PATH_METADATA } from '@nestjs/common/constants';
import { DiscoveryModule, DiscoveryService, MetadataScanner } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { hash } from 'bcryptjs';
import request from 'supertest';
import {
  ambitoDe,
  PERMISOS,
  PERMISOS_ROL_PREDETERMINADO,
  requiereMfa,
  type CatalogoPermisos,
  type PerfilUsuario,
  type Permiso,
  type RespuestaInicioSesion,
  type RolPredeterminado,
} from '@almacenity/tipos';
import { AppModule } from './../src/app.module';
import { configurarAplicacion, PREFIJO_API } from './../src/comun/configurar-aplicacion';
import { CLAVE_PERMISOS, CLAVE_PERMISOS_TODOS } from './../src/comun/decoradores/permiso.decorator';
import { MENSAJE_SIN_PERMISO } from './../src/comun/mensajes';
import type { PrismaClient } from './../src/generated/prisma/client';
import { asignacionDeRol, clientePropietario, poolPropietario } from './propietario';

const PREFIJO_TELEFONO = '3990156';
const CONTRASENA_PRUEBA = 'clave-d156-e2e';
const CONTRASENA_SEMILLA = process.env.SEMILLA_DUENO_CONTRASENA as string;
const ROLES_SEMILLA: [RolPredeterminado, string][] = [
  ['dueno', process.env.SEMILLA_DUENO_TELEFONO as string],
  ['encargada', '3000000001'],
  ['empacador', '3000000002'],
  ['distribuidor', '3000000003'],
  ['cliente', '3000000004'],
];
const RUTAS_DE_PLATAFORMA = [
  'GET /api/seguridad/permisos/catalogo',
  'GET /api/seguridad/usuarios/:id/permisos',
  'GET /api/seguridad/usuarios/:id/permisos/historial',
];
const TABLAS_COMERCIALES = [
  'productos',
  'variantes',
  'precios',
  'movimientos_inventario',
  'cuartos',
  'ubicaciones',
  'categorias',
  'clientes',
  'pedidos',
  'pedido_detalles',
  'facturas',
  'pagos',
  'devoluciones',
  'roles',
  'rol_permisos',
];

interface RutaConPermiso {
  clave: string;
  metodo: string;
  ruta: string;
  permisos: Permiso[];
}

function rutas(valor: unknown): string[] {
  if (Array.isArray(valor)) {
    return valor as string[];
  }
  return typeof valor === 'string' ? [valor] : [''];
}

function unir(...partes: string[]): string {
  return `/${partes.join('/')}`.replace(/\/+/g, '/').replace(/\/$/, '');
}

function rutasConPermiso(app: NestExpressApplication): RutaConPermiso[] {
  const escaner = app.get(MetadataScanner);
  const resultado = new Map<string, RutaConPermiso>();
  for (const envoltorio of app.get(DiscoveryService).getControllers()) {
    const clase = envoltorio.metatype as (new (...args: unknown[]) => unknown) | null;
    if (!clase) {
      continue;
    }
    const prototipo = clase.prototype as Record<string, unknown>;
    for (const nombre of escaner.getAllMethodNames(prototipo)) {
      const manejador = prototipo[nombre] as object;
      const metodo = Reflect.getMetadata(METHOD_METADATA, manejador) as RequestMethod | undefined;
      const permisos = [CLAVE_PERMISOS, CLAVE_PERMISOS_TODOS].flatMap(function (clave) {
        return (Reflect.getMetadata(clave, manejador) ??
          Reflect.getMetadata(clave, clase) ??
          []) as Permiso[];
      });
      if (metodo === undefined || permisos.length === 0) {
        continue;
      }
      for (const base of rutas(Reflect.getMetadata(PATH_METADATA, clase))) {
        for (const ruta of rutas(Reflect.getMetadata(PATH_METADATA, manejador))) {
          const completa = unir(PREFIJO_API, base, ruta);
          const clave = `${RequestMethod[metodo]} ${completa}`;
          resultado.set(clave, {
            clave,
            metodo: RequestMethod[metodo].toLowerCase(),
            ruta: completa.replace(/:[A-Za-z]+/g, '1'),
            permisos,
          });
        }
      }
    }
  }
  return [...resultado.values()];
}

describe('El desarrollador sin acceso comercial (D156) (e2e)', function () {
  let app: NestExpressApplication;
  let prisma: PrismaClient;
  let tokenDesarrollador: string;
  let conPermiso: RutaConPermiso[];

  async function entrar(telefono: string, contrasena: string): Promise<string> {
    const respuesta = await request(app.getHttpServer())
      .post('/api/seguridad/iniciar-sesion')
      .send({ telefono, contrasena })
      .expect(200);
    return (respuesta.body as RespuestaInicioSesion).tokenAcceso;
  }

  function llamar(metodo: string, ruta: string, token = tokenDesarrollador) {
    return request(app.getHttpServer())
      [metodo as 'get' | 'post' | 'put' | 'patch' | 'delete'](ruta)
      .set('Authorization', `Bearer ${token}`);
  }

  async function perfilDe(token: string): Promise<PerfilUsuario> {
    return (await llamar('get', '/api/seguridad/perfil', token).expect(200)).body as PerfilUsuario;
  }

  async function huellaComercial(): Promise<Record<string, string>> {
    const huella: Record<string, string> = {};
    for (const tabla of TABLAS_COMERCIALES) {
      const { rows } = await poolPropietario().query<{ huella: string }>(
        `SELECT count(*) || ':' || coalesce(md5(string_agg(t::text, '|' ORDER BY t.id)), '') AS huella
         FROM "${tabla}" t`,
      );
      huella[tabla] = rows[0].huella;
    }
    return huella;
  }

  async function limpiar() {
    await prisma.usuario.deleteMany({ where: { telefono: { startsWith: PREFIJO_TELEFONO } } });
  }

  beforeAll(async function () {
    const modulo = await Test.createTestingModule({
      imports: [AppModule, DiscoveryModule],
    }).compile();
    app = modulo.createNestApplication<NestExpressApplication>();
    configurarAplicacion(app);
    await app.init();
    prisma = clientePropietario();
    await limpiar();
    await prisma.usuario.create({
      data: {
        nombre: 'Desarrollador D156 e2e',
        telefono: `${PREFIJO_TELEFONO}001`,
        ...(await asignacionDeRol('desarrollador')),
        contrasenaHash: await hash(CONTRASENA_PRUEBA, 4),
      },
    });
    tokenDesarrollador = await entrar(`${PREFIJO_TELEFONO}001`, CONTRASENA_PRUEBA);
    conPermiso = rutasConPermiso(app);
  });

  afterAll(async function () {
    await limpiar();
    await app.close();
  });

  it('su perfil trae solo los permisos de plataforma y su clase sigue exigiendo MFA', async function () {
    const perfil = await perfilDe(tokenDesarrollador);

    expect(perfil).toMatchObject({ clase: 'desarrollador', rolAsignado: null });
    expect(perfil.permisos).toEqual(['permisos.administrar']);
    expect(requiereMfa(perfil.clase, perfil.permisos)).toBe(true);
  });

  it('solo tres rutas de la empresa aceptan un permiso de plataforma', function () {
    expect(
      conPermiso
        .filter(function (ruta) {
          return ruta.permisos.some(function (permiso) {
            return ambitoDe(permiso) === 'plataforma';
          });
        })
        .map(function (ruta) {
          return ruta.clave;
        })
        .sort(),
    ).toEqual(RUTAS_DE_PLATAFORMA);
  });

  it('recibe 403 al llamar directamente a todas las demás rutas con permiso, sin cambiar datos', async function () {
    const negadas = conPermiso.filter(function (ruta) {
      return !RUTAS_DE_PLATAFORMA.includes(ruta.clave);
    });
    const exigidos = new Set(
      negadas.flatMap(function (ruta) {
        return ruta.permisos;
      }),
    );
    expect(negadas.length).toBeGreaterThan(80);
    for (const prefijo of [
      'productos.',
      'costos.',
      'pedidos.',
      'facturas.',
      'cobros.',
      'pagos.',
      'reportes.',
      'clientes.',
      'usuarios.',
      'roles.',
      'mis_pedidos.',
    ]) {
      expect(
        [...exigidos].some(function (permiso) {
          return permiso.startsWith(prefijo);
        }),
      ).toBe(true);
    }
    const antes = await huellaComercial();

    const fallos: string[] = [];
    for (const ruta of negadas) {
      const respuesta = await llamar(ruta.metodo, ruta.ruta).send({});
      const mensaje = (respuesta.body as { message?: string }).message;
      if (respuesta.status !== 403 || mensaje !== MENSAJE_SIN_PERMISO) {
        fallos.push(`${ruta.clave}: ${respuesta.status} ${mensaje}`);
      }
    }

    expect(fallos).toEqual([]);
    expect(await huellaComercial()).toEqual(antes);
  });

  it('conserva el catálogo y la consulta de permisos e historial de un usuario, sin datos comerciales', async function () {
    const { id } = await prisma.usuario.findFirstOrThrow({
      where: { telefono: '3000000001', empresaId: 1 },
      select: { id: true },
    });

    const catalogo = await llamar('get', '/api/seguridad/permisos/catalogo').expect(200);
    const permisos = await llamar('get', `/api/seguridad/usuarios/${id}/permisos`).expect(200);
    await llamar('get', `/api/seguridad/usuarios/${id}/permisos/historial`).expect(200);

    expect((catalogo.body as CatalogoPermisos).length).toBe(PERMISOS.length);
    expect(Object.keys(permisos.body as object).sort()).toEqual([
      'clase',
      'efectivos',
      'rolAsignado',
      'usuarioId',
    ]);
  });

  it.each(ROLES_SEMILLA)(
    'el rol predeterminado %s conserva exactamente sus permisos',
    async function (rol, telefono) {
      const perfil = await perfilDe(await entrar(telefono, CONTRASENA_SEMILLA));

      expect([...perfil.permisos].sort()).toEqual([...PERMISOS_ROL_PREDETERMINADO[rol]].sort());
    },
  );
});
