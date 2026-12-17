import 'dotenv/config';
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import type pg from 'pg';
import request from 'supertest';
import type { EstadoMfaCuenta, IngresoMfaPendiente, RespuestaAccesoMfa } from '@almacenity/tipos';
import type { RolDeSemilla } from './../prisma/roles-predeterminados';
import { AppModule } from './../src/app.module';
import { configurarAplicacion } from './../src/comun/configurar-aplicacion';
import { BuzonLocalCorreo } from './../src/comun/correo/buzon-local-correo';
import {
  CORREO_TRANSACCIONAL,
  ErrorCorreoTransaccional,
} from './../src/comun/correo/correo-transaccional';
import {
  generarCodigoRecuperacion,
  hashDeCodigoRecuperacion,
} from './../src/plataforma/mfa/codigos-recuperacion';
import { codigoTotp, pasoDeTiempo } from './../src/plataforma/mfa/totp';
import { hashearContrasenaCuenta } from './../src/seguridad/contrasenas/contrasena-cuenta';
import { TareasCuentasService } from './../src/seguridad/cuentas/tareas-cuentas';
import { FactoresMfaService } from './../src/seguridad/mfa/factores-mfa.service';
import { MENSAJE_CODIGO_MFA_INVALIDO } from './../src/seguridad/mfa/mensajes-mfa';
import { MfaCuentaRepository } from './../src/seguridad/mfa/mfa-cuenta.repository';
import {
  generarIdentificadorSesionCuenta,
  hashDeSesionCuenta,
} from './../src/seguridad/sesiones/reglas-sesiones';
import { AutenticadorWebauthn, type OpcionesDesafio } from './autenticador-webauthn';
import { borrarEmpresasDePrueba, registrarLimpiezaDeEmpresa } from './borrar-empresa-de-prueba';
import {
  ACEPTACIONES_E2E,
  cookieDeSesionCentral,
  ENCABEZADO_MFA,
  enlaceRecibido,
  enrolarTotp,
  entrarCentral,
  mensajesPara,
  peticionCentral,
  type SesionCentral,
} from './cuentas-e2e';
import { DOMINIO_E2E, hostDeEmpresa, ORIGEN_CENTRAL_E2E } from './dominio-e2e';
import { desactivarMfaAutomatico, reactivarMfaAutomatico } from './mfa-automatico-e2e';
import { asignacionDeRol, clientePropietario, poolPropietario } from './propietario';

const CLAVE = 'clave-codigos-guardados-1';
const CLAVE_NUEVA = 'clave-codigos-guardados-2';
const QUINCE_MINUTOS = 16 * 60;
const MFA = '/api/seguridad/mfa';
const SEPARACION = '/api/ventas/compra/perfil/separacion';
const PRISMA = join(__dirname, '..', 'prisma');
const NOMBRE_MIGRACION = '20270203120000_codigos_recuperacion_con_sal';
const NOMBRE_MIGRACION_LIMITE = '20270204120000_limite_fallos_codigos_recuperacion';
const FORMATO_NUEVO = /^pbkdf2-sha256\$600000\$[A-Za-z0-9_-]{22}\$[A-Za-z0-9_-]{43}$/;
const ASUNTO_USADO = /código de recuperación/i;
const VARIABLES: Record<string, string> = {
  LIMITES_PLATAFORMA_ALMACEN: 'postgresql',
  LIMITES_CUENTAS_VERIFICACION_MFA_POR_IP: '1000',
  LIMITES_CUENTAS_REAUTENTICACION_POR_IP: '1000',
  LIMITES_CUENTAS_INICIO_SESION_POR_IP: '1000',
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

interface Enrolada extends Cuenta {
  codigos: string[];
  secreto: string;
  sesion: SesionCentral;
}

function sufijo(): string {
  return randomBytes(4).toString('hex');
}

function estados(respuestas: request.Response[]): number[] {
  return respuestas
    .map(function (respuesta) {
      return respuesta.status;
    })
    .sort();
}

jest.setTimeout(30_000);

describe('Códigos de recuperación guardados, D243 y D244 (e2e)', function () {
  const previas: Record<string, string | undefined> = {};
  const creadas: number[] = [];
  const registros: string[] = [];
  const secretos: string[] = [];
  const buzon = new BuzonLocalCorreo('test');
  let app: NestExpressApplication;
  let hashArgon: string;
  let empresa: Empresa;
  let telefonos = 0;

  async function crearEmpresa(): Promise<Empresa> {
    const codigo = `codigos-${sufijo()}`;
    const { rows } = await poolPropietario().query<{ id: number }>(
      `INSERT INTO empresas (nombre, identificador, subdominio, actualizado_en)
       VALUES ('Empresa de códigos', $1, $1, now()) RETURNING id`,
      [codigo],
    );
    creadas.push(rows[0].id);
    return { id: rows[0].id, codigo };
  }

  async function crearCuenta(
    de: Empresa = empresa,
    rol: RolDeSemilla = 'dueno',
    correo = `codigos.${sufijo()}@prueba.co`,
  ): Promise<Cuenta> {
    telefonos += 1;
    const telefono = `3990188${String(telefonos).padStart(3, '0')}`;
    const { id } = await clientePropietario().usuario.create({
      data: {
        nombre: 'Cuenta ficticia de códigos',
        telefono,
        correo,
        ...(await asignacionDeRol(rol, de.id)),
        contrasenaHash: hashArgon,
      },
    });
    await poolPropietario().query(
      'UPDATE usuarios SET correo_verificado_en = now() WHERE id = $1',
      [id],
    );
    return { id, correo, telefono, empresa: de };
  }

  async function ingresar(cuenta: Cuenta): Promise<string> {
    const respuesta = await entrarCentral(app, cuenta.empresa.codigo, cuenta.correo, CLAVE).expect(
      200,
    );
    return (respuesta.body as { mfa: IngresoMfaPendiente }).mfa.token;
  }

  async function enrolar(cuenta: Cuenta): Promise<Enrolada> {
    const { respuesta, secreto } = await enrolarTotp(app, await ingresar(cuenta));
    const codigos = (respuesta.body as RespuestaAccesoMfa).codigosRecuperacion as string[];
    secretos.push(...codigos);
    return {
      ...cuenta,
      codigos,
      secreto,
      sesion: {
        cookie: cookieDeSesionCentral(respuesta) as string,
        codigoEmpresa: cuenta.empresa.codigo,
      },
    };
  }

  function conCodigo(token: string, codigo: string) {
    return peticionCentral(app, 'post', `${MFA}/ingreso/recuperacion`)
      .set(ENCABEZADO_MFA, token)
      .send({ codigo });
  }

  async function usar(cuenta: Cuenta, codigo: string, estado: number) {
    return conCodigo(await ingresar(cuenta), codigo).expect(estado);
  }

  function reemplazoDe(respuesta: request.Response): string {
    const { codigosRecuperacion } = respuesta.body as RespuestaAccesoMfa;
    expect(codigosRecuperacion).toHaveLength(1);
    expect(respuesta.headers['cache-control']).toContain('no-store');
    secretos.push(codigosRecuperacion![0]);
    return codigosRecuperacion![0];
  }

  function gestionar(sesion: SesionCentral, ruta: string, codigo: string, cuerpo: object = {}) {
    return peticionCentral(app, 'post', ruta, sesion).send({
      ...cuerpo,
      reautenticacion: { tipo: 'recuperacion', codigo },
    });
  }

  async function filas(cuenta: Cuenta) {
    const { rows } = await poolPropietario().query<{ id: number; hash: string; usado: boolean }>(
      `SELECT id, codigo_hash AS hash, usado_en IS NOT NULL AS usado
       FROM mfa_codigos_recuperacion_cuenta WHERE usuario_id = $1 ORDER BY id`,
      [cuenta.id],
    );
    return rows;
  }

  async function conteo(cuenta: Cuenta) {
    const guardados = await filas(cuenta);
    const usados = guardados.filter(function (fila) {
      return fila.usado;
    }).length;
    return { usados, vigentes: guardados.length - usados };
  }

  async function avisos(cuenta: Cuenta) {
    await app.get(TareasCuentasService).esperar();
    return mensajesPara(buzon, cuenta.correo);
  }

  async function adelantar(segundos: number): Promise<void> {
    await poolPropietario().query(
      `UPDATE limites_plataforma SET inicio = inicio - make_interval(secs => $1),
         ultimo = ultimo - make_interval(secs => $1)`,
      [segundos],
    );
  }

  async function abrirSesiones(cuenta: Cuenta, cantidad: number): Promise<void> {
    for (let numero = 0; numero < cantidad; numero += 1) {
      await poolPropietario().query(
        `INSERT INTO sesiones_cuenta
           (empresa_id, usuario_id, identificador_hash, version_credencial, vence_en, mfa_verificado_en)
         SELECT empresa_id, id, $2, version_credencial, CURRENT_TIMESTAMP + interval '12 hours',
                CURRENT_TIMESTAMP
         FROM usuarios WHERE id = $1`,
        [cuenta.id, hashDeSesionCuenta(generarIdentificadorSesionCuenta())],
      );
    }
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
    hashArgon = await hashearContrasenaCuenta(CLAVE);
    const modulo = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(CORREO_TRANSACCIONAL)
      .useValue(buzon)
      .compile();
    app = modulo.createNestApplication<NestExpressApplication>();
    function registrar(...datos: unknown[]): void {
      registros.push(
        datos
          .map(function (dato) {
            return dato instanceof Error ? `${dato.message} ${dato.stack}` : JSON.stringify(dato);
          })
          .join(' '),
      );
    }
    app.useLogger({ log: registrar, error: registrar, warn: registrar, debug: registrar });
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
    await poolPropietario().query('DELETE FROM limites_plataforma');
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

  it('guarda cada código con PBKDF2, sal propia y costo, nunca el código', async function () {
    const cuenta = await enrolar(await crearCuenta());
    const guardados = await filas(cuenta);

    expect(guardados).toHaveLength(10);
    const sales = guardados.map(function ({ hash }) {
      expect(hash).toMatch(FORMATO_NUEVO);
      return hash.split('$')[2];
    });
    expect(new Set(sales).size).toBe(10);
    for (const codigo of cuenta.codigos) {
      expect(JSON.stringify(guardados)).not.toContain(codigo.replaceAll('-', ''));
    }
  });

  it('al usar un código lo invalida, entrega un reemplazo que sirve, conserva los demás y avisa al correo verificado', async function () {
    const cuenta = await enrolar(await crearCuenta());
    expect(await avisos(cuenta)).toEqual([]);

    const primera = await usar(cuenta, cuenta.codigos[0], 200);
    const reemplazo = reemplazoDe(primera);
    expect(cookieDeSesionCentral(primera)).not.toBeNull();
    expect(cuenta.codigos).not.toContain(reemplazo);
    expect(await conteo(cuenta)).toEqual({ usados: 1, vigentes: 10 });

    const [aviso, ...otros] = await avisos(cuenta);
    expect(otros).toEqual([]);
    expect(aviso.asunto).toMatch(ASUNTO_USADO);
    expect(aviso.texto).toMatch(/Si no fuiste tú/);
    for (const codigo of [...cuenta.codigos, reemplazo]) {
      expect(aviso.asunto + aviso.texto).not.toContain(codigo);
    }

    await usar(cuenta, cuenta.codigos[0], 400);
    await adelantar(20);
    reemplazoDe(await usar(cuenta, reemplazo, 200));
    reemplazoDe(await usar(cuenta, cuenta.codigos[9], 200));
    expect(await conteo(cuenta)).toEqual({ usados: 3, vigentes: 10 });
    expect(await avisos(cuenta)).toHaveLength(3);
  });

  it('el mismo código en solicitudes simultáneas entra una sola vez y crea un solo reemplazo', async function () {
    const cuenta = await enrolar(await crearCuenta());
    const ingresos: string[] = [];
    for (let numero = 0; numero < 4; numero += 1) {
      ingresos.push(await ingresar(cuenta));
    }
    const respuestas = await Promise.all(
      ingresos.map(function (token) {
        return conCodigo(token, cuenta.codigos[0]);
      }),
    );

    expect(estados(respuestas)).toEqual([200, 400, 400, 400]);
    expect(await conteo(cuenta)).toEqual({ usados: 1, vigentes: 10 });
    expect(await avisos(cuenta)).toHaveLength(1);
  });

  it('dos códigos distintos en el mismo ingreso gastan solo uno', async function () {
    const cuenta = await enrolar(await crearCuenta());
    const token = await ingresar(cuenta);
    const respuestas = await Promise.all([
      conCodigo(token, cuenta.codigos[0]),
      conCodigo(token, cuenta.codigos[1]),
    ]);

    expect(
      respuestas.filter(function (respuesta) {
        return respuesta.status === 200;
      }),
    ).toHaveLength(1);
    expect(await conteo(cuenta)).toEqual({ usados: 1, vigentes: 10 });
  });

  it('con los intentos agotados rechaza también un código correcto, sin gastarlo', async function () {
    const cuenta = await enrolar(await crearCuenta());
    const token = await ingresar(cuenta);
    for (let intento = 0; intento < 5; intento += 1) {
      await conCodigo(token, generarCodigoRecuperacion()).expect(400);
      await adelantar(20);
    }
    const bloqueada = await conCodigo(token, cuenta.codigos[0]).expect(429);
    expect(JSON.stringify(bloqueada.body)).not.toContain(cuenta.codigos[0]);
    expect(await conteo(cuenta)).toEqual({ usados: 0, vigentes: 10 });
    expect(await avisos(cuenta)).toEqual([]);

    await adelantar(16 * 60);
    reemplazoDe(await usar(cuenta, cuenta.codigos[0], 200));
  });

  it('si no se puede guardar el reemplazo, el código no se gasta ni se abre la sesión', async function () {
    const cuenta = await enrolar(await crearCuenta());
    const factores = app.get(FactoresMfaService);
    const reconocer = factores.reconocerCodigo.bind(factores);
    jest.spyOn(factores, 'reconocerCodigo').mockImplementationOnce(async function (quien, codigo) {
      const reconocido = await reconocer(quien, codigo);
      return reconocido && { ...reconocido, hashReemplazo: 'formato-no-valido' };
    });
    const token = await ingresar(cuenta);
    const fallida = await conCodigo(token, cuenta.codigos[0]).expect(500);

    expect(cookieDeSesionCentral(fallida)).toBeNull();
    expect(JSON.stringify(fallida.body)).not.toContain(cuenta.codigos[0]);
    expect(await conteo(cuenta)).toEqual({ usados: 0, vigentes: 10 });
    expect(await avisos(cuenta)).toEqual([]);
    reemplazoDe(await conCodigo(token, cuenta.codigos[0]).expect(200));
  });

  it('la sexta sesión se rechaza sin gastar el código', async function () {
    const cuenta = await enrolar(await crearCuenta());
    await abrirSesiones(cuenta, 4);
    await usar(cuenta, cuenta.codigos[0], 409);
    expect(await conteo(cuenta)).toEqual({ usados: 0, vigentes: 10 });
    expect(await avisos(cuenta)).toEqual([]);
  });

  it('un fallo o una pausa del correo no impide entrar ni pierde el reemplazo', async function () {
    const cuenta = await enrolar(await crearCuenta());
    jest
      .spyOn(buzon, 'enviar')
      .mockRejectedValueOnce(new ErrorCorreoTransaccional('proveedor caído', 600));
    const reemplazo = reemplazoDe(await usar(cuenta, cuenta.codigos[0], 200));
    expect(await avisos(cuenta)).toEqual([]);
    reemplazoDe(await usar(cuenta, reemplazo, 200));
    expect(await avisos(cuenta)).toEqual([]);
    await terminarPausa();
  });

  it('sin correo verificado el acceso heredado funciona y no se envía nada a la dirección sin verificar', async function () {
    const cuenta = await enrolar(await crearCuenta());
    await poolPropietario().query('UPDATE usuarios SET correo_verificado_en = NULL WHERE id = $1', [
      cuenta.id,
    ]);
    const servidor = app.getHttpServer();
    const host = hostDeEmpresa(empresa.codigo);
    const inicio = await request(servidor)
      .post('/api/seguridad/iniciar-sesion')
      .set('Host', host)
      .send({ telefono: cuenta.telefono, contrasena: CLAVE })
      .expect(200);
    const usado = await request(servidor)
      .post(`${MFA}/ingreso/recuperacion`)
      .set('Host', host)
      .set(ENCABEZADO_MFA, (inicio.body as { mfa: IngresoMfaPendiente }).mfa.token)
      .send({ codigo: cuenta.codigos[0] })
      .expect(200);
    reemplazoDe(usado);
    expect(await avisos(cuenta)).toEqual([]);
  });

  it('un código guardado con el formato anterior sirve una vez y su reemplazo usa el nuevo', async function () {
    const cuenta = await enrolar(await crearCuenta());
    const anterior = generarCodigoRecuperacion();
    secretos.push(anterior);
    await poolPropietario().query(
      `INSERT INTO mfa_codigos_recuperacion_cuenta (empresa_id, usuario_id, codigo_hash)
       VALUES ($1, $2, $3)`,
      [empresa.id, cuenta.id, hashDeCodigoRecuperacion(anterior)],
    );
    reemplazoDe(await usar(cuenta, anterior, 200));
    const guardados = await filas(cuenta);
    expect(guardados[guardados.length - 1].hash).toMatch(FORMATO_NUEVO);
    await usar(cuenta, anterior, 400);
  });

  it('el código de una cuenta no sirve en la de otra empresa con el mismo correo', async function () {
    const cuenta = await enrolar(await crearCuenta());
    const ajena = await enrolar(await crearCuenta(await crearEmpresa(), 'dueno', cuenta.correo));
    await usar(ajena, cuenta.codigos[0], 400);
    expect(await conteo(cuenta)).toEqual({ usados: 0, vigentes: 10 });
    expect(await conteo(ajena)).toEqual({ usados: 0, vigentes: 10 });
  });

  describe('al reautenticarse con un código', function () {
    it('quitar el único factor se rechaza sin gastarlo, y preparar otra app entrega el reemplazo', async function () {
      const cuenta = await enrolar(await crearCuenta());
      await gestionar(cuenta.sesion, `${MFA}/totp/eliminar`, cuenta.codigos[0]).expect(409);
      expect(await conteo(cuenta)).toEqual({ usados: 0, vigentes: 10 });

      const nueva = await gestionar(cuenta.sesion, `${MFA}/totp`, cuenta.codigos[0]).expect(200);
      const { codigoReemplazo } = nueva.body as { codigoReemplazo: string };
      expect(nueva.headers['cache-control']).toContain('no-store');
      secretos.push(codigoReemplazo);
      expect(await conteo(cuenta)).toEqual({ usados: 1, vigentes: 10 });
      reemplazoDe(await usar(cuenta, codigoReemplazo, 200));
    });

    it('generar una lista nueva deja sin efecto la anterior y avisa', async function () {
      const cuenta = await enrolar(await crearCuenta());
      const respuesta = await gestionar(
        cuenta.sesion,
        `${MFA}/codigos-recuperacion`,
        cuenta.codigos[0],
      ).expect(200);
      const nuevos = (respuesta.body as RespuestaAccesoMfa).codigosRecuperacion as string[];
      secretos.push(...nuevos);
      expect(nuevos).toHaveLength(10);
      expect(await conteo(cuenta)).toEqual({ usados: 0, vigentes: 10 });
      const textos = (await avisos(cuenta)).map(function (mensaje) {
        return mensaje.texto;
      });
      expect(textos.length).toBeGreaterThanOrEqual(1);
      expect(textos.join(' ')).toMatch(/Si no fuiste tú/);
      await usar(cuenta, cuenta.codigos[1], 400);
      await adelantar(20);
      reemplazoDe(await usar(cuenta, nuevos[0], 200));
    });

    it('pedir el cambio de correo entrega el reemplazo', async function () {
      const cuenta = await enrolar(await crearCuenta());
      const respuesta = await gestionar(
        cuenta.sesion,
        '/api/seguridad/perfil/correo',
        cuenta.codigos[0],
        { correoNuevo: `nuevo.${sufijo()}@prueba.co`, contrasena: CLAVE },
      );
      expect(respuesta.status).toBeLessThan(300);
      expect(respuesta.headers['cache-control']).toContain('no-store');
      secretos.push((respuesta.body as { codigoReemplazo: string }).codigoReemplazo);
      expect(await conteo(cuenta)).toEqual({ usados: 1, vigentes: 10 });
    });

    it('pedir y retirar la separación del perfil gasta un código solo si la solicitud se registra', async function () {
      const cuenta = await crearCuenta(empresa, 'cliente');
      const codigos = [generarCodigoRecuperacion(), generarCodigoRecuperacion()];
      secretos.push(...codigos);
      await poolPropietario().query(
        `INSERT INTO mfa_totp_cuenta (empresa_id, usuario_id, secreto_cifrado, confirmado_en)
         VALUES ($1, $2, 'secreto-ficticio', now())`,
        [empresa.id, cuenta.id],
      );
      for (const codigo of codigos) {
        await poolPropietario().query(
          `INSERT INTO mfa_codigos_recuperacion_cuenta (empresa_id, usuario_id, codigo_hash)
           VALUES ($1, $2, $3)`,
          [empresa.id, cuenta.id, hashDeCodigoRecuperacion(codigo)],
        );
      }
      const entrada = await entrarCentral(app, empresa.codigo, cuenta.correo, CLAVE).expect(200);
      const sesion = {
        cookie: cookieDeSesionCentral(entrada) as string,
        codigoEmpresa: empresa.codigo,
      };
      const cuerpo = { contrasena: CLAVE };
      const solicitud = { ...cuerpo, confirmo: true };
      const sinPerfil = await gestionar(sesion, SEPARACION, codigos[0], solicitud);
      expect(sinPerfil.status).toBe(409);
      expect(await conteo(cuenta)).toEqual({ usados: 0, vigentes: 2 });

      await poolPropietario().query(
        `INSERT INTO clientes (empresa_id, usuario_id, nombre, direccion, actualizado_en)
         VALUES ($1, $2, 'Cliente ficticio', 'Calle ficticia 1', now())`,
        [empresa.id, cuenta.id],
      );
      const pedida = await gestionar(sesion, SEPARACION, codigos[0], solicitud);
      expect(pedida.status).toBeLessThan(300);
      expect(pedida.headers['cache-control']).toContain('no-store');
      const { codigoReemplazo } = pedida.body as { codigoReemplazo: string };
      secretos.push(codigoReemplazo);
      expect(await conteo(cuenta)).toEqual({ usados: 1, vigentes: 2 });

      const retirada = await gestionar(sesion, `${SEPARACION}/retirar`, codigoReemplazo, cuerpo);
      expect(retirada.status).toBeLessThan(300);
      secretos.push((retirada.body as { codigoReemplazo: string }).codigoReemplazo);
      expect(await conteo(cuenta)).toEqual({ usados: 2, vigentes: 2 });
    });
  });

  describe('límite de fallos consecutivos, D244', function () {
    async function fallos(cuenta: Cuenta): Promise<number> {
      const { rows } = await poolPropietario().query<{ fallos: number }>(
        'SELECT codigos_recuperacion_fallos AS fallos FROM usuarios WHERE id = $1',
        [cuenta.id],
      );
      return rows[0].fallos;
    }

    async function fijarFallos(cuenta: Cuenta, cantidad: number): Promise<void> {
      await poolPropietario().query(
        'UPDATE usuarios SET codigos_recuperacion_fallos = $2 WHERE id = $1',
        [cuenta.id, cantidad],
      );
    }

    function totp(cuenta: Enrolada): string {
      return codigoTotp(cuenta.secreto, pasoDeTiempo(Date.now()) + 1);
    }

    function enIngreso(ruta: string, token: string) {
      return peticionCentral(app, 'post', `${MFA}/ingreso${ruta}`).set(ENCABEZADO_MFA, token);
    }

    function regenerarCon(cuenta: Enrolada, reautenticacion: object) {
      return peticionCentral(app, 'post', `${MFA}/codigos-recuperacion`, cuenta.sesion).send({
        reautenticacion,
      });
    }

    async function estadoDe(sesion: SesionCentral): Promise<EstadoMfaCuenta> {
      const respuesta = await peticionCentral(app, 'get', MFA, sesion).expect(200);
      return respuesta.body as EstadoMfaCuenta;
    }

    it('suma en un solo contador los fallos con códigos distintos, ya usados o mal escritos, al entrar y al reautenticarse', async function () {
      const cuenta = await enrolar(await crearCuenta());
      const ajena = await enrolar(await crearCuenta());
      reemplazoDe(await usar(cuenta, cuenta.codigos[0], 200));
      expect(await fallos(cuenta)).toBe(0);

      await usar(cuenta, generarCodigoRecuperacion(), 400);
      await adelantar(20);
      await usar(cuenta, cuenta.codigos[0], 400);
      await adelantar(20);
      await usar(cuenta, 'no-es-un-codigo', 400);
      await gestionar(cuenta.sesion, `${MFA}/totp`, generarCodigoRecuperacion()).expect(400);
      expect(await fallos(cuenta)).toBe(4);
      expect(await fallos(ajena)).toBe(0);
    });

    it('el freno de cinco fallos en 15 minutos es independiente y sus rechazos no cuentan', async function () {
      const cuenta = await enrolar(await crearCuenta());
      const token = await ingresar(cuenta);
      for (let intento = 0; intento < 5; intento += 1) {
        await conCodigo(token, generarCodigoRecuperacion()).expect(400);
        await adelantar(20);
      }
      await conCodigo(token, generarCodigoRecuperacion()).expect(429);
      expect(await fallos(cuenta)).toBe(5);
      await adelantar(QUINCE_MINUTOS);
      await usar(cuenta, generarCodigoRecuperacion(), 400);
      expect(await fallos(cuenta)).toBe(6);
    });

    it('esperar, entrar con otro factor, cambiar la contraseña o recibir códigos sin reautenticarse no borra los fallos', async function () {
      const cuenta = await enrolar(await crearCuenta());
      await fijarFallos(cuenta, 60);
      await adelantar(QUINCE_MINUTOS);
      expect(await fallos(cuenta)).toBe(60);

      await enIngreso('/totp/verificar', await ingresar(cuenta))
        .send({ codigo: totp(cuenta), aceptaciones: ACEPTACIONES_E2E })
        .expect(200);
      expect(await fallos(cuenta)).toBe(60);

      await peticionCentral(app, 'post', '/api/seguridad/restablecimiento')
        .send({ codigoEmpresa: empresa.codigo, correo: cuenta.correo })
        .expect(202);
      await app.get(TareasCuentasService).esperar();
      await peticionCentral(app, 'post', '/api/seguridad/restablecimiento/completar')
        .send({
          codigoEmpresa: empresa.codigo,
          token: enlaceRecibido(buzon, cuenta.correo).token,
          contrasena: CLAVE_NUEVA,
        })
        .expect(200);
      expect(await fallos(cuenta)).toBe(60);

      await poolPropietario().query('DELETE FROM mfa_totp_cuenta WHERE usuario_id = $1', [
        cuenta.id,
      ]);
      const entrada = await entrarCentral(app, empresa.codigo, cuenta.correo, CLAVE_NUEVA);
      const { token } = (entrada.body as { mfa: IngresoMfaPendiente }).mfa;
      const { respuesta } = await enrolarTotp(app, token);
      const recibidos = (respuesta.body as RespuestaAccesoMfa).codigosRecuperacion as string[];
      secretos.push(...recibidos);
      expect(recibidos).toHaveLength(10);
      expect(await fallos(cuenta)).toBe(60);
    });

    it('con 99 fallos un código válido sirve y reinicia el contador', async function () {
      const cuenta = await enrolar(await crearCuenta());
      await fijarFallos(cuenta, 99);
      reemplazoDe(await usar(cuenta, cuenta.codigos[0], 200));
      expect(await fallos(cuenta)).toBe(0);
      await usar(cuenta, generarCodigoRecuperacion(), 400);
      expect(await fallos(cuenta)).toBe(1);
    });

    it('un código válido cuya operación se deshace ni suma ni reinicia', async function () {
      const cuenta = await enrolar(await crearCuenta());
      await fijarFallos(cuenta, 99);
      await abrirSesiones(cuenta, 4);
      await usar(cuenta, cuenta.codigos[0], 409);
      expect(await fallos(cuenta)).toBe(99);
      expect(await conteo(cuenta)).toEqual({ usados: 0, vigentes: 10 });
    });

    it('el fallo 100 deshabilita solo los códigos, con la misma respuesta que un código equivocado', async function () {
      const cuenta = await enrolar(await crearCuenta());
      await fijarFallos(cuenta, 98);
      await usar(cuenta, generarCodigoRecuperacion(), 400);
      expect(await fallos(cuenta)).toBe(99);
      expect(await estadoDe(cuenta.sesion)).toMatchObject({
        codigosRecuperacionDisponibles: 10,
        codigosRecuperacionDeshabilitados: false,
      });
      await adelantar(20);
      const ultimo = await usar(cuenta, generarCodigoRecuperacion(), 400);
      expect(await fallos(cuenta)).toBe(100);
      await adelantar(QUINCE_MINUTOS);

      const equivocado = await usar(cuenta, generarCodigoRecuperacion(), 400);
      await adelantar(20);
      const correcto = await usar(cuenta, cuenta.codigos[0], 400);
      expect((correcto.body as { message: unknown }).message).toEqual(MENSAJE_CODIGO_MFA_INVALIDO);
      expect(correcto.body).toEqual(equivocado.body);
      expect(correcto.body).toEqual(ultimo.body);
      expect(await fallos(cuenta)).toBe(100);
      expect(await conteo(cuenta)).toEqual({ usados: 0, vigentes: 10 });
      expect(await estadoDe(cuenta.sesion)).toMatchObject({
        totp: true,
        codigosRecuperacionDisponibles: 0,
        codigosRecuperacionDeshabilitados: true,
      });

      const entrada = await enIngreso('/totp/verificar', await ingresar(cuenta))
        .send({ codigo: totp(cuenta), aceptaciones: ACEPTACIONES_E2E })
        .expect(200);
      expect(cookieDeSesionCentral(entrada)).not.toBeNull();
      expect(await fallos(cuenta)).toBe(100);
    });

    it('con los códigos deshabilitados la llave de acceso sigue sirviendo para entrar y para generar una lista nueva', async function () {
      const cuenta = await enrolar(await crearCuenta());
      const autenticador = new AutenticadorWebauthn(ORIGEN_CENTRAL_E2E, DOMINIO_E2E);
      const registro = await gestionar(
        cuenta.sesion,
        `${MFA}/passkeys/opciones-registro`,
        cuenta.codigos[0],
      ).expect(200);
      secretos.push((registro.body as { codigoReemplazo: string }).codigoReemplazo);
      const registrada = await peticionCentral(
        app,
        'post',
        `${MFA}/passkeys/registro`,
        cuenta.sesion,
      )
        .send({ respuesta: autenticador.registro(registro.body as OpcionesDesafio) })
        .expect(200);
      const sesion = {
        cookie: cookieDeSesionCentral(registrada) as string,
        codigoEmpresa: empresa.codigo,
      };
      await fijarFallos(cuenta, 100);

      const token = await ingresar(cuenta);
      const opciones = await enIngreso('/passkeys/opciones', token).expect(200);
      await enIngreso('/passkeys/verificar', token)
        .send({
          respuesta: autenticador.autenticacion(opciones.body as OpcionesDesafio),
          aceptaciones: ACEPTACIONES_E2E,
        })
        .expect(200);
      expect(await fallos(cuenta)).toBe(100);

      const desafio = await peticionCentral(
        app,
        'post',
        `${MFA}/reautenticacion/opciones`,
        sesion,
      ).expect(200);
      const regenerados = await regenerarCon(
        { ...cuenta, sesion },
        {
          tipo: 'passkey',
          respuesta: autenticador.autenticacion(desafio.body as OpcionesDesafio),
        },
      ).expect(200);
      secretos.push(...((regenerados.body as RespuestaAccesoMfa).codigosRecuperacion as string[]));
      expect(await fallos(cuenta)).toBe(0);
    });

    it('generar una lista nueva con otro factor válido reinicia el contador, y con uno inválido no', async function () {
      const cuenta = await enrolar(await crearCuenta());
      await fijarFallos(cuenta, 100);
      await regenerarCon(cuenta, { tipo: 'totp', codigo: 'abcdef' }).expect(400);
      expect(await fallos(cuenta)).toBe(100);
      await adelantar(20);

      const regenerados = await regenerarCon(cuenta, {
        tipo: 'totp',
        codigo: totp(cuenta),
      }).expect(200);
      const nuevos = (regenerados.body as RespuestaAccesoMfa).codigosRecuperacion as string[];
      secretos.push(...nuevos);
      expect(await fallos(cuenta)).toBe(0);
      await usar(cuenta, cuenta.codigos[0], 400);
      expect(await fallos(cuenta)).toBe(1);
      await adelantar(20);
      reemplazoDe(await usar(cuenta, nuevos[0], 200));
      expect(await fallos(cuenta)).toBe(0);
    });

    it('los fallos simultáneos no se pierden ni pasan de 100', async function () {
      const cuenta = await enrolar(await crearCuenta());
      const repositorio = app.get(MfaCuentaRepository);
      const quien = { empresaId: empresa.id, usuarioId: cuenta.id };
      await Promise.all(
        Array.from({ length: 40 }, function () {
          return repositorio.registrarFalloCodigo(quien);
        }),
      );
      expect(await fallos(cuenta)).toBe(40);
      await fijarFallos(cuenta, 95);
      await Promise.all(
        Array.from({ length: 20 }, function () {
          return repositorio.registrarFalloCodigo(quien);
        }),
      );
      expect(await fallos(cuenta)).toBe(100);
    });

    it('si el conjunto se deshabilita mientras se comprueba un código correcto, ese código no entra', async function () {
      const cuenta = await enrolar(await crearCuenta());
      await fijarFallos(cuenta, 99);
      const factores = app.get(FactoresMfaService);
      const reconocer = factores.reconocerCodigo.bind(factores);
      jest
        .spyOn(factores, 'reconocerCodigo')
        .mockImplementationOnce(async function (quien, codigo) {
          const reconocido = await reconocer(quien, codigo);
          expect(reconocido).not.toBeNull();
          await app.get(MfaCuentaRepository).registrarFalloCodigo(quien);
          return reconocido;
        });
      const respuesta = await usar(cuenta, cuenta.codigos[0], 400);
      expect(cookieDeSesionCentral(respuesta)).toBeNull();
      expect(await fallos(cuenta)).toBe(100);
      expect(await conteo(cuenta)).toEqual({ usados: 0, vigentes: 10 });
    });

    it('con 99 fallos, un código correcto y varios equivocados a la vez dejan un resultado coherente', async function () {
      const cuenta = await enrolar(await crearCuenta());
      await fijarFallos(cuenta, 99);
      const ingresos: string[] = [];
      for (let numero = 0; numero < 4; numero += 1) {
        ingresos.push(await ingresar(cuenta));
      }
      const [correcto, ...equivocados] = await Promise.all([
        conCodigo(ingresos[0], cuenta.codigos[0]),
        ...ingresos.slice(1).map(function (token) {
          return conCodigo(token, generarCodigoRecuperacion());
        }),
      ]);
      expect(estados(equivocados)).toEqual([400, 400, 400]);
      if (correcto.status === 200) {
        reemplazoDe(correcto);
        expect(await fallos(cuenta)).toBeLessThanOrEqual(3);
        expect(await conteo(cuenta)).toEqual({ usados: 1, vigentes: 10 });
      } else {
        expect(correcto.status).toBe(400);
        expect(await fallos(cuenta)).toBe(100);
        expect(await conteo(cuenta)).toEqual({ usados: 0, vigentes: 10 });
      }
    });

    it('sin otro factor no hay ruta alternativa que vuelva a habilitar los códigos', async function () {
      const cuenta = await enrolar(await crearCuenta());
      const original = await filas(cuenta);
      await fijarFallos(cuenta, 100);
      const [codigo] = cuenta.codigos;

      for (const ruta of [
        '/codigos-recuperacion',
        '/totp',
        '/totp/eliminar',
        '/passkeys/opciones-registro',
      ]) {
        await gestionar(cuenta.sesion, `${MFA}${ruta}`, codigo).expect(400);
        await adelantar(QUINCE_MINUTOS);
      }
      await gestionar(cuenta.sesion, '/api/seguridad/perfil/correo', codigo, {
        correoNuevo: `nuevo.${sufijo()}@prueba.co`,
        contrasena: CLAVE,
      }).expect(400);
      await adelantar(QUINCE_MINUTOS);
      await peticionCentral(app, 'post', `${MFA}/totp/confirmar`, cuenta.sesion)
        .send({ codigo: '123456' })
        .expect(409);
      await peticionCentral(app, 'post', `${MFA}/codigos-recuperacion`, cuenta.sesion)
        .send({})
        .expect(400);

      const token = await ingresar(cuenta);
      await enIngreso('/totp', token).expect(409);
      await enIngreso('/totp/confirmar', token)
        .send({ codigo: '123456', aceptaciones: ACEPTACIONES_E2E })
        .expect(409);
      await enIngreso('/passkeys/opciones-registro', token).expect(409);
      await conCodigo(token, codigo).expect(400);

      const servidor = app.getHttpServer();
      const host = hostDeEmpresa(empresa.codigo);
      const inicio = await request(servidor)
        .post('/api/seguridad/iniciar-sesion')
        .set('Host', host)
        .send({ telefono: cuenta.telefono, contrasena: CLAVE })
        .expect(200);
      expect(inicio.body).not.toHaveProperty('tokenAcceso');
      await adelantar(QUINCE_MINUTOS);
      await request(servidor)
        .post(`${MFA}/ingreso/recuperacion`)
        .set('Host', host)
        .set(ENCABEZADO_MFA, (inicio.body as { mfa: IngresoMfaPendiente }).mfa.token)
        .send({ codigo })
        .expect(400);

      expect(await fallos(cuenta)).toBe(100);
      expect(await filas(cuenta)).toEqual(original);
    });
  });

  describe('migración y reversión', function () {
    const MIGRACION = readFileSync(join(PRISMA, 'migrations', NOMBRE_MIGRACION, 'migration.sql'));
    const REVERSION = readFileSync(join(PRISMA, 'reversiones', `${NOMBRE_MIGRACION}.sql`));

    async function enTransaccionRevertida(operacion: (cliente: pg.PoolClient) => Promise<void>) {
      const cliente = await poolPropietario().connect();
      try {
        await cliente.query('BEGIN');
        await operacion(cliente);
      } finally {
        await cliente.query('ROLLBACK');
        cliente.release();
      }
    }

    async function restriccion(cliente: pg.PoolClient): Promise<string> {
      const { rows } = await cliente.query<{ definicion: string }>(
        `SELECT pg_get_constraintdef(oid) AS definicion FROM pg_constraint
         WHERE conname = 'mfa_codigos_recuperacion_cuenta_codigo_hash_check'`,
      );
      return rows[0].definicion;
    }

    it('la reversión se niega si hay códigos con el formato nuevo', async function () {
      await enrolar(await crearCuenta());
      await enTransaccionRevertida(async function (cliente) {
        await expect(cliente.query(REVERSION.toString())).rejects.toThrow(
          /Hay códigos de recuperación con el formato nuevo/,
        );
      });
    });

    it('sin ellos restaura la restricción y la migración se puede volver a aplicar sin tocar filas', async function () {
      await enTransaccionRevertida(async function (cliente) {
        await cliente.query(
          "DELETE FROM mfa_codigos_recuperacion_cuenta WHERE codigo_hash LIKE 'pbkdf2%'",
        );
        const vigente = await restriccion(cliente);
        const conteoDe = 'SELECT count(*)::int AS total FROM mfa_codigos_recuperacion_cuenta';
        const antes = await cliente.query<{ total: number }>(conteoDe);
        await cliente.query(REVERSION.toString());
        expect(await restriccion(cliente)).not.toContain('pbkdf2');
        await cliente.query(MIGRACION.toString());
        expect(await restriccion(cliente)).toBe(vigente);
        expect((await cliente.query<{ total: number }>(conteoDe)).rows).toEqual(antes.rows);
      });
    });

    it('el contador de D244 solo se puede revertir sin fallos registrados y vuelve a nacer en cero', async function () {
      const cuenta = await enrolar(await crearCuenta());
      const migracion = readFileSync(
        join(PRISMA, 'migrations', NOMBRE_MIGRACION_LIMITE, 'migration.sql'),
      ).toString();
      const reversion = readFileSync(
        join(PRISMA, 'reversiones', `${NOMBRE_MIGRACION_LIMITE}.sql`),
      ).toString();
      const fijar = 'UPDATE usuarios SET codigos_recuperacion_fallos = $2 WHERE id = $1';
      await enTransaccionRevertida(async function (cliente) {
        await cliente.query(fijar, [cuenta.id, 1]);
        await expect(cliente.query(reversion)).rejects.toThrow(/Hay fallos de códigos/);
      });
      await enTransaccionRevertida(async function (cliente) {
        await expect(cliente.query(fijar, [cuenta.id, 101])).rejects.toThrow(
          /usuarios_codigos_recuperacion_fallos_check/,
        );
      });
      await enTransaccionRevertida(async function (cliente) {
        await cliente.query('UPDATE usuarios SET codigos_recuperacion_fallos = 0');
        await cliente.query(reversion);
        await cliente.query(migracion);
        const { rows } = await cliente.query<{ maximo: number }>(
          'SELECT max(codigos_recuperacion_fallos) AS maximo FROM usuarios',
        );
        expect(rows).toEqual([{ maximo: 0 }]);
      });
    });
  });

  it('ningún registro de la API contiene un código de recuperación', function () {
    expect(secretos.length).toBeGreaterThan(50);
    expect(registros.length).toBeGreaterThan(0);
    const todo = registros.join('\n');
    expect(
      secretos.filter(function (codigo) {
        return todo.includes(codigo) || todo.includes(codigo.replaceAll('-', ''));
      }),
    ).toEqual([]);
  });
});
