import 'dotenv/config';
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import type pg from 'pg';
import request from 'supertest';
import type {
  EstadoCorreosRecuperacion,
  IngresoMfaPendiente,
  RespuestaAccesoMfa,
} from '@almacenity/tipos';
import type { RolDeSemilla } from './../prisma/roles-predeterminados';
import { AppModule } from './../src/app.module';
import { configurarAplicacion } from './../src/comun/configurar-aplicacion';
import { BuzonLocalCorreo } from './../src/comun/correo/buzon-local-correo';
import {
  CORREO_TRANSACCIONAL,
  ErrorCorreoTransaccional,
} from './../src/comun/correo/correo-transaccional';
import { codigoTotp, pasoDeTiempo } from './../src/plataforma/mfa/totp';
import { hashearContrasenaCuenta } from './../src/seguridad/contrasenas/contrasena-cuenta';
import { CorreosRecuperacionService } from './../src/seguridad/correos-recuperacion/correos-recuperacion.service';
import { MENSAJE_INVITACION_SOLICITADA } from './../src/seguridad/cuentas/mensajes-cuentas';
import { TareasCuentasService } from './../src/seguridad/cuentas/tareas-cuentas';
import { borrarEmpresasDePrueba, registrarLimpiezaDeEmpresa } from './borrar-empresa-de-prueba';
import {
  cookieDeSesionCentral,
  enlaceRecibido,
  enrolarTotp,
  entrarCentral,
  mensajesPara,
  peticionCentral,
  verificarRecuperacionSinApi,
  type SesionCentral,
} from './cuentas-e2e';
import { hostDeEmpresa } from './dominio-e2e';
import { desactivarMfaAutomatico, reactivarMfaAutomatico } from './mfa-automatico-e2e';
import { asignacionDeRol, clientePropietario, poolPropietario } from './propietario';

const CLAVE = 'clave-correos-recuperacion-1';
const RUTA = '/api/seguridad/correos-recuperacion';
const NOMBRE_MIGRACION = '20270205120000_correos_recuperacion_cuenta';
const MIGRACION_UNICIDAD = '20270206120000_unicidad_correos_recuperacion';
const HORA = 60 * 60_000;
const VARIABLES: Record<string, string> = {
  LIMITES_PLATAFORMA_ALMACEN: 'postgresql',
  LIMITES_CUENTAS_VERIFICACION_MFA_POR_IP: '1000',
  LIMITES_CUENTAS_REAUTENTICACION_POR_IP: '1000',
  LIMITES_CUENTAS_INICIO_SESION_POR_IP: '1000',
  LIMITES_CUENTAS_VERIFICACION_CORREO_POR_IP: '1000',
  LIMITES_CUENTAS_REGISTRO_CLIENTE_POR_IP: '1000',
  LIMITES_CUENTAS_REGISTRO_CLIENTE_POR_OPERACION: '1000',
};

interface Empresa {
  id: number;
  codigo: string;
}

interface Cuenta {
  id: number;
  correo: string;
  telefono: string;
  empresa: Empresa;
}

interface Abierta extends Cuenta {
  sesion: SesionCentral;
  secreto: string | null;
  codigos: string[];
}

interface Fila {
  id: number;
  correo: string;
  verificado_en: Date | null;
  disponible_desde: Date | null;
  vigente_hasta: Date | null;
  reemplazado_por_id: number | null;
  anulado_en: Date | null;
}

function sufijo(): string {
  return randomBytes(4).toString('hex');
}

function nuevoCorreo(nombre = 'respaldo'): string {
  return `${nombre}.${sufijo()}@recuperacion.prueba`;
}

jest.setTimeout(30_000);

describe('Correos de recuperación, D245 (e2e)', function () {
  const previas: Record<string, string | undefined> = {};
  const creadas: number[] = [];
  const registros: string[] = [];
  const buzon = new BuzonLocalCorreo('test');
  let app: NestExpressApplication;
  let hash: string;
  let empresa: Empresa;
  let telefonos = 0;

  async function crearEmpresa(): Promise<Empresa> {
    const codigo = `respaldo-${sufijo()}`;
    const { rows } = await poolPropietario().query<{ id: number }>(
      `INSERT INTO empresas (nombre, identificador, subdominio, actualizado_en)
       VALUES ('Empresa de respaldo', $1, $1, now()) RETURNING id`,
      [codigo],
    );
    creadas.push(rows[0].id);
    return { id: rows[0].id, codigo };
  }

  async function crearCuenta(
    rol: RolDeSemilla = 'dueno',
    de: Empresa = empresa,
    correo = `acceso.${sufijo()}@prueba.co`,
  ): Promise<Cuenta> {
    telefonos += 1;
    const telefono = `3990189${String(telefonos).padStart(3, '0')}`;
    const { id } = await clientePropietario().usuario.create({
      data: {
        nombre: 'Cuenta ficticia de respaldo',
        telefono,
        correo,
        ...(await asignacionDeRol(rol, de.id)),
        contrasenaHash: hash,
      },
    });
    await poolPropietario().query(
      'UPDATE usuarios SET correo_verificado_en = now() WHERE id = $1',
      [id],
    );
    return { id, correo, telefono, empresa: de };
  }

  async function abrir(cuenta: Cuenta): Promise<Abierta> {
    const entrada = await entrarCentral(app, cuenta.empresa.codigo, cuenta.correo, CLAVE).expect(
      200,
    );
    const { mfa } = entrada.body as { mfa?: IngresoMfaPendiente };
    const enrolada = mfa ? await enrolarTotp(app, mfa.token) : null;
    return {
      ...cuenta,
      secreto: enrolada?.secreto ?? null,
      codigos: enrolada
        ? ((enrolada.respuesta.body as RespuestaAccesoMfa).codigosRecuperacion as string[])
        : [],
      sesion: {
        cookie: cookieDeSesionCentral(enrolada?.respuesta ?? entrada) as string,
        codigoEmpresa: cuenta.empresa.codigo,
      },
    };
  }

  async function factorDe(cuenta: Abierta): Promise<object> {
    if (!cuenta.secreto) {
      return {};
    }
    await poolPropietario().query(`
      DO $$ BEGIN
        ALTER TABLE mfa_totp_cuenta DISABLE TRIGGER USER;
        UPDATE mfa_totp_cuenta SET ultimo_paso = 0 WHERE usuario_id = ${cuenta.id};
        ALTER TABLE mfa_totp_cuenta ENABLE TRIGGER USER;
      END $$`);
    return {
      reautenticacion: {
        tipo: 'totp',
        codigo: codigoTotp(cuenta.secreto, pasoDeTiempo(Date.now())),
      },
    };
  }

  async function limpiarLimites(): Promise<void> {
    await poolPropietario().query('DELETE FROM limites_plataforma');
  }

  async function pedir(
    cuenta: Abierta,
    correo: string,
    reemplazaId?: number,
  ): Promise<request.Response> {
    await limpiarLimites();
    return peticionCentral(app, 'post', RUTA, cuenta.sesion).send({
      correo,
      contrasena: CLAVE,
      ...(reemplazaId !== undefined && { reemplazaId }),
      ...(await factorDe(cuenta)),
    });
  }

  function codigoRecibido(correo: string): string {
    const codigos = mensajesPara(buzon, correo).flatMap(function ({ texto }) {
      return /\b\d{6}\b/.exec(texto) ?? [];
    });
    const ultimo = codigos[codigos.length - 1];
    if (!ultimo) {
      throw new Error('No llegó ningún código');
    }
    return ultimo;
  }

  function confirmar(cuenta: Abierta, codigo: string) {
    return peticionCentral(app, 'post', `${RUTA}/confirmar`, cuenta.sesion).send({ codigo });
  }

  async function registrar(cuenta: Abierta, correo: string, reemplazaId?: number): Promise<Fila> {
    expect((await pedir(cuenta, correo, reemplazaId)).status).toBe(202);
    await confirmar(cuenta, codigoRecibido(correo)).expect(200);
    await app.get(TareasCuentasService).esperar();
    return filaDe(cuenta, correo);
  }

  async function filas(cuenta: Cuenta): Promise<Fila[]> {
    const { rows } = await poolPropietario().query<Fila>(
      `SELECT id, correo, verificado_en, disponible_desde, vigente_hasta, reemplazado_por_id, anulado_en
       FROM correos_recuperacion_cuenta WHERE usuario_id = $1 ORDER BY id`,
      [cuenta.id],
    );
    return rows;
  }

  async function filaDe(cuenta: Cuenta, correo: string): Promise<Fila> {
    const propias = (await filas(cuenta)).filter(function (fila) {
      return fila.correo === correo;
    });
    return propias[propias.length - 1];
  }

  async function adelantar(cuenta: Cuenta, horas: number): Promise<void> {
    await poolPropietario().query(`
      DO $$ BEGIN
        ALTER TABLE correos_recuperacion_cuenta DISABLE TRIGGER USER;
        UPDATE correos_recuperacion_cuenta SET
          verificado_en = verificado_en - interval '${horas} hours',
          disponible_desde = disponible_desde - interval '${horas} hours',
          vigente_hasta = vigente_hasta - interval '${horas} hours'
        WHERE usuario_id = ${cuenta.id};
        ALTER TABLE correos_recuperacion_cuenta ENABLE TRIGGER USER;
        IF to_regclass('public.direcciones_correo_empresa') IS NOT NULL THEN
          UPDATE direcciones_correo_empresa SET libre_desde = libre_desde - interval '${horas} hours'
          WHERE usuario_id = ${cuenta.id};
        END IF;
      END $$`);
  }

  async function estadoDe(cuenta: Abierta): Promise<EstadoCorreosRecuperacion> {
    const respuesta = await peticionCentral(app, 'get', RUTA, cuenta.sesion).expect(200);
    expect(respuesta.headers['cache-control']).toContain('no-store');
    return respuesta.body as EstadoCorreosRecuperacion;
  }

  function paraRecuperar(cuenta: Cuenta, correoId: number, solicitadaEn = new Date()) {
    return app
      .get(CorreosRecuperacionService)
      .correoParaRecuperar(
        { empresaId: cuenta.empresa.id, usuarioId: cuenta.id },
        correoId,
        solicitadaEn,
      );
  }

  function avisosDe(correo: string, asunto: RegExp) {
    return mensajesPara(buzon, correo).filter(function (mensaje) {
      return asunto.test(mensaje.asunto);
    });
  }

  async function terminarPausa(): Promise<void> {
    await poolPropietario().query(`
      DO $$ BEGIN
        ALTER TABLE plazos_proveedor_correo DISABLE TRIGGER USER;
        UPDATE plazos_proveedor_correo SET no_enviar_antes_de = now() - interval '1 second'
        WHERE no_enviar_antes_de > now();
        ALTER TABLE plazos_proveedor_correo ENABLE TRIGGER USER;
      END $$`);
  }

  beforeAll(async function () {
    desactivarMfaAutomatico();
    for (const [variable, valor] of Object.entries(VARIABLES)) {
      previas[variable] = process.env[variable];
      process.env[variable] = valor;
    }
    hash = await hashearContrasenaCuenta(CLAVE);
    const modulo = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(CORREO_TRANSACCIONAL)
      .useValue(buzon)
      .compile();
    app = modulo.createNestApplication<NestExpressApplication>();
    function registrarLinea(...datos: unknown[]): void {
      registros.push(
        datos
          .map(function (dato) {
            return dato instanceof Error ? `${dato.message} ${dato.stack}` : JSON.stringify(dato);
          })
          .join(' '),
      );
    }
    app.useLogger({
      log: registrarLinea,
      error: registrarLinea,
      warn: registrarLinea,
      debug: registrarLinea,
    });
    configurarAplicacion(app);
    await app.init();
    empresa = await crearEmpresa();
    registrarLimpiezaDeEmpresa(
      'DELETE FROM codigos_verificacion_cuenta WHERE empresa_id = ANY($1::int[])',
    );
    registrarLimpiezaDeEmpresa('DELETE FROM clientes WHERE empresa_id = ANY($1::int[])');
  });

  afterEach(function () {
    jest.restoreAllMocks();
  });

  afterAll(async function () {
    reactivarMfaAutomatico();
    await terminarPausa();
    await limpiarLimites();
    await borrarEmpresasDePrueba(creadas);
    await app.close();
    for (const [variable, valor] of Object.entries(previas)) {
      if (valor === undefined) {
        delete process.env[variable];
      } else {
        process.env[variable] = valor;
      }
    }
  });

  describe('alta y verificación', function () {
    it('pide un código a la dirección nueva y solo al confirmarlo queda verificada, con 24 horas de espera', async function () {
      const cuenta = await abrir(await crearCuenta());
      const correo = nuevoCorreo();

      const pedido = await pedir(cuenta, correo.toUpperCase());
      expect(pedido.status).toBe(202);
      expect(JSON.stringify(pedido.body)).not.toContain(correo);
      expect(await filaDe(cuenta, correo)).toMatchObject({
        verificado_en: null,
        disponible_desde: null,
      });
      const antes = await estadoDe(cuenta);
      expect(antes.correos).toEqual([]);
      expect(antes.pendiente).toMatchObject({
        correo: 'r***@recuperacion.prueba',
        reemplazaId: null,
      });

      await confirmar(cuenta, codigoRecibido(correo)).expect(200);
      const fila = await filaDe(cuenta, correo);
      expect(fila.disponible_desde!.getTime() - fila.verificado_en!.getTime()).toBe(24 * HORA);
      expect(Math.abs(Date.now() - fila.verificado_en!.getTime())).toBeLessThan(60_000);

      const despues = await estadoDe(cuenta);
      expect(despues.pendiente).toBeNull();
      expect(despues.correos).toEqual([
        {
          id: fila.id,
          correo: 'r***@recuperacion.prueba',
          situacion: 'en_espera',
          verificadoEn: fila.verificado_en!.toISOString(),
          disponibleDesde: fila.disponible_desde!.toISOString(),
          vigenteHasta: null,
        },
      ]);
      expect(JSON.stringify(despues)).not.toContain(correo);
      await confirmar(cuenta, codigoRecibido(correo)).expect(400);
    });

    it('una cuenta administrativa admite dos direcciones, y la tercera exige cambiar una', async function () {
      const cuenta = await abrir(await crearCuenta('administrador_tienda'));
      const primera = nuevoCorreo('uno');
      await registrar(cuenta, primera);
      await registrar(cuenta, nuevoCorreo('dos'));
      expect((await estadoDe(cuenta)).correos).toHaveLength(2);

      expect((await pedir(cuenta, nuevoCorreo('tres'))).status).toBe(409);
      expect((await pedir(cuenta, primera)).status).toBe(409);
      expect(await filas(cuenta)).toHaveLength(2);
    });

    it('rechaza el correo de acceso, un reemplazo inexistente o ajeno y los datos mal escritos', async function () {
      const cuenta = await abrir(await crearCuenta());
      const otra = await abrir(await crearCuenta());
      const ajena = await registrar(otra, nuevoCorreo());

      expect((await pedir(cuenta, cuenta.correo.toUpperCase())).status).toBe(409);
      expect((await pedir(cuenta, nuevoCorreo(), ajena.id)).status).toBe(409);
      expect((await pedir(cuenta, 'sin-arroba')).status).toBe(400);
      expect((await pedir(cuenta, nuevoCorreo(), 0)).status).toBe(400);
      await confirmar(cuenta, '12345').expect(400);
      expect(await filas(cuenta)).toEqual([]);
      expect((await filaDe(otra, ajena.correo)).reemplazado_por_id).toBeNull();
    });

    it('pedir otra dirección invalida el código anterior, y cinco códigos equivocados gastan el vigente', async function () {
      const cuenta = await abrir(await crearCuenta());
      const primera = nuevoCorreo('uno');
      const segunda = nuevoCorreo('dos');
      await pedir(cuenta, primera);
      const anterior = codigoRecibido(primera);
      await pedir(cuenta, segunda);
      const vigente = codigoRecibido(segunda);
      expect((await filaDe(cuenta, primera)).anulado_en).not.toBeNull();

      const equivocado = vigente === '000000' ? '000001' : '000000';
      if (anterior !== vigente) {
        await confirmar(cuenta, anterior).expect(400);
      }
      for (let intento = 0; intento < 5; intento += 1) {
        await limpiarLimites();
        await confirmar(cuenta, equivocado).expect(400);
      }
      await limpiarLimites();
      await confirmar(cuenta, vigente).expect(400);
      expect((await filaDe(cuenta, segunda)).verificado_en).toBeNull();
      expect((await estadoDe(cuenta)).pendiente).toBeNull();
    });

    it('durante una pausa del correo no registra ni confirma nada', async function () {
      const cuenta = await abrir(await crearCuenta());
      const correo = nuevoCorreo();
      await pedir(cuenta, correo);
      const codigo = codigoRecibido(correo);
      jest
        .spyOn(buzon, 'enviar')
        .mockRejectedValueOnce(new ErrorCorreoTransaccional('proveedor ocupado', 600));
      await pedir(cuenta, correo);
      try {
        const pedido = await pedir(cuenta, nuevoCorreo());
        expect(pedido.status).toBe(503);
        expect(Number(pedido.headers['retry-after'])).toBeGreaterThan(0);
        await confirmar(cuenta, codigo).expect(503);
      } finally {
        await terminarPausa();
      }
      expect(
        (await filas(cuenta)).every(function (fila) {
          return fila.verificado_en === null;
        }),
      ).toBe(true);
    });
  });

  describe('sesión, reautenticación y MFA', function () {
    it('rechaza una sesión heredada por teléfono en las tres rutas, también con MFA', async function () {
      const correo = nuevoCorreo();
      const cuerpo = { correo, contrasena: CLAVE };
      const comun = await crearCuenta('empacador');
      const servidor = app.getHttpServer();
      const host = hostDeEmpresa(empresa.codigo);
      const inicio = await request(servidor)
        .post('/api/seguridad/iniciar-sesion')
        .set('Host', host)
        .send({ telefono: comun.telefono, contrasena: CLAVE })
        .expect(200);
      const administradora = await abrir(await crearCuenta());
      const pendiente = await request(servidor)
        .post('/api/seguridad/iniciar-sesion')
        .set('Host', host)
        .send({ telefono: administradora.telefono, contrasena: CLAVE })
        .expect(200);
      const { reautenticacion } = (await factorDe(administradora)) as {
        reautenticacion: { codigo: string };
      };
      const conMfa = await request(servidor)
        .post('/api/seguridad/mfa/ingreso/totp/verificar')
        .set('Host', host)
        .set('X-Almacenity-Mfa', (pendiente.body as { mfa: IngresoMfaPendiente }).mfa.token)
        .send({ codigo: reautenticacion.codigo })
        .expect(200);

      for (const acceso of [inicio.body, (conMfa.body as { acceso: unknown }).acceso] as {
        tokenAcceso: string;
      }[]) {
        const token = `Bearer ${acceso.tokenAcceso}`;
        expect(token.length).toBeGreaterThan(50);
        await request(servidor).get(RUTA).set('Host', host).set('Authorization', token).expect(403);
        await request(servidor)
          .post(RUTA)
          .set('Host', host)
          .set('Authorization', token)
          .send(cuerpo)
          .expect(403);
        await request(servidor)
          .post(`${RUTA}/confirmar`)
          .set('Host', host)
          .set('Authorization', token)
          .send({ codigo: '123456' })
          .expect(403);
      }
      await peticionCentral(app, 'get', RUTA).expect(401);
      expect(await filas(comun)).toEqual([]);
      expect(await filas(administradora)).toEqual([]);
    });

    it('exige la contraseña y, en una cuenta administrativa, un factor vigente que no sea un código guardado', async function () {
      const cuenta = await abrir(await crearCuenta());
      const correo = nuevoCorreo();
      function enviar(cuerpo: object) {
        return peticionCentral(app, 'post', RUTA, cuenta.sesion).send({ correo, ...cuerpo });
      }
      await enviar({ contrasena: 'otra-contrasena', ...(await factorDe(cuenta)) }).expect(400);
      await enviar({ contrasena: CLAVE }).expect(400);
      await enviar({
        contrasena: CLAVE,
        reautenticacion: { tipo: 'totp', codigo: '000000' },
      }).expect(400);
      await enviar({
        contrasena: CLAVE,
        reautenticacion: { tipo: 'recuperacion', codigo: cuenta.codigos[0] },
      }).expect(400);

      expect(await filas(cuenta)).toEqual([]);
      const { rows } = await poolPropietario().query<{ usados: number }>(
        `SELECT count(usado_en)::int AS usados FROM mfa_codigos_recuperacion_cuenta WHERE usuario_id = $1`,
        [cuenta.id],
      );
      expect(rows[0].usados).toBe(0);
      expect((await pedir(cuenta, correo)).status).toBe(202);
    });

    it('un empleado sin MFA registra con su sesión central y su contraseña', async function () {
      const cuenta = await abrir(await crearCuenta('empacador'));
      expect(cuenta.secreto).toBeNull();
      const correo = nuevoCorreo();
      await peticionCentral(app, 'post', RUTA, cuenta.sesion)
        .send({ correo, contrasena: 'otra-contrasena' })
        .expect(400);
      const fila = await registrar(cuenta, correo);
      expect(fila.verificado_en).not.toBeNull();
      expect((await estadoDe(cuenta)).factores).toBeNull();
    });

    it('los clientes y la clase desarrollador quedan fuera, también en la base', async function () {
      for (const rol of ['cliente', 'desarrollador'] as RolDeSemilla[]) {
        const cuenta = await abrir(await crearCuenta(rol));
        await peticionCentral(app, 'get', RUTA, cuenta.sesion).expect(403);
        expect((await pedir(cuenta, nuevoCorreo())).status).toBe(403);
        await confirmar(cuenta, '123456').expect(403);
        await expect(
          poolPropietario().query(
            `INSERT INTO correos_recuperacion_cuenta (empresa_id, usuario_id, correo) VALUES ($1, $2, $3)`,
            [empresa.id, cuenta.id, nuevoCorreo()],
          ),
        ).rejects.toMatchObject({ code: '23514' });
      }
    });
  });

  describe('espera de 24 horas y conservación de la anterior', function () {
    it('una dirección nueva no sirve para recuperar durante la espera, ni para una solicitud anterior a cumplirla', async function () {
      const cuenta = await abrir(await crearCuenta());
      const fila = await registrar(cuenta, nuevoCorreo());

      await expect(paraRecuperar(cuenta, fila.id)).resolves.toBeNull();
      await adelantar(cuenta, 23);
      await expect(paraRecuperar(cuenta, fila.id)).resolves.toBeNull();
      await adelantar(cuenta, 1.5);
      await expect(paraRecuperar(cuenta, fila.id, new Date(Date.now() - HORA))).resolves.toBeNull();
      await expect(paraRecuperar(cuenta, fila.id)).resolves.toEqual({
        correo: fila.correo,
        exigeCodigoGuardado: true,
      });
      expect((await estadoDe(cuenta)).correos[0].situacion).toBe('disponible');
    });

    it('el código guardado se exige a las cuentas administrativas y no al resto del personal', async function () {
      const tienda = await abrir(await crearCuenta('administrador_tienda'));
      const comun = await abrir(await crearCuenta('encargada'));
      const deTienda = await registrar(tienda, nuevoCorreo());
      const deComun = await registrar(comun, nuevoCorreo());
      await adelantar(tienda, 25);
      await adelantar(comun, 25);
      await expect(paraRecuperar(tienda, deTienda.id)).resolves.toMatchObject({
        exigeCodigoGuardado: true,
      });
      await expect(paraRecuperar(comun, deComun.id)).resolves.toMatchObject({
        exigeCodigoGuardado: false,
      });
    });

    it('una dirección sin verificar, de otra cuenta o de una cuenta inactiva no sirve', async function () {
      const cuenta = await abrir(await crearCuenta());
      const otra = await abrir(await crearCuenta());
      const pendiente = nuevoCorreo();
      await pedir(cuenta, pendiente);
      await expect(paraRecuperar(cuenta, (await filaDe(cuenta, pendiente)).id)).resolves.toBeNull();
      const ajena = await registrar(otra, nuevoCorreo());
      await adelantar(otra, 25);
      await expect(paraRecuperar(cuenta, ajena.id)).resolves.toBeNull();
      await poolPropietario().query('UPDATE usuarios SET activo = false WHERE id = $1', [otra.id]);
      await expect(paraRecuperar(otra, ajena.id)).resolves.toBeNull();
    });

    it('al cambiarla, la anterior sigue disponible hasta que la nueva pueda usarse', async function () {
      const cuenta = await abrir(await crearCuenta());
      const anterior = await registrar(cuenta, nuevoCorreo('anterior'));
      await adelantar(cuenta, 48);
      const nueva = await registrar(cuenta, nuevoCorreo('nueva'), anterior.id);

      const saliente = await filaDe(cuenta, anterior.correo);
      expect(saliente.reemplazado_por_id).toBe(nueva.id);
      expect(saliente.vigente_hasta).toEqual(nueva.disponible_desde);
      await expect(paraRecuperar(cuenta, anterior.id)).resolves.not.toBeNull();
      await expect(paraRecuperar(cuenta, nueva.id)).resolves.toBeNull();
      expect(
        (await estadoDe(cuenta)).correos.map(function (correo) {
          return correo.situacion;
        }),
      ).toEqual(['saliente', 'en_espera']);

      await adelantar(cuenta, 25);
      await expect(paraRecuperar(cuenta, anterior.id)).resolves.toBeNull();
      await expect(paraRecuperar(cuenta, nueva.id)).resolves.not.toBeNull();
      expect((await estadoDe(cuenta)).correos).toHaveLength(1);
    });

    it('cambiar una dirección que aún espera la retira sin que llegue a servir y mantiene la última disponible', async function () {
      const cuenta = await abrir(await crearCuenta());
      const buena = await registrar(cuenta, nuevoCorreo('buena'));
      await adelantar(cuenta, 48);
      const intrusa = await registrar(cuenta, nuevoCorreo('intrusa'), buena.id);
      await adelantar(cuenta, 10);
      const propia = await registrar(cuenta, nuevoCorreo('propia'), intrusa.id);

      const retirada = await filaDe(cuenta, intrusa.correo);
      expect(retirada.vigente_hasta!.getTime()).toBeLessThan(retirada.disponible_desde!.getTime());
      expect((await filaDe(cuenta, buena.correo)).vigente_hasta).toEqual(propia.disponible_desde);
      await adelantar(cuenta, 20);
      await expect(paraRecuperar(cuenta, buena.id)).resolves.not.toBeNull();
      await expect(paraRecuperar(cuenta, intrusa.id)).resolves.toBeNull();
      await expect(paraRecuperar(cuenta, propia.id)).resolves.toBeNull();
    });

    it('la base impide verificar sin código, acortar la espera, reactivar una dirección o borrar el historial', async function () {
      const cuenta = await abrir(await crearCuenta());
      const anterior = await registrar(cuenta, nuevoCorreo('anterior'));
      await adelantar(cuenta, 48);
      const nueva = await registrar(cuenta, nuevoCorreo('nueva'), anterior.id);
      const pendiente = nuevoCorreo('pendiente');
      await pedir(cuenta, pendiente);
      const { id } = await filaDe(cuenta, pendiente);
      const sentencias = [
        `UPDATE correos_recuperacion_cuenta SET verificado_en = now() WHERE id = ${id}`,
        `UPDATE correos_recuperacion_cuenta SET verificado_en = verificado_en - interval '1 day',
           disponible_desde = disponible_desde - interval '1 day' WHERE id = ${nueva.id}`,
        `UPDATE correos_recuperacion_cuenta SET reemplazado_por_id = NULL, vigente_hasta = NULL
         WHERE id = ${anterior.id}`,
        `UPDATE correos_recuperacion_cuenta SET correo = 'otro@recuperacion.prueba' WHERE id = ${nueva.id}`,
        `DELETE FROM correos_recuperacion_cuenta WHERE id = ${anterior.id}`,
        `DELETE FROM correos_recuperacion_historial WHERE correo_id = ${anterior.id}`,
        `UPDATE correos_recuperacion_historial SET accion = 'anulado' WHERE correo_id = ${anterior.id}`,
      ];
      const original = await filas(cuenta);
      for (const sentencia of sentencias) {
        await expect(poolPropietario().query(sentencia)).rejects.toMatchObject({ code: '23514' });
      }
      expect(await filas(cuenta)).toEqual(original);
    });
  });

  describe('avisos', function () {
    it('agregar y cambiar avisa al correo de acceso, a las verificadas anteriores y a la nueva, sin códigos', async function () {
      const cuenta = await abrir(await crearCuenta());
      const primera = await registrar(cuenta, nuevoCorreo('uno'));
      for (const direccion of [cuenta.correo, primera.correo]) {
        expect(avisosDe(direccion, /Se agregó/)).toHaveLength(1);
      }
      await adelantar(cuenta, 48);
      const segunda = await registrar(cuenta, nuevoCorreo('dos'));
      const tercera = await registrar(cuenta, nuevoCorreo('tres'), primera.id);

      expect(avisosDe(primera.correo, /Se agregó/)).toHaveLength(2);
      for (const direccion of [cuenta.correo, primera.correo, segunda.correo, tercera.correo]) {
        const [aviso, ...otros] = avisosDe(direccion, /Cambió un correo/);
        expect(otros).toEqual([]);
        expect(aviso.texto).toMatch(/Si no fuiste tú/);
        expect(aviso.texto).not.toMatch(/\b\d{6}\b|#|https?:/);
        for (const correo of [cuenta.correo, primera.correo, segunda.correo, tercera.correo]) {
          expect(aviso.texto).not.toContain(correo);
        }
      }
      const pendiente = nuevoCorreo('sin-confirmar');
      await pedir(cuenta, pendiente, segunda.id);
      await app.get(TareasCuentasService).esperar();
      expect(mensajesPara(buzon, pendiente)).toHaveLength(1);
      expect(avisosDe(cuenta.correo, /correo de recuperación/)).toHaveLength(3);
    });

    it('el uso de un código guardado y el cambio del correo de acceso avisan también a las de recuperación', async function () {
      const cuenta = await abrir(await crearCuenta());
      const respaldo = await registrar(cuenta, nuevoCorreo());
      await limpiarLimites();
      const entrada = await entrarCentral(app, empresa.codigo, cuenta.correo, CLAVE).expect(200);
      await peticionCentral(app, 'post', '/api/seguridad/mfa/ingreso/recuperacion')
        .set('X-Almacenity-Mfa', (entrada.body as { mfa: IngresoMfaPendiente }).mfa.token)
        .send({ codigo: cuenta.codigos[0] })
        .expect(200);
      await app.get(TareasCuentasService).esperar();
      expect(avisosDe(respaldo.correo, /Se usó un código de recuperación/)).toHaveLength(1);

      const correoNuevo = `nuevo.${sufijo()}@prueba.co`;
      await peticionCentral(app, 'post', '/api/seguridad/perfil/correo', cuenta.sesion)
        .send({ correoNuevo, contrasena: CLAVE, ...(await factorDe(cuenta)) })
        .expect(202);
      await app.get(TareasCuentasService).esperar();
      const enlace = enlaceRecibido(buzon, correoNuevo);
      await peticionCentral(app, 'post', '/api/seguridad/correo-acceso/confirmar')
        .send({ codigoEmpresa: enlace.codigoEmpresa, token: enlace.token })
        .expect(200);
      await app.get(TareasCuentasService).esperar();
      for (const direccion of [cuenta.correo, respaldo.correo]) {
        expect(avisosDe(direccion, /correo de acceso/i)).toHaveLength(2);
      }
      expect(avisosDe(correoNuevo, /Cambió/)).toEqual([]);
    });

    it('un fallo al enviar un aviso no deshace el cambio', async function () {
      const cuenta = await abrir(await crearCuenta('empacador'));
      const correo = nuevoCorreo();
      await pedir(cuenta, correo);
      const codigo = codigoRecibido(correo);
      jest.spyOn(buzon, 'enviar').mockRejectedValue(new Error('proveedor caído'));
      await confirmar(cuenta, codigo).expect(200);
      await app.get(TareasCuentasService).esperar();
      expect((await filaDe(cuenta, correo)).verificado_en).not.toBeNull();
    });
  });

  it('el correo de acceso no puede pasar a ser una dirección de recuperación vigente de la misma cuenta', async function () {
    const cuenta = await abrir(await crearCuenta());
    const respaldo = await registrar(cuenta, nuevoCorreo());
    await peticionCentral(app, 'post', '/api/seguridad/perfil/correo', cuenta.sesion)
      .send({ correoNuevo: respaldo.correo, contrasena: CLAVE, ...(await factorDe(cuenta)) })
      .expect(202);
    await app.get(TareasCuentasService).esperar();
    expect(avisosDe(respaldo.correo, /Confirma/)).toEqual([]);
    await expect(
      poolPropietario().query('UPDATE usuarios SET correo = $2 WHERE id = $1', [
        cuenta.id,
        respaldo.correo.toUpperCase(),
      ]),
    ).rejects.toMatchObject({ code: '23514' });
  });

  describe('aislamiento entre empresas', function () {
    it('el mismo correo de acceso en dos empresas tiene direcciones independientes y no se cruzan', async function () {
      const ajena = await crearEmpresa();
      const cuenta = await abrir(await crearCuenta());
      const homonima = await abrir(await crearCuenta('dueno', ajena, cuenta.correo));
      const fila = await registrar(cuenta, nuevoCorreo());
      await adelantar(cuenta, 25);

      expect((await estadoDe(homonima)).correos).toEqual([]);
      expect((await pedir(homonima, nuevoCorreo(), fila.id)).status).toBe(409);
      await expect(
        app
          .get(CorreosRecuperacionService)
          .correoParaRecuperar({ empresaId: ajena.id, usuarioId: cuenta.id }, fila.id, new Date()),
      ).resolves.toBeNull();
      await expect(paraRecuperar(homonima, fila.id)).resolves.toBeNull();
      await peticionCentral(app, 'get', RUTA, {
        cookie: cuenta.sesion.cookie,
        codigoEmpresa: ajena.codigo,
      }).expect(401);

      const correo = nuevoCorreo();
      await pedir(cuenta, correo);
      await confirmar(homonima, codigoRecibido(correo)).expect(400);
      expect((await filaDe(cuenta, correo)).verificado_en).toBeNull();
    });
  });

  describe('concurrencia', function () {
    it('el mismo código en solicitudes simultáneas verifica una sola vez, sin reiniciar ni acortar la espera', async function () {
      const cuenta = await abrir(await crearCuenta());
      const correo = nuevoCorreo();
      await pedir(cuenta, correo);
      const codigo = codigoRecibido(correo);
      const respuestas = await Promise.all(
        Array.from({ length: 4 }, function () {
          return confirmar(cuenta, codigo);
        }),
      );
      const correctas = respuestas.filter(function ({ status }) {
        return status === 200;
      });
      expect(correctas).toHaveLength(1);
      const { rows } = await poolPropietario().query<{ accion: string }>(
        `SELECT accion::text FROM correos_recuperacion_historial WHERE usuario_id = $1 ORDER BY id`,
        [cuenta.id],
      );
      expect(
        rows.map(function ({ accion }) {
          return accion;
        }),
      ).toEqual(['solicitado', 'verificado']);
    });

    it('varias solicitudes simultáneas dejan un solo pendiente, y el código de una no verifica la dirección de otra', async function () {
      const cuenta = await abrir(await crearCuenta('empacador'));
      const correos = [nuevoCorreo('a'), nuevoCorreo('b'), nuevoCorreo('c')];
      await limpiarLimites();
      await Promise.all(
        correos.map(function (correo) {
          return peticionCentral(app, 'post', RUTA, cuenta.sesion).send({
            correo,
            contrasena: CLAVE,
          });
        }),
      );
      const vivas = (await filas(cuenta)).filter(function (fila) {
        return fila.anulado_en === null;
      });
      expect(vivas).toHaveLength(1);
      const vigente = codigoRecibido(vivas[0].correo);
      for (const correo of correos) {
        if (correo !== vivas[0].correo && mensajesPara(buzon, correo).length > 0) {
          const codigo = codigoRecibido(correo);
          if (codigo !== vigente) {
            await limpiarLimites();
            await confirmar(cuenta, codigo).expect(400);
          }
        }
      }
      await limpiarLimites();
      await confirmar(cuenta, vigente).expect(200);
      expect((await estadoDe(cuenta)).correos).toHaveLength(1);
    });

    it('confirmar mientras se pide otra dirección nunca verifica una que no demostró control', async function () {
      const cuenta = await abrir(await crearCuenta('empacador'));
      const primera = nuevoCorreo('a');
      const segunda = nuevoCorreo('b');
      await pedir(cuenta, primera);
      const codigo = codigoRecibido(primera);
      const [, confirmada] = await Promise.all([
        peticionCentral(app, 'post', RUTA, cuenta.sesion).send({
          correo: segunda,
          contrasena: CLAVE,
        }),
        confirmar(cuenta, codigo),
      ]);
      expect([200, 400]).toContain(confirmada.status);
      expect((await filaDe(cuenta, primera)).verificado_en !== null).toBe(
        confirmada.status === 200,
      );
      expect((await filaDe(cuenta, segunda)).verificado_en).toBeNull();
    });
  });

  it('el historial registra cada paso y los registros de la api no tienen correos ni códigos', async function () {
    const cuenta = await abrir(await crearCuenta());
    const primera = await registrar(cuenta, nuevoCorreo('uno'));
    await pedir(cuenta, nuevoCorreo('abandonada'));
    const segunda = await registrar(cuenta, nuevoCorreo('dos'), primera.id);
    const { rows } = await poolPropietario().query<{
      correo_id: number;
      accion: string;
      reemplazado_por_id: number | null;
    }>(
      `SELECT correo_id, accion::text, reemplazado_por_id FROM correos_recuperacion_historial
       WHERE usuario_id = $1 ORDER BY id`,
      [cuenta.id],
    );
    expect(
      rows.map(function (fila) {
        return fila.accion;
      }),
    ).toEqual([
      'solicitado',
      'verificado',
      'solicitado',
      'anulado',
      'solicitado',
      'verificado',
      'reemplazado',
    ]);
    expect(rows[6]).toEqual({
      correo_id: primera.id,
      accion: 'reemplazado',
      reemplazado_por_id: segunda.id,
    });
    const todo = registros.join('\n');
    expect(todo).not.toContain('@recuperacion.prueba');
    for (const { texto } of buzon.mensajes()) {
      const codigo = /es (\d{6})\./.exec(texto)?.[1];
      if (codigo) {
        expect(todo).not.toContain(codigo);
      }
    }
  });

  describe('unicidad dentro de la empresa (D246)', function () {
    async function codigoDe(cuenta: Abierta, correo: string): Promise<string> {
      expect((await pedir(cuenta, correo)).status).toBe(202);
      return codigoRecibido(correo);
    }

    async function ocupantes(correo: string, de: Empresa = empresa): Promise<number[]> {
      const { rows } = await poolPropietario().query<{ usuario_id: number }>(
        `SELECT usuario_id FROM direcciones_correo_empresa WHERE empresa_id = $1 AND correo = $2`,
        [de.id, correo],
      );
      return rows.map(function (fila) {
        return fila.usuario_id;
      });
    }

    it('la dirección de recuperación de otra cuenta recibe la misma respuesta que una libre y nunca un código', async function () {
      const duena = await abrir(await crearCuenta());
      const otra = await abrir(await crearCuenta('encargada'));
      const ocupada = (await registrar(duena, nuevoCorreo())).correo;
      const recibidos = mensajesPara(buzon, ocupada).length;
      const libre = nuevoCorreo();

      const conLibre = await pedir(otra, libre);
      const estadoLibre = await estadoDe(otra);
      const conOcupada = await pedir(otra, ocupada.toUpperCase());
      const estadoOcupada = await estadoDe(otra);

      expect(conOcupada.status).toBe(conLibre.status);
      expect(conOcupada.body).toEqual(conLibre.body);
      expect({ ...estadoOcupada.pendiente, venceEn: null }).toEqual({
        ...estadoLibre.pendiente,
        venceEn: null,
      });
      const [aviso, ...sobran] = mensajesPara(buzon, ocupada).slice(recibidos);
      expect(sobran).toEqual([]);
      expect(aviso.texto).not.toMatch(/\b\d{6}\b|#|https?:/);
      for (const dato of [ocupada, duena.correo, otra.correo, empresa.codigo, 'Cuenta ficticia']) {
        expect(aviso.asunto + aviso.texto + JSON.stringify(conOcupada.body)).not.toContain(dato);
      }
      expect(await ocupantes(ocupada)).toEqual([duena.id]);
    });

    it('el correo de acceso de otra cuenta tampoco sirve, aunque esté inactiva o sin verificar', async function () {
      const cuenta = await abrir(await crearCuenta());
      const inactiva = await crearCuenta('empacador');
      await poolPropietario().query(
        'UPDATE usuarios SET activo = false, correo_verificado_en = NULL WHERE id = $1',
        [inactiva.id],
      );
      for (const ajena of [await crearCuenta('cliente'), inactiva]) {
        expect((await pedir(cuenta, ajena.correo)).status).toBe(202);
        expect(
          mensajesPara(buzon, ajena.correo).map(function ({ asunto }) {
            return asunto;
          }),
        ).toEqual(['No se pudo usar tu correo en Almacenity']);
        expect(await ocupantes(ajena.correo)).toEqual([ajena.id]);
      }
      expect((await estadoDe(cuenta)).correos).toEqual([]);
    });

    it('la misma dirección se admite en otra empresa, como recuperación y como acceso', async function () {
      const vecina = await crearEmpresa();
      const deAqui = await abrir(await crearCuenta());
      const deAlla = await abrir(await crearCuenta('dueno', vecina));
      const correo = nuevoCorreo();
      await registrar(deAqui, correo);
      expect((await registrar(deAlla, correo)).verificado_en).not.toBeNull();
      await registrar(deAlla, deAqui.correo);
      expect(await ocupantes(correo)).toEqual([deAqui.id]);
      expect(await ocupantes(correo, vecina)).toEqual([deAlla.id]);
      expect(await ocupantes(deAqui.correo, vecina)).toEqual([deAlla.id]);
    });

    it('si dos cuentas confirman a la vez la misma dirección, solo una la registra y la otra recibe un 409 genérico', async function () {
      for (let ronda = 0; ronda < 5; ronda += 1) {
        const cuentas = [
          await abrir(await crearCuenta('empacador')),
          await abrir(await crearCuenta('encargada')),
        ];
        const correo = nuevoCorreo();
        const codigos = [await codigoDe(cuentas[0], correo), await codigoDe(cuentas[1], correo)];
        await limpiarLimites();
        const respuestas = await Promise.all(
          cuentas.map(function (cuenta, indice) {
            return confirmar(cuenta, codigos[indice]);
          }),
        );
        const ganadora = respuestas.findIndex(function ({ status }) {
          return status === 200;
        });
        const perdedora = 1 - ganadora;
        expect(respuestas[perdedora].status).toBe(409);
        expect((respuestas[perdedora].body as { message: string }).message).toBe(
          'No se pudo registrar esa dirección. Usa otra.',
        );
        expect(await ocupantes(correo)).toEqual([cuentas[ganadora].id]);
        expect((await filaDe(cuentas[perdedora], correo)).verificado_en).toBeNull();
      }
    });

    it('pedir la misma dirección a la vez desde dos cuentas no la aparta para ninguna', async function () {
      const cuentas = [
        await abrir(await crearCuenta('empacador')),
        await abrir(await crearCuenta('encargada')),
      ];
      const correo = nuevoCorreo();
      await limpiarLimites();
      const respuestas = await Promise.all(
        cuentas.map(function (cuenta) {
          return peticionCentral(app, 'post', RUTA, cuenta.sesion).send({
            correo,
            contrasena: CLAVE,
          });
        }),
      );
      for (const { status } of respuestas) {
        expect(status).toBe(202);
      }
      expect(await ocupantes(correo)).toEqual([]);
    });

    it.each(['READ COMMITTED', 'REPEATABLE READ', 'SERIALIZABLE'])(
      'en la base, sin la api y con %s, una verificación y un correo de acceso simultáneos no se duplican',
      async function (nivel) {
        const cuenta = await crearCuenta();
        const otra = await crearCuenta('encargada');
        const correo = nuevoCorreo();
        const primera = await poolPropietario().connect();
        const segunda = await poolPropietario().connect();
        try {
          await primera.query(`BEGIN ISOLATION LEVEL ${nivel}`);
          await segunda.query(`BEGIN ISOLATION LEVEL ${nivel}`);
          await segunda.query('SELECT count(*) FROM direcciones_correo_empresa');
          await verificarRecuperacionSinApi(primera, cuenta.empresa.id, cuenta.id, correo);
          const rival = segunda
            .query('UPDATE usuarios SET correo = $2 WHERE id = $1', [otra.id, correo.toUpperCase()])
            .then(
              function () {
                return 'aceptada';
              },
              function (error: pg.DatabaseError) {
                return `${error.code} ${error.message} ${error.detail ?? ''}`;
              },
            );
          await primera.query('COMMIT');
          const resultado = await rival;
          expect(resultado).toMatch(nivel === 'READ COMMITTED' ? /^23505 / : /^(23505|40001) /);
          expect(resultado.toLowerCase()).not.toContain(correo);
        } finally {
          await primera.query('ROLLBACK');
          await segunda.query('ROLLBACK');
          primera.release();
          segunda.release();
        }
        expect(await ocupantes(correo)).toEqual([cuenta.id]);
      },
    );

    it('una escritura directa en la base tampoco duplica, y la api no puede tocar la tabla de direcciones', async function () {
      const cuenta = await abrir(await crearCuenta());
      const otra = await crearCuenta('encargada');
      const { correo } = await registrar(cuenta, nuevoCorreo());
      const tx = await poolPropietario().connect();
      try {
        for (const direccion of [correo, cuenta.correo]) {
          await tx.query('BEGIN');
          await expect(
            verificarRecuperacionSinApi(tx, empresa.id, otra.id, direccion),
          ).rejects.toMatchObject({
            code: '23505',
            table: 'direcciones_correo_empresa',
          });
          await tx.query('ROLLBACK');
        }
      } finally {
        tx.release();
      }
      await expect(crearCuenta('cliente', empresa, correo)).rejects.toThrow();
      const { rows } = await poolPropietario().query<{ rol: string }>(
        `SELECT DISTINCT a.grantee::regrole::text AS rol FROM pg_class c, aclexplode(c.relacl) a
         WHERE c.oid = 'direcciones_correo_empresa'::regclass AND a.grantee <> c.relowner`,
      );
      expect(rows).toEqual([]);
    });

    it('ninguna vía que fija un correo de acceso toma una dirección de recuperación', async function () {
      const duena = await abrir(await crearCuenta());
      const otra = await abrir(await crearCuenta());
      const { correo } = await registrar(duena, nuevoCorreo());
      const previos = mensajesPara(buzon, correo).length;
      const { rows } = await poolPropietario().query<{ id: number }>(
        `SELECT id FROM roles WHERE empresa_id = $1 AND rol_origen = 'empleado'`,
        [empresa.id],
      );
      await limpiarLimites();
      const invitacion = await peticionCentral(
        app,
        'post',
        '/api/seguridad/usuarios/invitaciones',
        otra.sesion,
      ).send({ nombre: 'Persona invitada', correo, rolId: rows[0].id });
      expect(invitacion.status).toBe(202);
      expect(invitacion.body).toEqual({ mensaje: MENSAJE_INVITACION_SOLICITADA });

      const cambio = await peticionCentral(app, 'post', '/api/seguridad/perfil/correo', otra.sesion)
        .send({ correoNuevo: correo, contrasena: CLAVE, ...(await factorDe(otra)) })
        .expect(202);
      expect(JSON.stringify(cambio.body)).not.toContain(correo);
      await app.get(TareasCuentasService).esperar();
      expect(mensajesPara(buzon, correo)).toHaveLength(previos);
      expect(await ocupantes(correo)).toEqual([duena.id]);
    });

    it('un registro de cliente con una dirección de recuperación responde como siempre y no crea la cuenta', async function () {
      const duena = await abrir(await crearCuenta());
      const { correo } = await registrar(duena, nuevoCorreo());
      async function registrarse(direccion: string) {
        await limpiarLimites();
        const respuesta = await peticionCentral(app, 'post', '/api/seguridad/registro-cliente')
          .send({ codigoEmpresa: empresa.codigo, correo: direccion })
          .expect(202);
        await app.get(TareasCuentasService).esperar();
        return respuesta.body as object;
      }
      const libre = `cliente.${sufijo()}@prueba.co`;
      expect(await registrarse(correo)).toEqual(await registrarse(libre));
      expect(avisosDe(correo, /No se pudo usar/)).toHaveLength(1);
      expect(avisosDe(libre, /Confirma tu correo/)).toHaveLength(1);
      expect(await ocupantes(correo)).toEqual([duena.id]);
    });

    it('si la dirección se ocupa después de pedir el cambio de correo, el enlace ya no sirve y nada cambia', async function () {
      const duena = await abrir(await crearCuenta());
      const otra = await abrir(await crearCuenta());
      const correo = nuevoCorreo();
      await limpiarLimites();
      await peticionCentral(app, 'post', '/api/seguridad/perfil/correo', otra.sesion)
        .send({ correoNuevo: correo, contrasena: CLAVE, ...(await factorDe(otra)) })
        .expect(202);
      await app.get(TareasCuentasService).esperar();
      const enlace = enlaceRecibido(buzon, correo);
      await registrar(duena, correo);
      await peticionCentral(app, 'post', '/api/seguridad/correo-acceso/confirmar')
        .send({ codigoEmpresa: enlace.codigoEmpresa, token: enlace.token })
        .expect(400);
      expect(await ocupantes(otra.correo)).toEqual([otra.id]);
    });

    it('confirmar a la vez una dirección como acceso y como recuperación deja una sola', async function () {
      for (let ronda = 0; ronda < 3; ronda += 1) {
        const una = await abrir(await crearCuenta());
        const otra = await abrir(await crearCuenta());
        const correo = nuevoCorreo();
        await limpiarLimites();
        await peticionCentral(app, 'post', '/api/seguridad/perfil/correo', otra.sesion)
          .send({ correoNuevo: correo, contrasena: CLAVE, ...(await factorDe(otra)) })
          .expect(202);
        await app.get(TareasCuentasService).esperar();
        const { codigoEmpresa, token } = enlaceRecibido(buzon, correo);
        const codigo = await codigoDe(una, correo);
        const [acceso, recuperacion] = await Promise.all([
          peticionCentral(app, 'post', '/api/seguridad/correo-acceso/confirmar').send({
            codigoEmpresa,
            token,
          }),
          confirmar(una, codigo),
        ]);
        expect([
          [200, 409],
          [400, 200],
        ]).toContainEqual([acceso.status, recuperacion.status]);
        expect(await ocupantes(correo)).toEqual([acceso.status === 200 ? otra.id : una.id]);
      }
    });

    it('una dirección reemplazada sigue ocupada mientras sirve y queda libre al cerrarse', async function () {
      const cuenta = await abrir(await crearCuenta());
      const otra = await abrir(await crearCuenta('encargada'));
      const anterior = await registrar(cuenta, nuevoCorreo('anterior'));
      await adelantar(cuenta, 48);
      await registrar(cuenta, nuevoCorreo('nueva'), anterior.id);
      const avisos = avisosDe(anterior.correo, /No se pudo usar/).length;
      expect((await pedir(otra, anterior.correo)).status).toBe(202);
      expect(avisosDe(anterior.correo, /No se pudo usar/)).toHaveLength(avisos + 1);

      await adelantar(cuenta, 25);
      await registrar(otra, anterior.correo);
      expect(await ocupantes(anterior.correo)).toEqual([otra.id]);
    });

    it('al cambiar el correo de acceso, el anterior queda libre', async function () {
      const cuenta = await crearCuenta();
      const otra = await abrir(await crearCuenta('encargada'));
      await poolPropietario().query('UPDATE usuarios SET correo = $2 WHERE id = $1', [
        cuenta.id,
        nuevoCorreo('acceso'),
      ]);
      await registrar(otra, cuenta.correo);
      expect(await ocupantes(cuenta.correo)).toEqual([otra.id]);
    });
  });

  describe('migración y reversión', function () {
    const PRISMA = join(__dirname, '..', 'prisma');
    function leer(...ruta: string[]): string {
      return readFileSync(join(PRISMA, ...ruta), 'utf8');
    }
    const MIGRACION = leer('migrations', NOMBRE_MIGRACION, 'migration.sql');
    const REVERSION = leer('reversiones', `${NOMBRE_MIGRACION}.sql`);
    const UNICIDAD = leer('migrations', MIGRACION_UNICIDAD, 'migration.sql');
    const REVERSION_UNICIDAD = leer('reversiones', `${MIGRACION_UNICIDAD}.sql`);

    async function enTransaccion(operacion: (tx: pg.PoolClient) => Promise<void>) {
      const tx = await poolPropietario().connect();
      try {
        await tx.query('BEGIN');
        await operacion(tx);
      } finally {
        await tx.query('ROLLBACK');
        tx.release();
      }
    }

    async function direcciones(tx: pg.PoolClient): Promise<unknown[]> {
      const { rows } = await tx.query<object>(
        `SELECT empresa_id, correo, usuario_id, uso::text, libre_desde
         FROM direcciones_correo_empresa
         WHERE libre_desde IS NULL OR libre_desde > now() ORDER BY empresa_id, correo`,
      );
      return rows;
    }

    async function insertarVerificada(tx: pg.PoolClient, cuenta: Cuenta, correo: string) {
      await tx.query('ALTER TABLE correos_recuperacion_cuenta DISABLE TRIGGER USER');
      await tx.query(
        `INSERT INTO correos_recuperacion_cuenta
           (empresa_id, usuario_id, correo, verificado_en, disponible_desde)
         VALUES ($1, $2, $3, now(), now() + interval '24 hours')`,
        [cuenta.empresa.id, cuenta.id, correo],
      );
      await tx.query('ALTER TABLE correos_recuperacion_cuenta ENABLE TRIGGER USER');
    }

    it('la de unicidad reconstruye lo mismo que mantienen los triggers y su reversión no pierde direcciones', async function () {
      const cuenta = await abrir(await crearCuenta());
      const anterior = await registrar(cuenta, nuevoCorreo('anterior'));
      await adelantar(cuenta, 48);
      await registrar(cuenta, nuevoCorreo('nueva'), anterior.id);
      await enTransaccion(async function (tx) {
        const antes = await direcciones(tx);
        expect(antes.length).toBeGreaterThan(3);
        await tx.query(REVERSION_UNICIDAD);
        await tx.query(UNICIDAD);
        expect(await direcciones(tx)).toEqual(antes);
      });
    });

    it.each([
      { tipo: 'recuperacion_repetida: 1, recuperacion_igual_a_acceso: 0', conAcceso: false },
      { tipo: 'recuperacion_repetida: 0, recuperacion_igual_a_acceso: 1', conAcceso: true },
    ])(
      'la de unicidad se detiene sin cambios ante $tipo y no imprime direcciones',
      async function ({ tipo, conAcceso }) {
        const cuenta = await crearCuenta();
        const otra = await crearCuenta('encargada');
        const vecina = await crearCuenta('dueno', await crearEmpresa());
        const correo = conAcceso ? otra.correo : nuevoCorreo();
        await enTransaccion(async function (tx) {
          await tx.query(REVERSION_UNICIDAD);
          await insertarVerificada(tx, cuenta, correo);
          await insertarVerificada(tx, vecina, correo);
          if (!conAcceso) {
            await insertarVerificada(tx, otra, correo);
          }
          await tx.query('SAVEPOINT previo');
          let fallo: pg.DatabaseError | null = null;
          try {
            await tx.query(UNICIDAD);
          } catch (error) {
            fallo = error as pg.DatabaseError;
          }
          expect(fallo?.code).toBe('23505');
          expect(fallo?.message).toContain(tipo);
          expect(`${fallo?.message} ${fallo?.detail} ${fallo?.where}`).not.toContain(correo);
          await tx.query('ROLLBACK TO SAVEPOINT previo');
          const { rows } = await tx.query<{ tabla: string | null; filas: number }>(
            `SELECT to_regclass('public.direcciones_correo_empresa')::text AS tabla,
               (SELECT count(*)::int FROM correos_recuperacion_cuenta WHERE correo = $1) AS filas`,
            [correo],
          );
          expect(rows[0]).toEqual({ tabla: null, filas: conAcceso ? 2 : 3 });
        });
      },
    );

    describe('resolución de conflictos por cada titular (D247)', function () {
      async function contenido(): Promise<unknown> {
        const { rows } = await poolPropietario().query<object>(
          `SELECT
             (SELECT md5(string_agg(to_jsonb(u)::text, '|' ORDER BY u.id)) FROM usuarios u) AS usuarios,
             (SELECT md5(string_agg(to_jsonb(c)::text, '|' ORDER BY c.id))
              FROM correos_recuperacion_cuenta c) AS correos,
             (SELECT md5(string_agg(to_jsonb(h)::text, '|' ORDER BY h.id))
              FROM correos_recuperacion_historial h) AS historial,
             to_regclass('public.direcciones_correo_empresa')::text AS tabla`,
        );
        return rows[0];
      }

      async function migrar(): Promise<string> {
        const tx = await poolPropietario().connect();
        try {
          await tx.query('BEGIN');
          await tx.query(UNICIDAD);
          await tx.query('COMMIT');
          return 'aplicada';
        } catch (error) {
          await tx.query('ROLLBACK');
          const { code, message } = error as pg.DatabaseError;
          return `${code} ${/\((.*)\)/.exec(message)?.[1]}`;
        } finally {
          tx.release();
        }
      }

      async function seDetieneSinCambios(conflictos: string): Promise<void> {
        const antes = await contenido();
        expect(await migrar()).toBe(`23505 ${conflictos}`);
        expect(await contenido()).toEqual(antes);
      }

      it('solo cambia cada dirección su titular, con su sesión, y la migración sigue detenida hasta entonces', async function () {
        const administradora = await abrir(await crearCuenta());
        const conRecuperacion = await abrir(await crearCuenta('encargada'));
        const conAcceso = await abrir(await crearCuenta('empacador'));
        const repetida = nuevoCorreo('repetida');
        const cuentas = [administradora, conRecuperacion, conAcceso];
        const tx = await poolPropietario().connect();
        try {
          await tx.query(REVERSION_UNICIDAD);
          await insertarVerificada(tx, administradora, repetida);
          await insertarVerificada(tx, conRecuperacion, repetida);
          await insertarVerificada(tx, administradora, conAcceso.correo);
          await adelantar(conRecuperacion, 48);
          await seDetieneSinCambios('recuperacion_repetida: 1, recuperacion_igual_a_acceso: 1');

          const ajena = await filaDe(conRecuperacion, repetida);
          const antes = await contenido();
          await limpiarLimites();
          await peticionCentral(
            app,
            'patch',
            `/api/seguridad/usuarios/${conAcceso.id}`,
            administradora.sesion,
          )
            .send({ correo: nuevoCorreo() })
            .expect(400);
          const reemplazoAjeno = await pedir(administradora, nuevoCorreo(), ajena.id);
          expect(reemplazoAjeno.status).toBeGreaterThanOrEqual(400);
          expect(reemplazoAjeno.status).toBeLessThan(500);
          await app.get(TareasCuentasService).esperar();
          expect(await filas(conRecuperacion)).toEqual([ajena]);
          expect(await contenido()).toMatchObject({
            correos: (antes as { correos: string }).correos,
          });

          await registrar(conRecuperacion, nuevoCorreo('propia'), ajena.id);
          await seDetieneSinCambios('recuperacion_repetida: 1, recuperacion_igual_a_acceso: 1');
          await adelantar(conRecuperacion, 25);
          await seDetieneSinCambios('recuperacion_repetida: 0, recuperacion_igual_a_acceso: 1');

          const accesoNuevo = nuevoCorreo('acceso');
          await limpiarLimites();
          await peticionCentral(app, 'post', '/api/seguridad/perfil/correo', conAcceso.sesion)
            .send({ correoNuevo: accesoNuevo, contrasena: CLAVE })
            .expect(202);
          await app.get(TareasCuentasService).esperar();
          await seDetieneSinCambios('recuperacion_repetida: 0, recuperacion_igual_a_acceso: 1');
          const { codigoEmpresa, token } = enlaceRecibido(buzon, accesoNuevo);
          await peticionCentral(app, 'post', '/api/seguridad/correo-acceso/confirmar')
            .send({ codigoEmpresa, token })
            .expect(200);
          await app.get(TareasCuentasService).esperar();

          expect(await migrar()).toBe('aplicada');
          const { rows } = await tx.query<{ correo: string; usuario_id: number }>(
            `SELECT correo, usuario_id FROM direcciones_correo_empresa
             WHERE empresa_id = $1 AND correo = ANY($2) ORDER BY correo`,
            [empresa.id, [repetida, conAcceso.correo, accesoNuevo]],
          );
          expect(
            Object.fromEntries(
              rows.map(function (fila) {
                return [fila.correo, fila.usuario_id];
              }),
            ),
          ).toEqual({
            [repetida]: administradora.id,
            [conAcceso.correo]: administradora.id,
            [accesoNuevo]: conAcceso.id,
          });
        } finally {
          const { rows } = await tx.query<{ tabla: string | null }>(
            `SELECT to_regclass('public.direcciones_correo_empresa')::text AS tabla`,
          );
          if (!rows[0].tabla) {
            await tx.query(`
              ALTER TABLE correos_recuperacion_historial DISABLE TRIGGER USER;
              ALTER TABLE correos_recuperacion_cuenta DISABLE TRIGGER USER;`);
            for (const tabla of ['correos_recuperacion_historial', 'correos_recuperacion_cuenta']) {
              await tx.query(`DELETE FROM ${tabla} WHERE usuario_id = ANY($1)`, [
                cuentas.map(function ({ id }) {
                  return id;
                }),
              ]);
            }
            await tx.query(`
              ALTER TABLE correos_recuperacion_historial ENABLE TRIGGER USER;
              ALTER TABLE correos_recuperacion_cuenta ENABLE TRIGGER USER;`);
            await tx.query(UNICIDAD);
          }
          tx.release();
        }
      });
    });

    it('la de unicidad admite la misma dirección en dos empresas', async function () {
      const cuenta = await crearCuenta();
      const vecina = await crearCuenta('dueno', await crearEmpresa());
      const correo = nuevoCorreo();
      await enTransaccion(async function (tx) {
        await tx.query(REVERSION_UNICIDAD);
        await insertarVerificada(tx, cuenta, correo);
        await insertarVerificada(tx, vecina, correo);
        await tx.query(UNICIDAD);
        const { rows } = await tx.query(
          'SELECT usuario_id FROM direcciones_correo_empresa WHERE correo = $1',
          [correo],
        );
        expect(rows).toHaveLength(2);
      });
    });

    it('se detiene si hay direcciones y, sin ellas, deja la base como antes y permite volver a migrar', async function () {
      await registrar(await abrir(await crearCuenta('empacador')), nuevoCorreo());
      await enTransaccion(async function (tx) {
        await expect(tx.query(REVERSION)).rejects.toMatchObject({ code: '23514' });
      });
      await enTransaccion(async function (tx) {
        await tx.query(`
          ALTER TABLE correos_recuperacion_historial DISABLE TRIGGER USER;
          ALTER TABLE correos_recuperacion_cuenta DISABLE TRIGGER USER;
          DELETE FROM correos_recuperacion_historial;
          DELETE FROM correos_recuperacion_cuenta;`);
        await tx.query(REVERSION_UNICIDAD);
        await tx.query(REVERSION);
        const { rows } = await tx.query<{ tabla: string | null }>(
          `SELECT to_regclass('public.correos_recuperacion_cuenta')::text AS tabla`,
        );
        expect(rows[0].tabla).toBeNull();
        await tx.query(MIGRACION);
        await tx.query(UNICIDAD);
        await tx.query('SELECT 1 FROM correos_recuperacion_cuenta');
      });
    });
  });
});
