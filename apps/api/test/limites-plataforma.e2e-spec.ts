import 'dotenv/config';
import { randomBytes } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { hash } from 'bcryptjs';
import request from 'supertest';
import { hashearContrasena } from './../prisma/aprovisionamiento-operadores';
import { AppModule } from './../src/app.module';
import { configurarAplicacion } from './../src/comun/configurar-aplicacion';
import { ContadorVentana } from './../src/comun/limites/contador-ventana';
import { RegistroFallos, VENTANA_FALLOS_MS } from './../src/comun/limites/registro-fallos';
import type { PrismaClient } from './../src/generated/prisma/client';
import { NOMBRE_COOKIE_SEGURA } from './../src/plataforma/autenticacion/cookie-sesion';
import { ALMACEN_LIMITES_PLATAFORMA } from './../src/plataforma/limites/almacen-limites';
import { AlmacenLimitesMemoria } from './../src/plataforma/limites/almacen-limites-memoria';
import { VENTANA_FALLOS_PLATAFORMA_MS } from './../src/plataforma/limites/reglas-limites';
import { codigoTotp, pasoDeTiempo } from './../src/plataforma/mfa/totp';
import { HOST_PLATAFORMA_E2E, ORIGEN_PLATAFORMA_E2E, hostDeEmpresa } from './dominio-e2e';
import { asignacionDeRol, clientePropietario, poolPropietario } from './propietario';

const FRASE = 'frase de acceso con límites e2e';
const PREFIJO_TELEFONO = '3990091';
const CONTRASENA_EMPRESA = 'ContrasenaEmpresa1';
const HOST_EMPRESA = hostDeEmpresa('principal');
const FALLOS_POR_IP = 8;
const FALLOS_EMPRESA = 3;

function cookieDe(respuesta: request.Response): string {
  const cabecera = respuesta.headers['set-cookie'] as unknown as string[] | undefined;
  const linea = (cabecera ?? []).find(function (texto) {
    return texto.startsWith(`${NOMBRE_COOKIE_SEGURA}=`);
  }) as string;
  return linea.slice(NOMBRE_COOKIE_SEGURA.length + 1).split(';')[0];
}

describe('Límites de intentos de plataforma (e2e)', function () {
  let ahora = Date.now();
  const almacen = new AlmacenLimitesMemoria(function () {
    return ahora;
  });
  let registroEmpresa: ContadorVentana;
  let app: NestExpressApplication;
  let segunda: NestExpressApplication;
  let sinAlmacen: NestExpressApplication;
  let prisma: PrismaClient;
  let hashFrase: string;
  let ipFalsa = 0;

  async function crearApp(almacenLimites: AlmacenLimitesMemoria | null) {
    const modulo = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(ALMACEN_LIMITES_PLATAFORMA)
      .useValue(almacenLimites)
      .overrideProvider(RegistroFallos)
      .useValue(registroEmpresa)
      .compile();
    const aplicacion = modulo.createNestApplication<NestExpressApplication>();
    configurarAplicacion(aplicacion);
    await aplicacion.init();
    return aplicacion;
  }

  async function crearOperador(): Promise<string> {
    const correo = `limites.${randomBytes(6).toString('hex')}@prueba.co`;
    await poolPropietario().query(
      `INSERT INTO operadores_plataforma (nombre, correo, contrasena_hash, correo_verificado_en, actualizado_en)
       VALUES ('Operador límites', $1, $2, now(), now())`,
      [correo, hashFrase],
    );
    return correo;
  }

  function iniciar(
    correo: string,
    contrasena: string,
    aplicacion: NestExpressApplication = app,
    ip = '10.0.0.1',
  ) {
    return request(aplicacion.getHttpServer())
      .post('/api/plataforma/sesion/iniciar')
      .set('Host', HOST_PLATAFORMA_E2E)
      .set('Origin', ORIGEN_PLATAFORMA_E2E)
      .set('X-Forwarded-For', ip)
      .send({ correo, contrasena });
  }

  function enviar(ruta: string, sesion: string, cuerpo: object, ip = '10.0.0.1') {
    return request(app.getHttpServer())
      .post(ruta)
      .set('Host', HOST_PLATAFORMA_E2E)
      .set('Origin', ORIGEN_PLATAFORMA_E2E)
      .set('X-Forwarded-For', ip)
      .set('Cookie', `${NOMBRE_COOKIE_SEGURA}=${sesion}`)
      .send(cuerpo);
  }

  function otraIp(): string {
    ipFalsa += 1;
    return `10.1.${Math.floor(ipFalsa / 250)}.${ipFalsa % 250}`;
  }

  function avanzar(ms: number) {
    ahora += ms;
  }

  beforeAll(async function () {
    process.env.PLATAFORMA_FALLOS_POR_IP = String(FALLOS_POR_IP);
    process.env.CONFIAR_PROXY = '1';
    registroEmpresa = new ContadorVentana(FALLOS_EMPRESA, VENTANA_FALLOS_MS);
    hashFrase = await hashearContrasena(FRASE);
    app = await crearApp(almacen);
    segunda = await crearApp(almacen);
    sinAlmacen = await crearApp(null);
    prisma = clientePropietario();
    await prisma.usuario.deleteMany({ where: { telefono: { startsWith: PREFIJO_TELEFONO } } });
    await prisma.usuario.create({
      data: {
        nombre: 'Dueño límites e2e',
        telefono: `${PREFIJO_TELEFONO}001`,
        ...(await asignacionDeRol('dueno')),
        contrasenaHash: await hash(CONTRASENA_EMPRESA, 4),
      },
    });
  });

  afterAll(async function () {
    delete process.env.PLATAFORMA_FALLOS_POR_IP;
    delete process.env.CONFIAR_PROXY;
    await prisma.usuario.deleteMany({ where: { telefono: { startsWith: PREFIJO_TELEFONO } } });
    await Promise.all([app.close(), segunda.close(), sinAlmacen.close()]);
  });

  it('el sexto intento con el mismo correo se rechaza con Retry-After, aun con la contraseña correcta', async function () {
    const correo = await crearOperador();
    for (let intento = 1; intento <= 5; intento += 1) {
      await iniciar(correo, 'contraseña equivocada larga', app, otraIp()).expect(401);
      avanzar(3_000);
    }
    const bloqueado = await iniciar(correo, FRASE, app, otraIp()).expect(429);
    const segundos = Number(bloqueado.headers['retry-after']);
    expect(segundos).toBeGreaterThan(0);
    expect(segundos).toBeLessThanOrEqual(VENTANA_FALLOS_PLATAFORMA_MS / 1000);
    expect(JSON.stringify(bloqueado.body)).not.toContain(correo);
    await iniciar(correo.toUpperCase(), FRASE, app, otraIp()).expect(429);

    avanzar(VENTANA_FALLOS_PLATAFORMA_MS);
    await iniciar(correo, FRASE, app, otraIp()).expect(200);
  });

  it('las demoras son progresivas antes del límite y no hay bloqueo permanente', async function () {
    const correo = await crearOperador();
    await iniciar(correo, 'contraseña equivocada larga', app, otraIp()).expect(401);
    await iniciar(correo, 'contraseña equivocada larga', app, otraIp()).expect(401);
    await iniciar(correo, 'contraseña equivocada larga', app, otraIp()).expect(401);
    const demora = await iniciar(correo, FRASE, app, otraIp()).expect(429);
    expect(demora.headers['retry-after']).toBe('1');
    avanzar(1_000);
    await iniciar(correo, 'contraseña equivocada larga', app, otraIp()).expect(401);
    const mayor = await iniciar(correo, FRASE, app, otraIp()).expect(429);
    expect(mayor.headers['retry-after']).toBe('2');
    avanzar(2_000);
    await iniciar(correo, FRASE, app, otraIp()).expect(200);
    await iniciar(correo, 'contraseña equivocada larga', app, otraIp()).expect(401);
    await iniciar(correo, FRASE, app, otraIp()).expect(200);
  });

  it('el límite por IP es configurable y cuenta correos distintos', async function () {
    const ip = otraIp();
    for (let intento = 0; intento < FALLOS_POR_IP; intento += 1) {
      await iniciar(`nadie.${intento}@prueba.co`, 'contraseña equivocada larga', app, ip).expect(
        401,
      );
    }
    const correo = await crearOperador();
    const bloqueado = await iniciar(correo, FRASE, app, ip).expect(429);
    expect(Number(bloqueado.headers['retry-after'])).toBeGreaterThan(0);
    await iniciar(correo, FRASE, app, otraIp()).expect(200);
    avanzar(VENTANA_FALLOS_PLATAFORMA_MS);
    await iniciar(correo, FRASE, app, ip).expect(200);
  });

  it('los fallos de plataforma no afectan los límites de empresa desde la misma IP, ni al revés', async function () {
    const ip = otraIp();
    for (let intento = 0; intento < FALLOS_POR_IP; intento += 1) {
      await iniciar(`nadie.${intento}@prueba.co`, 'contraseña equivocada larga', app, ip).expect(
        401,
      );
    }
    await iniciar(await crearOperador(), FRASE, app, ip).expect(429);
    await request(app.getHttpServer())
      .post('/api/seguridad/iniciar-sesion')
      .set('Host', HOST_EMPRESA)
      .set('X-Forwarded-For', ip)
      .send({ telefono: `${PREFIJO_TELEFONO}001`, contrasena: CONTRASENA_EMPRESA })
      .expect(200);

    const otra = otraIp();
    for (let intento = 0; intento < FALLOS_EMPRESA; intento += 1) {
      await request(app.getHttpServer())
        .post('/api/seguridad/iniciar-sesion')
        .set('Host', HOST_EMPRESA)
        .set('X-Forwarded-For', otra)
        .send({ telefono: `${PREFIJO_TELEFONO}00${intento + 2}`, contrasena: 'equivocada' })
        .expect(401);
    }
    await request(app.getHttpServer())
      .post('/api/seguridad/iniciar-sesion')
      .set('Host', HOST_EMPRESA)
      .set('X-Forwarded-For', otra)
      .send({ telefono: `${PREFIJO_TELEFONO}001`, contrasena: CONTRASENA_EMPRESA })
      .expect(429);
    await iniciar(await crearOperador(), FRASE, app, otra).expect(200);
    expect(
      (await almacen.consultar([`plataforma:ip:${otra}`], VENTANA_FALLOS_PLATAFORMA_MS)).registros,
    ).toEqual([null]);
  });

  it('dos instancias que comparten el almacén ven el mismo contador', async function () {
    const correo = await crearOperador();
    for (let intento = 1; intento <= 5; intento += 1) {
      const instancia = intento % 2 === 0 ? segunda : app;
      await iniciar(correo, 'contraseña equivocada larga', instancia, otraIp()).expect(401);
      avanzar(3_000);
    }
    await iniciar(correo, FRASE, segunda, otraIp()).expect(429);
    await iniciar(correo, FRASE, app, otraIp()).expect(429);
  });

  it('limita la verificación del segundo factor y los códigos de recuperación por operador', async function () {
    const correo = await crearOperador();
    const inicial = cookieDe(await iniciar(correo, FRASE, app, otraIp()).expect(200));
    const registro = await enviar('/api/plataforma/mfa/totp', inicial, {}).expect(200);
    const secreto = (registro.body as { secreto: string }).secreto;
    const paso = pasoDeTiempo(Date.now());
    await enviar('/api/plataforma/mfa/totp/confirmar', inicial, {
      codigo: codigoTotp(secreto, paso),
    }).expect(200);

    const sesion = cookieDe(await iniciar(correo, FRASE, app, otraIp()).expect(200));
    for (let intento = 1; intento <= 5; intento += 1) {
      const ruta = intento % 2 === 0 ? 'recuperacion' : 'totp/verificar';
      const codigo = intento % 2 === 0 ? 'AAAA-AAAA-AAAA-AAAA' : '000000';
      await enviar(`/api/plataforma/mfa/${ruta}`, sesion, { codigo }, otraIp()).expect(400);
      avanzar(3_000);
    }
    const otraSesion = cookieDe(await iniciar(correo, FRASE, app, otraIp()).expect(200));
    const bloqueado = await enviar(
      '/api/plataforma/mfa/totp/verificar',
      otraSesion,
      { codigo: codigoTotp(secreto, paso + 1) },
      otraIp(),
    ).expect(429);
    expect(Number(bloqueado.headers['retry-after'])).toBeGreaterThan(0);
    await enviar(
      '/api/plataforma/mfa/passkeys/verificacion',
      otraSesion,
      { respuesta: { id: 'x' } },
      otraIp(),
    ).expect(429);

    avanzar(VENTANA_FALLOS_PLATAFORMA_MS);
    await enviar(
      '/api/plataforma/mfa/totp/verificar',
      otraSesion,
      { codigo: codigoTotp(secreto, paso + 1) },
      otraIp(),
    ).expect(200);
  });

  it('sin almacén compartido (producción) no se habilita el inicio de sesión ni el segundo factor', async function () {
    const correo = await crearOperador();
    const respuesta = await iniciar(correo, FRASE, sinAlmacen, otraIp()).expect(503);
    expect(respuesta.headers['set-cookie']).toBeUndefined();
  });
});
