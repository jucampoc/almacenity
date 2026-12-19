import 'dotenv/config';
import { randomBytes, randomUUID } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { hash } from 'bcryptjs';
import request from 'supertest';
import type { EmpresaPlataforma, RespuestaInicioSesion } from '@almacenity/tipos';
import { hashearContrasena } from './../prisma/aprovisionamiento-operadores';
import { AppModule } from './../src/app.module';
import { configurarAplicacion } from './../src/comun/configurar-aplicacion';
import { NOMBRE_COOKIE_SEGURA } from './../src/plataforma/autenticacion/cookie-sesion';
import { MENSAJE_PERMISO_PLATAFORMA } from './../src/plataforma/autenticacion/mensajes-plataforma';
import { MENSAJE_EMPRESA_PLATAFORMA_INEXISTENTE } from './../src/plataforma/empresas/empresas-plataforma.service';
import { codigoTotp, pasoDeTiempo } from './../src/plataforma/mfa/totp';
import { borrarEmpresasDePrueba } from './borrar-empresa-de-prueba';
import { HOST_PLATAFORMA_E2E, ORIGEN_PLATAFORMA_E2E, hostDeEmpresa } from './dominio-e2e';
import { asignacionDeRol, clientePropietario, poolPropietario } from './propietario';

const FRASE = 'frase de acceso del panel de empresas e2e';
const CONTRASENA_EMPRESA = 'clave-panel-e2e';
const TELEFONO_DESARROLLADOR = '3990207001';
const TELEFONO_DUENO = '3990207002';
const MARCA = `Panel ${randomBytes(4).toString('hex')}`;
const CAMPOS = [
  'activa',
  'codigoEmpresa',
  'creadoEn',
  'estadoOperativo',
  'id',
  'identificador',
  'interna',
  'nombre',
  'situacionSuscripcion',
  'subdominio',
  'suscripcion',
  'suspendidaPorImpago',
  'versionEstado',
];

function cookieDe(respuesta: request.Response): string {
  const cabecera = respuesta.headers['set-cookie'] as unknown as string[] | undefined;
  const linea = (cabecera ?? []).find(function (texto) {
    return texto.startsWith(`${NOMBRE_COOKIE_SEGURA}=`);
  }) as string;
  return linea.slice(NOMBRE_COOKIE_SEGURA.length + 1).split(';')[0];
}

function idsDe(respuesta: request.Response): number[] {
  return (respuesta.body as EmpresaPlataforma[]).map(function (empresa) {
    return empresa.id;
  });
}

describe('Panel de empresas de la plataforma (e2e)', function () {
  let app: NestExpressApplication;
  let hashFrase: string;
  let administrador: string;
  let norte: number;
  let sur: number;
  let literal: number;

  async function operador(permisos: string[], conMfa = true): Promise<string> {
    const correo = `panel.${randomBytes(6).toString('hex')}@prueba.co`;
    await poolPropietario().query(
      `INSERT INTO operadores_plataforma (nombre, correo, contrasena_hash, correo_verificado_en, permisos, actualizado_en)
       VALUES ('Operador panel', $1, $2, now(), $3::text[], now())`,
      [correo, hashFrase, permisos],
    );
    const inicio = await request(app.getHttpServer())
      .post('/api/plataforma/sesion/iniciar')
      .set('Host', HOST_PLATAFORMA_E2E)
      .set('Origin', ORIGEN_PLATAFORMA_E2E)
      .send({ correo, contrasena: FRASE })
      .expect(200);
    const previa = cookieDe(inicio);
    if (!conMfa) {
      return previa;
    }
    const totp = await request(app.getHttpServer())
      .post('/api/plataforma/mfa/totp')
      .set('Host', HOST_PLATAFORMA_E2E)
      .set('Origin', ORIGEN_PLATAFORMA_E2E)
      .set('Cookie', `${NOMBRE_COOKIE_SEGURA}=${previa}`)
      .expect(200);
    const confirmacion = await request(app.getHttpServer())
      .post('/api/plataforma/mfa/totp/confirmar')
      .set('Host', HOST_PLATAFORMA_E2E)
      .set('Origin', ORIGEN_PLATAFORMA_E2E)
      .set('Cookie', `${NOMBRE_COOKIE_SEGURA}=${previa}`)
      .send({
        codigo: codigoTotp((totp.body as { secreto: string }).secreto, pasoDeTiempo(Date.now())),
      })
      .expect(200);
    return cookieDe(confirmacion);
  }

  function consultar(ruta: string, sesion = administrador) {
    return request(app.getHttpServer())
      .get(`/api/plataforma/empresas${ruta}`)
      .set('Host', HOST_PLATAFORMA_E2E)
      .set('Cookie', `${NOMBRE_COOKIE_SEGURA}=${sesion}`);
  }

  function escribir(
    metodo: 'post' | 'patch',
    ruta: string,
    cuerpo: Record<string, unknown>,
    sesion: string,
  ) {
    return request(app.getHttpServer())
      [metodo](`/api/plataforma/empresas${ruta}`)
      .set('Host', HOST_PLATAFORMA_E2E)
      .set('Origin', ORIGEN_PLATAFORMA_E2E)
      .set('Cookie', `${NOMBRE_COOKIE_SEGURA}=${sesion}`)
      .send(cuerpo);
  }

  async function nuevaEmpresa(nombre: string): Promise<number> {
    const { rows } = await poolPropietario().query<{ id: number }>(
      `INSERT INTO empresas (nombre, identificador, actualizado_en)
       VALUES ($1, $2, now()) RETURNING id`,
      [nombre, `panel-${randomBytes(4).toString('hex')}`],
    );
    return rows[0].id;
  }

  async function filaDe(id: number) {
    const { rows } = await poolPropietario().query<Record<string, unknown>>(
      'SELECT * FROM empresas WHERE id = $1',
      [id],
    );
    return rows[0];
  }

  beforeAll(async function () {
    hashFrase = await hashearContrasena(FRASE);
    const modulo = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = modulo.createNestApplication<NestExpressApplication>();
    configurarAplicacion(app);
    await app.init();
    norte = await nuevaEmpresa(`${MARCA} Ñandú Norte`);
    sur = await nuevaEmpresa(`${MARCA} Sur`);
    literal = await nuevaEmpresa(`${MARCA} 100%_real`);
    administrador = await operador(['plataforma.empresas.ver', 'plataforma.empresas.suspender']);
    await escribir(
      'post',
      `/${sur}/suspender`,
      { motivo: 'Prueba del panel', versionEsperada: 0, claveIdempotencia: randomUUID() },
      administrador,
    ).expect(200);
  });

  afterAll(async function () {
    await clientePropietario().usuario.deleteMany({
      where: { telefono: { in: [TELEFONO_DESARROLLADOR, TELEFONO_DUENO] } },
    });
    await borrarEmpresasDePrueba([norte, sur, literal]);
    await app.close();
  });

  it('busca por nombre sin distinguir mayúsculas y trata los comodines como texto', async function () {
    const marca = encodeURIComponent(MARCA.toUpperCase());
    expect(idsDe(await consultar(`?nombre=${marca}`).expect(200))).toEqual([norte, sur, literal]);
    const nandu = encodeURIComponent('  ÑANDÚ norte ');
    expect(idsDe(await consultar(`?nombre=${nandu}`).expect(200))).toEqual([norte]);
    expect(idsDe(await consultar(`?nombre=${encodeURIComponent('%_')}`).expect(200))).toEqual([
      literal,
    ]);
    const inyeccion = encodeURIComponent("' OR 1=1 --");
    expect(idsDe(await consultar(`?nombre=${inyeccion}`).expect(200))).toEqual([]);
  });

  it('filtra por estado, también combinado con el nombre', async function () {
    const marca = encodeURIComponent(MARCA);
    expect(idsDe(await consultar(`?nombre=${marca}&estado=suspendida`).expect(200))).toEqual([sur]);
    expect(idsDe(await consultar(`?nombre=${marca}&estado=activa`).expect(200))).toEqual([
      norte,
      literal,
    ]);
    const suspendidas = (await consultar('?estado=suspendida').expect(200))
      .body as EmpresaPlataforma[];
    expect(
      suspendidas.every(function (empresa) {
        return empresa.estadoOperativo === 'suspendida';
      }),
    ).toBe(true);
  });

  it.each([
    '?estado=cancelada',
    '?estado=',
    `?nombre=${'a'.repeat(81)}`,
    '?nombre=a&nombre=b',
    '?empresaId=1',
  ])('rechaza el filtro %s con 400', async function (ruta) {
    await consultar(ruta).expect(400);
  });

  it('abre solo la empresa pedida, con los mismos campos del listado y sin caché', async function () {
    const respuesta = await consultar(`/${norte}`).expect(200);
    const empresa = respuesta.body as EmpresaPlataforma;
    expect(Object.keys(empresa).sort()).toEqual(CAMPOS);
    expect(empresa).toMatchObject({ id: norte, nombre: `${MARCA} Ñandú Norte` });
    expect(JSON.stringify(empresa)).not.toContain(`${MARCA} Sur`);
    expect(respuesta.headers['cache-control']).toBe('no-store');
  });

  it('una empresa inexistente responde 404 y un identificador mal escrito, 400', async function () {
    for (const id of ['0', '-1', '2147483647', '99999999999']) {
      const respuesta = await consultar(`/${id}`).expect(404);
      expect(respuesta.body).toMatchObject({ message: MENSAJE_EMPRESA_PLATAFORMA_INEXISTENTE });
    }
    await consultar('/abc').expect(400);
  });

  it('gestionar una empresa no cambia las demás', async function () {
    const [otra, tercera] = [await filaDe(sur), await filaDe(literal)];
    await escribir(
      'post',
      `/${norte}/suspender`,
      { motivo: 'Solo la del norte', versionEsperada: 0, claveIdempotencia: randomUUID() },
      administrador,
    ).expect(200);
    expect((await consultar(`/${norte}`).expect(200)).body).toMatchObject({
      estadoOperativo: 'suspendida',
      versionEstado: 1,
    });
    expect(await filaDe(sur)).toEqual(otra);
    expect(await filaDe(literal)).toEqual(tercera);
    await escribir(
      'post',
      `/${norte}/reactivar`,
      { motivo: 'Vuelve a operar', versionEsperada: 1, claveIdempotencia: randomUUID() },
      administrador,
    ).expect(200);
  });

  it('ver empresas no permite gestionarlas con llamadas directas', async function () {
    const soloVer = await operador(['plataforma.empresas.ver']);
    await consultar(`/${norte}`, soloVer).expect(200);
    const antes = await filaDe(norte);
    const cambio = { motivo: 'Sin permiso', versionEsperada: 2, claveIdempotencia: randomUUID() };
    for (const respuesta of [
      await escribir('post', `/${norte}/suspender`, cambio, soloVer),
      await escribir('post', `/${norte}/reactivar`, cambio, soloVer),
      await escribir('patch', `/${norte}/subdominio`, { subdominio: 'panel-ajeno' }, soloVer),
      await escribir('patch', `/${norte}/codigo`, { codigo: 'panel-ajeno' }, soloVer),
      await escribir(
        'post',
        `/${norte}/invitaciones`,
        { nombre: 'Persona', correo: 'persona@prueba.co' },
        soloVer,
      ),
      await escribir('post', '', { nombre: 'Otra', identificador: 'panel-otra' }, soloVer),
    ]) {
      expect(respuesta.status).toBe(403);
      expect(respuesta.body).toMatchObject({ message: MENSAJE_PERMISO_PLATAFORMA });
    }
    expect(await filaDe(norte)).toEqual(antes);
  });

  it('sin el permiso de ver, sin MFA o sin sesión no se abre ninguna empresa', async function () {
    for (const permisos of [
      [],
      ['plataforma.empresas.suspender', 'plataforma.empresas.crear'],
      ['plataforma.reclamos.ver'],
    ]) {
      const sesion = await operador(permisos);
      await consultar(`/${norte}`, sesion).expect(403);
      await consultar(`?nombre=${encodeURIComponent(MARCA)}`, sesion).expect(403);
    }
    const sinMfa = await operador(['plataforma.empresas.ver'], false);
    expect((await consultar(`/${norte}`, sinMfa).expect(403)).body).toMatchObject({
      codigo: 'MFA_PENDIENTE',
    });
    await request(app.getHttpServer())
      .get(`/api/plataforma/empresas/${norte}`)
      .set('Host', HOST_PLATAFORMA_E2E)
      .expect(401);
  });

  it.each([
    ['desarrollador', TELEFONO_DESARROLLADOR],
    ['dueno', TELEFONO_DUENO],
  ] as const)(
    'una cuenta de empresa de clase %s no entra al panel, en ningún host',
    async function (rol, telefono) {
      await clientePropietario().usuario.create({
        data: {
          nombre: `Panel ${rol}`,
          telefono,
          ...(await asignacionDeRol(rol)),
          contrasenaHash: await hash(CONTRASENA_EMPRESA, 4),
        },
      });
      const inicio = await request(app.getHttpServer())
        .post('/api/seguridad/iniciar-sesion')
        .set('Host', hostDeEmpresa('principal'))
        .send({ telefono, contrasena: CONTRASENA_EMPRESA })
        .expect(200);
      const { tokenAcceso } = inicio.body as RespuestaInicioSesion;
      expect(tokenAcceso).toEqual(expect.any(String));
      for (const ruta of ['', `/${norte}`]) {
        await request(app.getHttpServer())
          .get(`/api/plataforma/empresas${ruta}`)
          .set('Host', HOST_PLATAFORMA_E2E)
          .set('Authorization', `Bearer ${tokenAcceso}`)
          .expect(401);
        await request(app.getHttpServer())
          .get(`/api/plataforma/empresas${ruta}`)
          .set('Host', hostDeEmpresa('principal'))
          .set('Authorization', `Bearer ${tokenAcceso}`)
          .expect(404);
      }
    },
  );
});
