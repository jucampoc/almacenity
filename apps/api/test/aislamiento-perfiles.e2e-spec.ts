import 'dotenv/config';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import type { RespuestaInicioSesion } from '@almacenity/tipos';
import { AppModule } from './../src/app.module';
import { configurarAplicacion } from './../src/comun/configurar-aplicacion';
import type { PrismaClient } from './../src/generated/prisma/client';
import { INVENTARIO_RUTAS } from './aislamiento/inventario-rutas';
import {
  limpiarEmpresaB,
  sembrarEmpresaB,
  type SemillaEmpresaB,
} from './aislamiento/semilla-empresa-b';
import { clientePropietario } from './propietario';
import { hostDeToken } from './dominio-e2e';

const ARCHIVO_CASOS = 'aislamiento-perfiles.e2e-spec.ts';
const TABLAS = ['usuarios', 'clientes'];
const MARCAS_B = ['Usuario B', 'aislamiento-b.prueba', 'aislamiento B', '3990098'];

type Metodo = 'get' | 'post' | 'patch';

describe('Aislamiento de empleados comunes y perfiles de clientes entre empresas (e2e)', function () {
  let app: NestExpressApplication;
  let prisma: PrismaClient;
  let semilla: SemillaEmpresaB;
  let tokenDueno: string;
  const cubiertas = new Set<string>();

  function como(metodo: Metodo, ruta: string, plantilla: string) {
    cubiertas.add(`${metodo.toUpperCase()} /api${plantilla}`);
    return request(app.getHttpServer())
      [metodo](`/api${ruta}`)
      .set('Authorization', `Bearer ${tokenDueno}`)
      .set('Host', hostDeToken(tokenDueno));
  }

  async function huellaB(): Promise<Record<string, string>> {
    const resultado: Record<string, string> = {};
    for (const tabla of TABLAS) {
      const [fila] = await prisma.$queryRawUnsafe<{ huella: string }[]>(
        `SELECT count(*)::int || ':' || md5(coalesce(string_agg(to_jsonb(t)::text, '|' ORDER BY t."id"), '')) AS "huella"
         FROM "${tabla}" t WHERE t."empresa_id" = $1`,
        semilla.empresaId,
      );
      resultado[tabla] = fila.huella;
    }
    return resultado;
  }

  function sinDatosDeB(texto: string): void {
    for (const marca of MARCAS_B) {
      expect(texto).not.toContain(marca);
    }
  }

  async function noEncontrado(peticion: request.Test, mensaje: string): Promise<void> {
    const antes = await huellaB();
    const respuesta = await peticion;
    expect(respuesta.status).toBe(404);
    expect((respuesta.body as { message: string }).message).toBe(mensaje);
    sinDatosDeB(respuesta.text);
    expect(await huellaB()).toEqual(antes);
  }

  async function listaSinB(peticion: request.Test): Promise<void> {
    const antes = await huellaB();
    const respuesta = await peticion;
    expect(respuesta.status).toBe(200);
    sinDatosDeB(respuesta.text);
    expect(await huellaB()).toEqual(antes);
  }

  beforeAll(async function () {
    const modulo: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = modulo.createNestApplication<NestExpressApplication>();
    configurarAplicacion(app);
    await app.init();
    prisma = clientePropietario();
    await limpiarEmpresaB(prisma);
    semilla = await sembrarEmpresaB(prisma);
    await prisma.cliente.create({
      data: {
        empresaId: semilla.empresaId,
        nombre: 'Cliente inactivo aislamiento B',
        telefono: '3990098199',
        direccion: 'Calle B # 1-01',
        activo: false,
      },
    });
    const respuesta = await request(app.getHttpServer())
      .post('/api/seguridad/iniciar-sesion')
      .send({
        telefono: process.env.SEMILLA_DUENO_TELEFONO as string,
        contrasena: process.env.SEMILLA_DUENO_CONTRASENA as string,
      })
      .expect(200);
    tokenDueno = (respuesta.body as RespuestaInicioSesion).tokenAcceso;
  });

  afterAll(async function () {
    await limpiarEmpresaB(prisma);
    await app.close();
  });

  describe('empleados comunes', function () {
    it('el listado de A no incluye empleados de B, ni buscando su nombre o teléfono', async function () {
      for (const busqueda of ['', '?busqueda=Usuario%20B', '?busqueda=3990098']) {
        await listaSinB(como('get', `/seguridad/empleados${busqueda}`, '/seguridad/empleados'));
      }
    });

    it('GET /seguridad/empleados/:id de B responde 404', async function () {
      await noEncontrado(
        como(
          'get',
          `/seguridad/empleados/${semilla.usuarios.encargada.id}`,
          '/seguridad/empleados/:id',
        ),
        'El empleado no existe',
      );
    });

    it('PATCH /seguridad/empleados/:id de B responde 404 sin cambiar B', async function () {
      await noEncontrado(
        como(
          'patch',
          `/seguridad/empleados/${semilla.usuarios.encargada.id}`,
          '/seguridad/empleados/:id',
        ).send({ nombre: 'Cambiado desde A', activo: false }),
        'El empleado no existe',
      );
    });
  });

  describe('perfiles de clientes', function () {
    it('PATCH /ventas/clientes/:id de B responde 404 sin cambiar B', async function () {
      await noEncontrado(
        como('patch', `/ventas/clientes/${semilla.clienteId}`, '/ventas/clientes/:id').send({
          nombre: 'Cambiado desde A',
        }),
        'El cliente no existe',
      );
    });

    it('el listado de inactivos de A no incluye perfiles de B', async function () {
      for (const busqueda of ['', '?busqueda=aislamiento', '?busqueda=3990098199']) {
        await listaSinB(
          como('get', `/ventas/clientes/inactivos${busqueda}`, '/ventas/clientes/inactivos'),
        );
      }
    });

    it('POST /ventas/clientes/:id/desactivar de B responde 404 sin cambiar B', async function () {
      await noEncontrado(
        como(
          'post',
          `/ventas/clientes/${semilla.clienteId}/desactivar`,
          '/ventas/clientes/:id/desactivar',
        ),
        'El cliente no existe',
      );
    });

    it('POST /ventas/clientes/:id/reactivar de B responde 404 sin cambiar B', async function () {
      const inactivo = await prisma.cliente.findFirstOrThrow({
        where: { empresaId: semilla.empresaId, activo: false },
      });
      await noEncontrado(
        como('post', `/ventas/clientes/${inactivo.id}/reactivar`, '/ventas/clientes/:id/reactivar'),
        'El cliente no existe',
      );
    });
  });

  it('cubre exactamente las rutas que el inventario de rutas asigna a este archivo', function () {
    const asignadas = Object.entries(INVENTARIO_RUTAS)
      .filter(function ([, estado]) {
        return 'caso' in estado && estado.caso === ARCHIVO_CASOS;
      })
      .map(function ([ruta]) {
        return ruta;
      })
      .sort();

    expect([...cubiertas].sort()).toEqual(asignadas);
  });
});
