import 'dotenv/config';
import { randomBytes } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import type request from 'supertest';
import type { ResultadoRestablecimiento } from '@almacenity/tipos';
import type { RolDeSemilla } from './../prisma/roles-predeterminados';
import { AppModule } from './../src/app.module';
import { configurarAplicacion } from './../src/comun/configurar-aplicacion';
import { BuzonLocalCorreo } from './../src/comun/correo/buzon-local-correo';
import { CORREO_TRANSACCIONAL } from './../src/comun/correo/correo-transaccional';
import { hashDeClave } from './../src/plataforma/limites/almacen-limites-postgresql';
import { hashearContrasenaCuenta } from './../src/seguridad/contrasenas/contrasena-cuenta';
import { TareasCuentasService } from './../src/seguridad/cuentas/tareas-cuentas';
import { claveDeCuentas } from './../src/seguridad/limites-cuentas/reglas-limites-cuentas';
import {
  ACEPTACIONES_E2E,
  cookieDeSesionCentral,
  ENCABEZADO_MFA,
  enlaceRecibido,
  enrolarTotp,
  mensajesPara,
  peticionCentral,
} from './cuentas-e2e';
import { TEXTOS_LEGALES_E2E } from './dominio-e2e';
import { desactivarMfaAutomatico, reactivarMfaAutomatico } from './mfa-automatico-e2e';
import { asignacionDeRol, clientePropietario, poolPropietario } from './propietario';

const DOMINIO = 'bloqueo-titular-e2e.prueba';
const CONTRASENA = 'clave-del-titular-1';
const CONTRASENA_NUEVA = 'clave-del-titular-2';
const OTRA = 'clave-de-un-tercero';
const POR_IP = 8;
const CAPACIDAD = 3;
const VARIABLES: Record<string, string> = {
  CONFIAR_PROXY: '1',
  LIMITES_PLATAFORMA_ALMACEN: 'postgresql',
  LIMITES_CUENTAS_INICIO_SESION_POR_IP: String(POR_IP),
  LIMITES_CUENTAS_INICIO_SESION_POR_OPERACION: '2',
  LIMITES_CUENTAS_VERIFICACION_CORREO_POR_IP: String(POR_IP),
  LIMITES_CUENTAS_VERIFICACION_CORREO_POR_OPERACION: '2',
  LIMITES_CUENTAS_REGISTRO_CLIENTE_POR_OPERACION: String(CAPACIDAD),
  ENLACES_EMISIONES_POR_EMPRESA: String(CAPACIDAD),
  ENLACES_FALLOS_CONSUMO_POR_EMPRESA: '2',
};

function correoNuevo(prefijo: string): string {
  return `${prefijo}.${randomBytes(5).toString('hex')}@${DOMINIO}`;
}

describe('Bloqueo del titular y límites por empresa (D223 a D226, e2e)', function () {
  const anteriores: Record<string, string | undefined> = {};
  let app: NestExpressApplication;
  let buzon: BuzonLocalCorreo;
  let codigoEmpresa: string;
  let direcciones = 0;

  function ipNueva(): string {
    direcciones += 1;
    return `198.51.${Math.floor(direcciones / 250)}.${(direcciones % 250) + 1}`;
  }

  async function crearInstancia(): Promise<NestExpressApplication> {
    const modulo = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(CORREO_TRANSACCIONAL)
      .useValue(buzon)
      .compile();
    const instancia = modulo.createNestApplication<NestExpressApplication>();
    configurarAplicacion(instancia);
    await instancia.init();
    return instancia;
  }

  function enviar(ruta: string, cuerpo: object, ip = ipNueva(), destino = app) {
    return peticionCentral(destino, 'post', `/api/seguridad/${ruta}`)
      .set('X-Forwarded-For', ip)
      .send({ codigoEmpresa, ...cuerpo });
  }

  function entrar(correo: string, contrasena: string, ip = ipNueva(), destino = app) {
    return enviar('entrada', { correo, contrasena, aceptaciones: ACEPTACIONES_E2E }, ip, destino);
  }

  async function dejarPasarDemoras(): Promise<void> {
    await poolPropietario().query(
      `UPDATE limites_plataforma SET inicio = inicio - interval '20 seconds',
         ultimo = ultimo - interval '20 seconds'`,
    );
  }

  async function bloquear(correo: string): Promise<void> {
    for (let intento = 0; intento < 5; intento += 1) {
      await entrar(correo, OTRA).expect(401);
      await dejarPasarDemoras();
    }
    await entrar(correo, CONTRASENA).expect(429);
  }

  async function crearCuenta(rol: RolDeSemilla = 'empacador'): Promise<string> {
    const correo = correoNuevo(rol);
    const prisma = clientePropietario();
    const { id } = await prisma.usuario.create({
      data: {
        nombre: 'Titular ficticio',
        correo,
        contrasenaHash: await hashearContrasenaCuenta(CONTRASENA),
        ...(await asignacionDeRol(rol)),
      },
    });
    await prisma.usuario.update({ where: { id }, data: { correoVerificadoEn: new Date() } });
    return correo;
  }

  async function pedirEnlace(correo: string, destino = app): Promise<request.Response> {
    const respuesta = await enviar('restablecimiento', { correo }, ipNueva(), destino).expect(202);
    await destino.get(TareasCuentasService).esperar();
    return respuesta;
  }

  async function completar(correo: string, destino = app): Promise<ResultadoRestablecimiento> {
    const { token } = enlaceRecibido(buzon, correo);
    const respuesta = await enviar(
      'restablecimiento/completar',
      { token, contrasena: CONTRASENA_NUEVA },
      ipNueva(),
      destino,
    ).expect(200);
    return respuesta.body as ResultadoRestablecimiento;
  }

  async function contadores(): Promise<Map<string, number>> {
    const { rows } = await poolPropietario().query<{ clave: string; fallos: number }>(
      'SELECT clave_hash AS clave, fallos FROM limites_plataforma',
    );
    return new Map(
      rows.map(function (fila) {
        return [fila.clave, fila.fallos];
      }),
    );
  }

  function claveDeLaCuenta(correo: string): string {
    return hashDeClave(claveDeCuentas('inicio_sesion', 'cuenta', `${codigoEmpresa}:${correo}`));
  }

  async function pedirRegistro(correo: string, ip = ipNueva()): Promise<string> {
    await enviar('registro-cliente', { correo }, ip).expect(202);
    await app.get(TareasCuentasService).esperar();
    return enlaceRecibido(buzon, correo).token;
  }

  function verificarRegistro(token: string, ip = ipNueva()) {
    return enviar(
      'registro-cliente/verificar',
      {
        token,
        nombre: 'Cliente ficticio',
        contrasena: CONTRASENA,
        aceptaciones: {
          terminos: TEXTOS_LEGALES_E2E.terminos,
          avisoTratamiento: TEXTOS_LEGALES_E2E.avisoTratamiento,
        },
      },
      ip,
    );
  }

  function tokenInventado(): string {
    return randomBytes(32).toString('base64url');
  }

  async function limpiar(): Promise<void> {
    for (const tabla of [
      'enlaces_cuenta',
      'aceptaciones_cuenta',
      'sesiones_cuenta',
      'codigos_verificacion_cuenta',
    ]) {
      await poolPropietario().query(
        `DELETE FROM ${tabla} WHERE usuario_id IN (SELECT id FROM usuarios WHERE correo LIKE $1)`,
        [`%@${DOMINIO}`],
      );
    }
    await poolPropietario().query('DELETE FROM usuarios WHERE correo LIKE $1', [`%@${DOMINIO}`]);
  }

  beforeAll(async function () {
    desactivarMfaAutomatico();
    for (const [variable, valor] of Object.entries(VARIABLES)) {
      anteriores[variable] = process.env[variable];
      process.env[variable] = valor;
    }
    buzon = new BuzonLocalCorreo('test');
    app = await crearInstancia();
    const empresa = await clientePropietario().empresa.findUniqueOrThrow({ where: { id: 1 } });
    codigoEmpresa = empresa.codigoEmpresa as string;
  });

  afterEach(async function () {
    await app.get(TareasCuentasService).esperar();
    await poolPropietario().query('DELETE FROM limites_plataforma');
  });

  afterAll(async function () {
    await limpiar();
    await app.close();
    reactivarMfaAutomatico();
    for (const [variable, valor] of Object.entries(anteriores)) {
      if (valor === undefined) {
        delete process.env[variable];
      } else {
        process.env[variable] = valor;
      }
    }
  });

  it('quien solo conoce el código público no bloquea el acceso ni la recuperación de la empresa (D224)', async function () {
    const titular = await crearCuenta();
    for (let vez = 0; vez < 20; vez += 1) {
      await entrar(correoNuevo('inventado'), OTRA).expect(401);
      const token = randomBytes(32).toString('base64url');
      await enviar('restablecimiento/completar', { token, contrasena: OTRA }).expect(400);
      await enviar('activacion/consultar', { token }).expect(400);
      await enviar('correo-acceso/confirmar', { token }).expect(400);
      await enviar('restablecimiento', { correo: correoNuevo('inventado') }).expect(202);
      await verificarRegistro(token).expect(400);
    }
    await app.get(TareasCuentasService).esperar();
    await entrar(titular, CONTRASENA).expect(200);
    await pedirEnlace(titular);
    await completar(titular);
    await entrar(titular, CONTRASENA_NUEVA).expect(200);
  }, 60_000);

  it('los límites de capacidad de la empresa siguen y no bloquean credenciales (D224)', async function () {
    for (let vez = 0; vez < CAPACIDAD; vez += 1) {
      await enviar('registro-cliente', { correo: correoNuevo('registro') }).expect(202);
    }
    await enviar('registro-cliente', { correo: correoNuevo('registro') }).expect(429);

    const cuentas: string[] = [];
    for (let vez = 0; vez <= CAPACIDAD; vez += 1) {
      cuentas.push(await crearCuenta());
    }
    const respuestas: unknown[] = [];
    for (const correo of cuentas) {
      respuestas.push((await pedirEnlace(correo)).body);
    }
    expect(
      cuentas.map(function (correo) {
        return mensajesPara(buzon, correo).length;
      }),
    ).toEqual([...Array<number>(CAPACIDAD).fill(1), 0]);
    expect(
      new Set(
        respuestas.map(function (cuerpo) {
          return JSON.stringify(cuerpo);
        }),
      ).size,
    ).toBe(1);
    for (const correo of cuentas) {
      await entrar(correo, CONTRASENA).expect(200);
    }
    await completar(cuentas[0]);
    await entrar(cuentas[0], CONTRASENA_NUEVA).expect(200);
  }, 60_000);

  it('cinco fallos bloquean la cuenta; cambiar de IP, navegador o cookie no lo evita y no se sabe si existe (D223)', async function () {
    const titular = await crearCuenta();
    const inventado = correoNuevo('inventado');
    const cuerpos: string[][] = [];
    for (const correo of [titular, inventado]) {
      await bloquear(correo);
      const respuesta = await entrar(correo, CONTRASENA)
        .set('User-Agent', `Navegador ${randomBytes(4).toString('hex')}`)
        .set('Cookie', `navegador_reconocido=${randomBytes(16).toString('hex')}`)
        .expect(429);
      expect(respuesta.headers['set-cookie']).toBeUndefined();
      cuerpos.push(Object.keys(respuesta.body as object));
    }
    expect(cuerpos[0]).toEqual(cuerpos[1]);
    const real = await pedirEnlace(titular);
    const falso = await pedirEnlace(inventado);
    expect(real.body).toEqual(falso.body);
    expect(mensajesPara(buzon, inventado)).toHaveLength(0);

    const otra = await crearCuenta();
    const entrada = await entrar(otra, CONTRASENA).expect(200);
    const nombres = (entrada.headers['set-cookie'] as unknown as string[]).map(function (linea) {
      return linea.split('=')[0];
    });
    expect(nombres).toEqual([`__Host-almacenity_sesion_${codigoEmpresa}`]);
  });

  it('sin MFA exigido, solo completar el enlace quita el bloqueo, y solo el de esa cuenta (D225)', async function () {
    const titular = await crearCuenta();
    const vecina = await crearCuenta();
    const ipAtacante = ipNueva();
    for (let vez = 0; vez < POR_IP; vez += 1) {
      await entrar(correoNuevo('inventado'), OTRA, ipAtacante).expect(401);
    }
    await bloquear(titular);
    await bloquear(vecina);
    await pedirEnlace(titular);
    await entrar(titular, CONTRASENA).expect(429);
    await enviar('restablecimiento/completar', {
      token: randomBytes(32).toString('base64url'),
      contrasena: CONTRASENA_NUEVA,
    }).expect(400);
    await entrar(titular, CONTRASENA).expect(429);

    const antes = await contadores();
    expect(antes.get(claveDeLaCuenta(titular))).toBe(5);
    expect(await completar(titular)).toEqual({ codigoEmpresa, mfa: null });
    const despues = await contadores();
    expect(despues.has(claveDeLaCuenta(titular))).toBe(false);
    antes.delete(claveDeLaCuenta(titular));
    for (const [clave, fallos] of antes) {
      expect(despues.get(clave)).toBe(fallos);
    }
    await entrar(titular, CONTRASENA_NUEVA, ipAtacante).expect(429);
    await entrar(vecina, CONTRASENA).expect(429);
    await entrar(titular, CONTRASENA).expect(401);
    const entrada = await entrar(titular, CONTRASENA_NUEVA).expect(200);
    expect(cookieDeSesionCentral(entrada)).not.toBeNull();
  }, 60_000);

  it('con MFA exigido, el enlace no basta: el bloqueo sigue hasta completar el factor (D225)', async function () {
    const titular = await crearCuenta('administrador_tienda');
    const primera = await entrar(titular, CONTRASENA).expect(200);
    const { respuesta } = await enrolarTotp(
      app,
      (primera.body as { mfa: { token: string } }).mfa.token,
    );
    const [codigo] = (respuesta.body as { codigosRecuperacion: string[] }).codigosRecuperacion;
    await bloquear(titular);
    await pedirEnlace(titular);

    const { mfa } = await completar(titular);
    expect(mfa).toMatchObject({ requiere: 'verificacion' });
    await entrar(titular, CONTRASENA_NUEVA).expect(429);
    function usar(valor: string) {
      return peticionCentral(app, 'post', '/api/seguridad/mfa/ingreso/recuperacion')
        .set('X-Forwarded-For', ipNueva())
        .set(ENCABEZADO_MFA, mfa?.token as string)
        .send({ codigo: valor, aceptaciones: ACEPTACIONES_E2E });
    }
    const errado = await usar('AAAA-AAAA-AAAA-AAAA');
    expect(errado.status).toBe(400);
    await entrar(titular, CONTRASENA_NUEVA).expect(429);
    expect((await contadores()).get(claveDeLaCuenta(titular))).toBe(5);

    const acceso = await usar(codigo).expect(200);
    expect(cookieDeSesionCentral(acceso)).not.toBeNull();
    expect((await contadores()).has(claveDeLaCuenta(titular))).toBe(false);
    const entrada = await entrar(titular, CONTRASENA_NUEVA).expect(200);
    expect(entrada.body).toMatchObject({ mfa: { requiere: 'verificacion' } });
    expect(cookieDeSesionCentral(entrada)).toBeNull();
  }, 60_000);

  it('el restablecimiento no borra los límites generales por identificador de D215', async function () {
    const variable = 'LIMITE_OPERACION_INICIO_SESION_POR_IDENTIFICADOR';
    const previa = process.env[variable];
    process.env[variable] = '2';
    const instancia = await crearInstancia();
    try {
      const titular = await crearCuenta();
      await entrar(titular, OTRA, ipNueva(), instancia).expect(401);
      await entrar(titular, OTRA, ipNueva(), instancia).expect(401);
      await entrar(titular, CONTRASENA, ipNueva(), instancia).expect(429);
      await pedirEnlace(titular, instancia);
      await completar(titular, instancia);
      expect((await contadores()).has(claveDeLaCuenta(titular))).toBe(false);
      await entrar(titular, CONTRASENA_NUEVA, ipNueva(), instancia).expect(429);
      await entrar(titular, CONTRASENA_NUEVA).expect(200);
    } finally {
      if (previa === undefined) {
        delete process.env[variable];
      } else {
        process.env[variable] = previa;
      }
      await instancia.close();
    }
  }, 60_000);

  it('pedir otro enlace de registro invalida el anterior y no reinicia los fallos de la cuenta ni de la IP (D226, D228)', async function () {
    const correo = correoNuevo('registro');
    const primero = await pedirRegistro(correo);
    await pedirRegistro(correo);
    for (let vez = 0; vez < 5; vez += 1) {
      await verificarRegistro(primero).expect(400);
      await dejarPasarDemoras();
    }
    const clave = hashDeClave(
      claveDeCuentas('verificacion_correo', 'cuenta', `${codigoEmpresa}:${correo}`),
    );
    expect((await contadores()).get(clave)).toBe(5);
    const ultimo = await pedirRegistro(correo);
    expect((await contadores()).get(clave)).toBe(5);
    await verificarRegistro(ultimo).expect(429);
    expect(
      await clientePropietario().usuario.findFirstOrThrow({ where: { correo } }),
    ).toMatchObject({ activo: false, contrasenaHash: null });

    const ip = ipNueva();
    for (let vez = 0; vez < POR_IP; vez += 1) {
      await verificarRegistro(tokenInventado(), ip).expect(400);
    }
    await poolPropietario().query('DELETE FROM limites_plataforma WHERE clave_hash = $1', [
      hashDeClave(claveDeCuentas('registro_cliente', 'operacion', codigoEmpresa)),
    ]);
    const ajeno = await pedirRegistro(correoNuevo('ajeno'), ip);
    await verificarRegistro(ajeno, ip).expect(429);
    await verificarRegistro(ajeno).expect(200);
  }, 60_000);

  it('quien solo conoce el correo no bloquea la verificación del registro: sin el enlace, los fallos son de su IP (D228)', async function () {
    const correo = correoNuevo('registro');
    const token = await pedirRegistro(correo);
    for (let vez = 0; vez < 20; vez += 1) {
      await verificarRegistro(tokenInventado()).expect(400);
    }
    await verificarRegistro(token).expect(200);
  }, 60_000);
});
