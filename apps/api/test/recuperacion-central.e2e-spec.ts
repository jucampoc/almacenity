import 'dotenv/config';
import { randomBytes } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import {
  CODIGO_GUARDADO_REQUERIDO,
  CODIGO_REAUTENTICACION_PENDIENTE,
  type DetalleRecuperacion,
  type DominiosDeEmpresa,
  type IngresoMfaPendiente,
  type PaginaRecuperaciones,
  type RespuestaAccesoMfa,
  type ResultadoDominioEmpresa,
  type ResultadoRecuperacionCuenta,
} from '@almacenity/tipos';
import { hashearContrasena } from './../prisma/aprovisionamiento-operadores';
import type { RolDeSemilla } from './../prisma/roles-predeterminados';
import { AppModule } from './../src/app.module';
import { configurarAplicacion } from './../src/comun/configurar-aplicacion';
import { BuzonLocalCorreo } from './../src/comun/correo/buzon-local-correo';
import { CORREO_TRANSACCIONAL } from './../src/comun/correo/correo-transaccional';
import { NOMBRE_COOKIE_SEGURA } from './../src/plataforma/autenticacion/cookie-sesion';
import { ConsultaDnsService } from './../src/plataforma/dominios/consulta-dns.service';
import {
  MENSAJE_DNS_SIN_CONFIGURAR,
  MENSAJE_DOMINIO_ALMACENITY,
  MENSAJE_DOMINIO_SIN_COINCIDENCIA,
  MENSAJE_DOMINIO_YA_VERIFICADO,
} from './../src/plataforma/dominios/dominios-plataforma.service';
import { codigoTotp, pasoDeTiempo } from './../src/plataforma/mfa/totp';
import {
  MENSAJE_RECUPERACION_IMPEDIDA,
  MENSAJE_RECUPERACION_MISMA_PERSONA,
} from './../src/plataforma/recuperaciones/recuperaciones-plataforma.service';
import { hashearContrasenaCuenta } from './../src/seguridad/contrasenas/contrasena-cuenta';
import { TareasCuentasService } from './../src/seguridad/cuentas/tareas-cuentas';
import {
  MENSAJE_RECUPERACION_NO_CONFIRMADA,
  MENSAJE_RECUPERACION_PEDIDA,
} from './../src/seguridad/recuperacion-cuenta/reglas-recuperacion-cuenta';
import { AutenticadorWebauthn, type OpcionesDesafio } from './autenticador-webauthn';
import { borrarEmpresasDePrueba, registrarLimpiezaDeEmpresa } from './borrar-empresa-de-prueba';
import {
  cookieDeSesionCentral,
  enlaceRecibido,
  enrolarTotp,
  entrarCentral,
  mensajesPara,
  peticionCentral,
  type SesionCentral,
} from './cuentas-e2e';
import { HOST_PLATAFORMA_E2E, ORIGEN_PLATAFORMA_E2E } from './dominio-e2e';
import { desactivarMfaAutomatico, reactivarMfaAutomatico } from './mfa-automatico-e2e';
import { asignacionDeRol, clientePropietario, poolPropietario } from './propietario';

const CLAVE = 'clave-recuperacion-central-1';
const CLAVE_NUEVA = 'clave-recuperacion-central-2';
const FRASE = 'frase del soporte de recuperaciones';
const MOTIVO = 'Pruebas revisadas por el soporte';
const RUTA = '/api/seguridad/recuperacion-cuenta';
const RUTA_CORREOS = '/api/seguridad/correos-recuperacion';
const RUTA_SOPORTE = '/api/plataforma/recuperaciones';
const RUTA_DOMINIOS = '/api/plataforma/dominios';
const VER = 'plataforma.recuperaciones.ver';
const REVISAR = 'plataforma.recuperaciones.revisar';
const APROBAR = 'plataforma.recuperaciones.aprobar';
const DOMINIOS = 'plataforma.dominios.gestionar';
const PATRON_CODIGO = /\b\d{6}\b/;

interface Empresa {
  id: number;
  codigo: string;
}

interface Cuenta {
  id: number;
  correo: string;
  empresa: Empresa;
  sesion: SesionCentral;
  secreto: string | null;
  codigos: string[];
}

interface Operador {
  id: number;
  sesion: string;
  autenticador: AutenticadorWebauthn;
}

function sufijo(): string {
  return randomBytes(4).toString('hex');
}

function cookieOperador(respuesta: request.Response): string {
  const cabecera = respuesta.headers['set-cookie'] as unknown as string[];
  const linea = cabecera.find(function (texto) {
    return texto.startsWith(`${NOMBRE_COOKIE_SEGURA}=`);
  }) as string;
  return linea.slice(NOMBRE_COOKIE_SEGURA.length + 1).split(';')[0];
}

describe('Recuperación central y dominios corporativos, D284 a D291 (e2e)', function () {
  const creadas: number[] = [];
  const buzon = new BuzonLocalCorreo('test');
  const publicados = new Map<string, string[]>();
  const dns = {
    configurado: true,
    disponible(): boolean {
      return this.configurado;
    },
    textosEnTodos(nombre: string): Promise<string[]> {
      return Promise.resolve(publicados.get(nombre) ?? []);
    },
  };
  let app: NestExpressApplication;
  let hash: string;
  let hashFrase: string;
  let revisora: Operador;
  let aprobadora: Operador;
  let gestora: Operador;

  async function crearEmpresa(): Promise<Empresa> {
    const codigo = `recupera-${sufijo()}`;
    const { rows } = await poolPropietario().query<{ id: number }>(
      `INSERT INTO empresas (nombre, identificador, subdominio, actualizado_en)
       VALUES ('Empresa de recuperación', $1, $1, now()) RETURNING id`,
      [codigo],
    );
    creadas.push(rows[0].id);
    return { id: rows[0].id, codigo };
  }

  async function abrir(empresa: Empresa, rol: RolDeSemilla): Promise<Cuenta> {
    const correo = `acceso.${sufijo()}@prueba.co`;
    const { id } = await clientePropietario().usuario.create({
      data: {
        nombre: 'Cuenta ficticia',
        correo,
        ...(await asignacionDeRol(rol, empresa.id)),
        contrasenaHash: hash,
      },
    });
    await poolPropietario().query(
      'UPDATE usuarios SET correo_verificado_en = now() WHERE id = $1',
      [id],
    );
    const entrada = await entrarCentral(app, empresa.codigo, correo, CLAVE).expect(200);
    const { mfa } = entrada.body as { mfa?: IngresoMfaPendiente };
    const enrolada = mfa ? await enrolarTotp(app, mfa.token) : null;
    return {
      id,
      correo,
      empresa,
      secreto: enrolada?.secreto ?? null,
      codigos: enrolada
        ? ((enrolada.respuesta.body as RespuestaAccesoMfa).codigosRecuperacion as string[])
        : [],
      sesion: {
        cookie: cookieDeSesionCentral(enrolada?.respuesta ?? entrada) as string,
        codigoEmpresa: empresa.codigo,
      },
    };
  }

  async function factorDe(cuenta: Cuenta): Promise<object> {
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

  function codigoRecibido(correo: string): string | null {
    const codigos = mensajesPara(buzon, correo).flatMap(function ({ texto }) {
      return PATRON_CODIGO.exec(texto) ?? [];
    });
    return codigos[codigos.length - 1] ?? null;
  }

  async function pedirContacto(cuenta: Cuenta, correo: string): Promise<request.Response> {
    return peticionCentral(app, 'post', RUTA_CORREOS, cuenta.sesion).send({
      correo,
      contrasena: CLAVE,
      ...(await factorDe(cuenta)),
    });
  }

  async function registrarContacto(cuenta: Cuenta, conEspera = false): Promise<string> {
    const correo = `respaldo.${sufijo()}@personal.prueba`;
    expect((await pedirContacto(cuenta, correo)).status).toBe(202);
    await peticionCentral(app, 'post', `${RUTA_CORREOS}/confirmar`, cuenta.sesion)
      .send({ codigo: codigoRecibido(correo) })
      .expect(200);
    await app.get(TareasCuentasService).esperar();
    if (!conEspera) {
      await poolPropietario().query(`
        DO $$ BEGIN
          ALTER TABLE correos_recuperacion_cuenta DISABLE TRIGGER USER;
          UPDATE correos_recuperacion_cuenta SET
            verificado_en = verificado_en - interval '25 hours',
            disponible_desde = disponible_desde - interval '25 hours'
          WHERE usuario_id = ${cuenta.id};
          ALTER TABLE correos_recuperacion_cuenta ENABLE TRIGGER USER;
        END $$`);
    }
    buzon.vaciar();
    return correo;
  }

  async function solicitar(empresa: Empresa, correo: string): Promise<string | null> {
    const respuesta = await peticionCentral(app, 'post', RUTA)
      .send({ codigoEmpresa: empresa.codigo, correo })
      .expect(202);
    expect(respuesta.body).toEqual({ mensaje: MENSAJE_RECUPERACION_PEDIDA });
    await app.get(TareasCuentasService).esperar();
    return codigoRecibido(correo);
  }

  function confirmar(
    empresa: Empresa,
    correo: string,
    codigo: string | null,
    codigoGuardado?: string,
  ) {
    return peticionCentral(app, 'post', `${RUTA}/confirmar`).send({
      codigoEmpresa: empresa.codigo,
      correo,
      codigo,
      ...(codigoGuardado && { codigoGuardado }),
    });
  }

  function completar(empresa: Empresa, token: string) {
    return peticionCentral(app, 'post', `${RUTA}/completar`).send({
      codigoEmpresa: empresa.codigo,
      token,
      contrasena: CLAVE_NUEVA,
    });
  }

  function enviar(ruta: string, { sesion }: Operador, cuerpo: object = {}) {
    return request(app.getHttpServer())
      .post(ruta)
      .set('Host', HOST_PLATAFORMA_E2E)
      .set('Origin', ORIGEN_PLATAFORMA_E2E)
      .set('Cookie', `${NOMBRE_COOKIE_SEGURA}=${sesion}`)
      .send(cuerpo);
  }

  function consultar(ruta: string, { sesion }: Operador) {
    return request(app.getHttpServer())
      .get(ruta)
      .set('Host', HOST_PLATAFORMA_E2E)
      .set('Cookie', `${NOMBRE_COOKIE_SEGURA}=${sesion}`);
  }

  async function operador(permisos: string[]): Promise<Operador> {
    const correo = `soporte.${sufijo()}@soporte.prueba`;
    const { rows } = await poolPropietario().query<{ id: number }>(
      `INSERT INTO operadores_plataforma (nombre, correo, contrasena_hash, correo_verificado_en, permisos, actualizado_en)
       VALUES ('Operador de recuperaciones', $1, $2, now(), $3::text[], now()) RETURNING id`,
      [correo, hashFrase, permisos],
    );
    const inicio = await request(app.getHttpServer())
      .post('/api/plataforma/sesion/iniciar')
      .set('Host', HOST_PLATAFORMA_E2E)
      .set('Origin', ORIGEN_PLATAFORMA_E2E)
      .send({ correo, contrasena: FRASE })
      .expect(200);
    const persona: Operador = {
      id: rows[0].id,
      sesion: cookieOperador(inicio),
      autenticador: new AutenticadorWebauthn(
        ORIGEN_PLATAFORMA_E2E,
        new URL(ORIGEN_PLATAFORMA_E2E).hostname,
      ),
    };
    const desafio = await enviar('/api/plataforma/mfa/passkeys/opciones-registro', persona).expect(
      200,
    );
    const registro = await enviar('/api/plataforma/mfa/passkeys/registro', persona, {
      respuesta: persona.autenticador.registro(desafio.body as OpcionesDesafio),
    }).expect(200);
    return { ...persona, sesion: cookieOperador(registro) };
  }

  async function reautenticar(persona: Operador): Promise<void> {
    const opciones = await enviar(
      '/api/plataforma/mfa/passkeys/opciones-reautenticacion',
      persona,
    ).expect(200);
    await enviar('/api/plataforma/mfa/passkeys/reautenticacion', persona, {
      respuesta: persona.autenticador.autenticacion(opciones.body as OpcionesDesafio),
    }).expect(204);
  }

  async function idDeSolicitud({ id }: Cuenta): Promise<number> {
    const { rows } = await poolPropietario().query<{ id: number }>(
      'SELECT id FROM recuperaciones_cuenta WHERE usuario_id = $1 ORDER BY id DESC LIMIT 1',
      [id],
    );
    return rows[0].id;
  }

  async function detalle(id: number): Promise<DetalleRecuperacion> {
    const respuesta = await consultar(`${RUTA_SOPORTE}/${id}`, revisora).expect(200);
    return respuesta.body as DetalleRecuperacion;
  }

  async function decidir(
    id: number,
    paso: 'revision' | 'aprobacion',
    decision: string,
    persona: Operador,
  ) {
    await reautenticar(persona);
    return enviar(`${RUTA_SOPORTE}/${id}/${paso}`, persona, { decision, motivo: MOTIVO });
  }

  async function enlaceAprobado(cuenta: Cuenta, contacto: string): Promise<string> {
    const id = await idDeSolicitud(cuenta);
    expect((await decidir(id, 'revision', 'favorable', revisora)).status).toBe(200);
    const aprobada = await decidir(id, 'aprobacion', 'aprobada', aprobadora);
    expect(aprobada.body).toEqual({ id, estado: 'aprobada', enlaceEnviado: true });
    const enlace = enlaceRecibido(buzon, contacto);
    expect(enlace.ruta).toBe('/completar-recuperacion');
    expect(enlace.codigoEmpresa).toBe(cuenta.empresa.codigo);
    expect(aprobada.text).not.toContain(enlace.token);
    return enlace.token;
  }

  async function verificarDominio(empresa: Empresa, dominio: string): Promise<number> {
    const { id } = (
      await enviar(`${RUTA_DOMINIOS}/empresas/${empresa.id}`, gestora, { dominio }).expect(200)
    ).body as ResultadoDominioEmpresa;
    const { dominios } = (
      await consultar(`${RUTA_DOMINIOS}/empresas/${empresa.id}`, gestora).expect(200)
    ).body as DominiosDeEmpresa;
    const registro = dominios.find(function (fila) {
      return fila.id === id;
    })!.registroDns!;
    publicados.set(registro.nombre, [registro.valor]);
    await enviar(`${RUTA_DOMINIOS}/${id}/verificacion`, gestora).expect(200);
    return id;
  }

  beforeAll(async function () {
    desactivarMfaAutomatico();
    hash = await hashearContrasenaCuenta(CLAVE);
    hashFrase = await hashearContrasena(FRASE);
    const modulo = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(CORREO_TRANSACCIONAL)
      .useValue(buzon)
      .overrideProvider(ConsultaDnsService)
      .useValue(dns)
      .compile();
    app = modulo.createNestApplication<NestExpressApplication>();
    configurarAplicacion(app);
    await app.init();
    registrarLimpiezaDeEmpresa(
      'DELETE FROM codigos_verificacion_cuenta WHERE empresa_id = ANY($1::int[])',
    );
    revisora = await operador([VER, REVISAR, APROBAR]);
    aprobadora = await operador([VER, APROBAR]);
    gestora = await operador([DOMINIOS]);
  });

  afterAll(async function () {
    reactivarMfaAutomatico();
    await borrarEmpresasDePrueba(creadas);
    await app.close();
  });

  describe('recuperación', function () {
    it('un empleado recupera su cuenta con su contacto y dos personas distintas del soporte', async function () {
      const empresa = await crearEmpresa();
      const cuenta = await abrir(empresa, 'encargada');
      const contacto = await registrarContacto(cuenta);

      const codigo = await solicitar(empresa, contacto);
      await confirmar(empresa, contacto, codigo).expect(200);
      await confirmar(empresa, contacto, codigo).expect(400);
      const id = await idDeSolicitud(cuenta);
      const caso = await detalle(id);
      expect(caso).toMatchObject({
        perfil: 'empleado',
        estado: 'pendiente',
        impedimento: null,
        correoEnmascarado: 'r***@personal.prueba',
        codigoGuardadoEn: null,
        revision: null,
        aprobacion: null,
      });
      expect(JSON.stringify(caso)).not.toContain(contacto);
      expect(JSON.stringify(caso)).not.toContain(cuenta.correo);
      const { recuperaciones } = (
        await consultar(`${RUTA_SOPORTE}?estado=pendiente`, revisora).expect(200)
      ).body as PaginaRecuperaciones;
      expect(
        recuperaciones.map(function (fila) {
          return fila.id;
        }),
      ).toContain(id);

      const sinFactor = await operador([VER, REVISAR]);
      await poolPropietario().query(
        `UPDATE sesiones_operador SET reautenticada_en = now() - interval '6 minutes'
         WHERE operador_id = $1 AND reautenticada_en IS NOT NULL`,
        [sinFactor.id],
      );
      const rechazada = await enviar(`${RUTA_SOPORTE}/${id}/revision`, sinFactor, {
        decision: 'favorable',
        motivo: MOTIVO,
      });
      expect(rechazada.status).toBe(403);
      expect(rechazada.body).toMatchObject({ codigo: CODIGO_REAUTENTICACION_PENDIENTE });
      expect((await decidir(id, 'aprobacion', 'aprobada', aprobadora)).status).toBe(409);
      expect((await decidir(id, 'revision', 'favorable', revisora)).body).toMatchObject({
        estado: 'por_aprobar',
      });
      const misma = await decidir(id, 'aprobacion', 'aprobada', revisora);
      expect(misma.status).toBe(403);
      expect(misma.body).toMatchObject({ message: MENSAJE_RECUPERACION_MISMA_PERSONA });
      expect((await decidir(id, 'aprobacion', 'aprobada', aprobadora)).body).toEqual({
        id,
        estado: 'aprobada',
        enlaceEnviado: true,
      });

      await peticionCentral(app, 'get', '/api/seguridad/perfil', cuenta.sesion).expect(200);
      const { token } = enlaceRecibido(buzon, contacto);
      const recuperada = await completar(empresa, token).expect(200);
      expect(recuperada.body).toEqual({
        codigoEmpresa: empresa.codigo,
        correoAcceso: cuenta.correo,
        mfa: null,
      });
      await completar(empresa, token).expect(400);
      await peticionCentral(app, 'get', '/api/seguridad/perfil', cuenta.sesion).expect(401);
      await entrarCentral(app, empresa.codigo, cuenta.correo, CLAVE).expect(401);
      await entrarCentral(app, empresa.codigo, cuenta.correo, CLAVE_NUEVA).expect(200);
      expect(await detalle(id)).toMatchObject({ estado: 'completada' });
    });

    it('responde igual con un correo desconocido, el de acceso o uno en espera, y no envía código', async function () {
      const empresa = await crearEmpresa();
      const cuenta = await abrir(empresa, 'encargada');
      const enEspera = await registrarContacto(cuenta, true);

      for (const correo of [`nadie.${sufijo()}@personal.prueba`, cuenta.correo, enEspera]) {
        expect(await solicitar(empresa, correo)).toBeNull();
        const respuesta = await confirmar(empresa, correo, '000000').expect(400);
        expect(respuesta.body).toMatchObject({ message: MENSAJE_RECUPERACION_NO_CONFIRMADA });
      }
    });

    it('una cuenta administrativa necesita además un código guardado, y al recuperarla configura otro factor', async function () {
      const empresa = await crearEmpresa();
      await abrir(empresa, 'dueno');
      const cuenta = await abrir(empresa, 'administrador_tienda');
      const contacto = await registrarContacto(cuenta);

      const codigo = await solicitar(empresa, contacto);
      const sinGuardado = await confirmar(empresa, contacto, codigo).expect(409);
      expect(sinGuardado.body).toMatchObject({ codigo: CODIGO_GUARDADO_REQUERIDO });
      await confirmar(empresa, contacto, codigo, 'aaaa-bbbb-cccc-dddd').expect(400);
      const confirmada = await confirmar(empresa, contacto, codigo, cuenta.codigos[0]).expect(200);
      expect((confirmada.body as { codigoReemplazo: string }).codigoReemplazo).toEqual(
        expect.any(String),
      );
      expect(await detalle(await idDeSolicitud(cuenta))).toMatchObject({
        perfil: 'administrador_tienda',
        codigoGuardadoEn: expect.any(String) as string,
      });

      const token = await enlaceAprobado(cuenta, contacto);
      const { mfa } = (await completar(empresa, token).expect(200))
        .body as ResultadoRecuperacionCuenta;
      expect(mfa?.requiere).toBe('enrolamiento');
      const { rows } = await poolPropietario().query(
        `SELECT 1 FROM mfa_totp_cuenta WHERE usuario_id = $1
         UNION ALL SELECT 1 FROM mfa_codigos_recuperacion_cuenta WHERE usuario_id = $1`,
        [cuenta.id],
      );
      expect(rows).toEqual([]);
      const enrolada = await enrolarTotp(app, mfa!.token);
      expect(cookieDeSesionCentral(enrolada.respuesta)).not.toBeNull();
    });

    it('si el soporte la rechaza o la contraseña cambia, la cuenta queda como estaba', async function () {
      const empresa = await crearEmpresa();
      const cuenta = await abrir(empresa, 'encargada');
      const contacto = await registrarContacto(cuenta);
      await confirmar(empresa, contacto, await solicitar(empresa, contacto)).expect(200);
      const rechazada = await idDeSolicitud(cuenta);
      expect((await decidir(rechazada, 'revision', 'rechazada', revisora)).body).toMatchObject({
        estado: 'rechazada',
      });
      expect((await decidir(rechazada, 'aprobacion', 'aprobada', aprobadora)).status).toBe(409);

      buzon.vaciar();
      await confirmar(empresa, contacto, await solicitar(empresa, contacto)).expect(200);
      const cambiada = await idDeSolicitud(cuenta);
      await poolPropietario().query('UPDATE usuarios SET contrasena_hash = $1 WHERE id = $2', [
        await hashearContrasenaCuenta(CLAVE),
        cuenta.id,
      ]);
      const impedida = await decidir(cambiada, 'revision', 'favorable', revisora);
      expect(impedida.status).toBe(409);
      expect(impedida.body).toMatchObject({
        message: MENSAJE_RECUPERACION_IMPEDIDA,
        impedimento: 'cuenta_cambiada',
      });
      await entrarCentral(app, empresa.codigo, cuenta.correo, CLAVE).expect(200);
    });

    it('solo los operadores con su permiso ven o deciden recuperaciones', async function () {
      await consultar(RUTA_SOPORTE, gestora).expect(403);
      await enviar(`${RUTA_SOPORTE}/1/revision`, aprobadora, {
        decision: 'favorable',
        motivo: MOTIVO,
      }).expect(403);
      await consultar(`${RUTA_SOPORTE}/999999999`, revisora).expect(404);
    });
  });

  describe('Administrador único y dominios', function () {
    it('sin un dominio verificado no abre ninguna solicitud y lo avisa', async function () {
      const empresa = await crearEmpresa();
      const cuenta = await abrir(empresa, 'dueno');
      const contacto = await registrarContacto(cuenta);

      expect(await solicitar(empresa, contacto)).toBeNull();
      expect(mensajesPara(buzon, contacto)[0].asunto).toMatch(/No se puede recuperar/);
      const { rows } = await poolPropietario().query(
        'SELECT 1 FROM recuperaciones_cuenta WHERE usuario_id = $1',
        [cuenta.id],
      );
      expect(rows).toEqual([]);
    });

    it('con un dominio verificado recupera con un correo ajeno a él, y no puede registrar uno propio', async function () {
      const empresa = await crearEmpresa();
      const cuenta = await abrir(empresa, 'dueno');
      const contacto = await registrarContacto(cuenta);
      const dominio = `corporativo-${sufijo()}.com`;
      await verificarDominio(empresa, dominio);

      expect((await pedirContacto(cuenta, `yo@${dominio}`)).status).toBe(409);
      expect((await pedirContacto(cuenta, `yo@correo.${dominio}`)).status).toBe(409);
      const codigo = await solicitar(empresa, contacto);
      await confirmar(empresa, contacto, codigo, cuenta.codigos[0]).expect(200);
      expect(await detalle(await idDeSolicitud(cuenta))).toMatchObject({
        perfil: 'administrador_unico',
        impedimento: null,
      });
      const token = await enlaceAprobado(cuenta, contacto);
      await completar(empresa, token).expect(200);
    });

    it('un dominio solo se verifica con su registro TXT y se retira con motivo y reautenticación', async function () {
      const empresa = await crearEmpresa();
      const ruta = `${RUTA_DOMINIOS}/empresas/${empresa.id}`;
      const dominio = `tienda-${sufijo()}.com.co`;
      await enviar(ruta, gestora, { dominio: 'https://tienda.com' }).expect(400);
      const propio = await enviar(ruta, gestora, { dominio: 'app.almacenity.prueba' }).expect(400);
      expect(propio.body).toMatchObject({ message: MENSAJE_DOMINIO_ALMACENITY });
      const { id } = (await enviar(ruta, gestora, { dominio: dominio.toUpperCase() }).expect(200))
        .body as ResultadoDominioEmpresa;

      const ausente = await enviar(`${RUTA_DOMINIOS}/${id}/verificacion`, gestora).expect(409);
      expect(ausente.body).toMatchObject({ message: MENSAJE_DOMINIO_SIN_COINCIDENCIA });
      publicados.set(`_almacenity-verificacion.${dominio}`, ['almacenity-verificacion=otro']);
      await enviar(`${RUTA_DOMINIOS}/${id}/verificacion`, gestora).expect(409);
      dns.configurado = false;
      try {
        const sinDns = await enviar(`${RUTA_DOMINIOS}/${id}/verificacion`, gestora).expect(503);
        expect(sinDns.body).toMatchObject({ message: MENSAJE_DNS_SIN_CONFIGURAR });
      } finally {
        dns.configurado = true;
      }

      const verificado = await verificarDominio(empresa, dominio);
      const repetido = await enviar(ruta, gestora, { dominio }).expect(409);
      expect(repetido.body).toMatchObject({ message: MENSAJE_DOMINIO_YA_VERIFICADO });

      await reautenticar(gestora);
      await enviar(`${RUTA_DOMINIOS}/${verificado}/retiro`, gestora, { motivo: MOTIVO }).expect(
        200,
      );
      await reautenticar(gestora);
      await enviar(`${RUTA_DOMINIOS}/${verificado}/retiro`, gestora, { motivo: MOTIVO }).expect(
        409,
      );
      const { dominios } = (await consultar(ruta, gestora).expect(200)).body as DominiosDeEmpresa;
      expect(
        dominios.find(function (fila) {
          return fila.id === verificado;
        }),
      ).toMatchObject({ dominio, estado: 'retirado', motivoRetiro: MOTIVO });
      await consultar(`${RUTA_DOMINIOS}/empresas`, revisora).expect(403);
    });
  });
});
