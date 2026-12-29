import 'dotenv/config';
import { createHash, randomBytes } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import pg, { type DatabaseError } from 'pg';
import request from 'supertest';
import {
  PERMISOS_ROL_PREDETERMINADO,
  ROLES_PREDETERMINADOS,
  type UsuarioResumen,
} from '@almacenity/tipos';
import { hashearContrasena } from './../prisma/aprovisionamiento-operadores';
import { AppModule } from './../src/app.module';
import { BuzonLocalCorreo } from './../src/comun/correo/buzon-local-correo';
import { CORREO_TRANSACCIONAL } from './../src/comun/correo/correo-transaccional';
import { configurarAplicacion } from './../src/comun/configurar-aplicacion';
import { MOTIVO_RUTA_PUBLICA, PrismaService } from './../src/prisma/prisma.service';
import { NOMBRE_COOKIE_SEGURA } from './../src/plataforma/autenticacion/cookie-sesion';
import { ALMACEN_LIMITES_PLATAFORMA } from './../src/plataforma/limites/almacen-limites';
import { AlmacenLimitesMemoria } from './../src/plataforma/limites/almacen-limites-memoria';
import { codigoTotp, pasoDeTiempo } from './../src/plataforma/mfa/totp';
import { verificarContrasenaCuenta } from './../src/seguridad/contrasenas/contrasena-cuenta';
import { MENSAJE_INVITACION_ADMINISTRADOR_SOLICITADA } from './../src/seguridad/cuentas/mensajes-cuentas';
import { TareasCuentasService } from './../src/seguridad/cuentas/tareas-cuentas';
import { siguienteNumero } from './../src/ventas/numeracion';
import { borrarEmpresasDePrueba, registrarLimpiezaDeEmpresa } from './borrar-empresa-de-prueba';
import {
  cookieDeSesionCentral,
  datosActivacion,
  enlaceRecibido,
  enrolarTotp,
  entrarCentral,
  esperarMensaje,
  mensajesPara,
  peticionCentral,
  verificarRecuperacionSinApi,
  type EnlaceRecibido,
  type SesionCentral,
} from './cuentas-e2e';
import {
  HOST_PLATAFORMA_E2E,
  ORIGEN_CENTRAL_E2E,
  ORIGEN_PLATAFORMA_E2E,
  TEXTOS_LEGALES_E2E,
  hostDeEmpresa,
} from './dominio-e2e';
import { desactivarMfaAutomatico } from './mfa-automatico-e2e';
import { asignacionDeRol, clientePropietario, poolPropietario } from './propietario';

const FRASE = 'frase de acceso de alta de empresas e2e';
const CONTRASENA_DUENO = 'clave-dueno-alta-e2e';
const PRIVILEGIO_INSUFICIENTE = '42501';
const RESTRICCION = '23514';
const HORA_MS = 60 * 60_000;
const LIMITES: Record<string, string> = {
  ENLACES_EMISIONES_POR_IP: '8',
  ENLACES_EMISIONES_POR_EMPRESA: '3',
  ENLACES_EMISIONES_POR_CUENTA: '2',
  ENLACES_FALLOS_CONSUMO_POR_IP: '10',
};
const FUNCIONES = [
  { firma: 'crear_empresa(text,text,text,text)', rol: 'DATABASE_URL_PLATAFORMA' },
  {
    firma: 'invitar_primer_administrador(text,integer,text,text,text)',
    rol: 'DATABASE_URL_PLATAFORMA',
  },
];

interface EmpresaNueva {
  id: number;
  nombre: string;
  identificador: string;
  subdominio: string;
  codigoEmpresa: string | null;
}

interface FilaEnlace {
  id: number;
  usuarioId: number;
  correo: string;
  tokenHash: string;
  venceEn: Date;
  creadoEn: Date;
  usadoEn: Date | null;
  invalidadoEn: Date | null;
}

interface FilaCuenta {
  id: number;
  clase: string;
  rol: string;
  correo: string;
  telefono: string | null;
  activo: boolean;
  activadaEn: Date | null;
  verificado: Date | null;
  contrasenaHash: string | null;
}

function urlDe(variable: string): string {
  const url = process.env[variable];
  if (!url) {
    throw new Error(`Las pruebas e2e necesitan ${variable}. Ejecuta "npm run test:e2e".`);
  }
  return url;
}

function cookieDe(respuesta: request.Response): string {
  const cabecera = respuesta.headers['set-cookie'] as unknown as string[] | undefined;
  const linea = (cabecera ?? []).find(function (texto) {
    return texto.startsWith(`${NOMBRE_COOKIE_SEGURA}=`);
  }) as string;
  return linea.slice(NOMBRE_COOKIE_SEGURA.length + 1).split(';')[0];
}

function sha256(texto: string): string {
  return createHash('sha256').update(texto).digest('hex');
}

function sufijo(): string {
  return randomBytes(4).toString('hex');
}

function correoNuevo(): string {
  return `admin.${randomBytes(5).toString('hex')}@alta.prueba`;
}

async function conRol<T>(variable: string, operacion: (cliente: pg.Client) => Promise<T>) {
  const cliente = new pg.Client({ connectionString: urlDe(variable) });
  await cliente.connect();
  try {
    return await operacion(cliente);
  } finally {
    await cliente.end();
  }
}

async function codigoDeError(promesa: Promise<unknown>): Promise<string | undefined> {
  try {
    await promesa;
    return undefined;
  } catch (error) {
    return (error as DatabaseError).code ?? (error as Error).message;
  }
}

describe('Alta de empresas e invitación del primer Administrador por correo (e2e)', function () {
  let app: NestExpressApplication;
  let buzon: BuzonLocalCorreo;
  let reloj = Date.now();
  let hashFrase: string;
  let sesionAlta: string;
  let sesionSinPermiso: string;
  const creadas: number[] = [];
  const variablesPrevias: Record<string, string | undefined> = {};

  async function operador(permisos: string[]): Promise<string> {
    const correo = `alta.${randomBytes(6).toString('hex')}@prueba.co`;
    await poolPropietario().query(
      `INSERT INTO operadores_plataforma (nombre, correo, contrasena_hash, correo_verificado_en, permisos, actualizado_en)
       VALUES ('Operador alta', $1, $2, now(), $3::text[], now())`,
      [correo, hashFrase, permisos],
    );
    const inicio = await request(app.getHttpServer())
      .post('/api/plataforma/sesion/iniciar')
      .set('Host', HOST_PLATAFORMA_E2E)
      .set('Origin', ORIGEN_PLATAFORMA_E2E)
      .send({ correo, contrasena: FRASE })
      .expect(200);
    const previa = cookieDe(inicio);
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

  function plataforma(metodo: 'get' | 'post' | 'patch', ruta: string, sesion = sesionAlta) {
    return request(app.getHttpServer())
      [metodo](`/api/plataforma${ruta}`)
      .set('Host', HOST_PLATAFORMA_E2E)
      .set('Origin', ORIGEN_PLATAFORMA_E2E)
      .set('Cookie', `${NOMBRE_COOKIE_SEGURA}=${sesion}`);
  }

  async function crearEmpresa(datos: Record<string, unknown> = {}): Promise<EmpresaNueva> {
    const identificador = `alta-${sufijo()}`;
    const respuesta = await plataforma('post', '/empresas')
      .send({ nombre: 'Empresa de alta e2e', identificador, ...datos })
      .expect(201);
    const empresa = respuesta.body as EmpresaNueva;
    creadas.push(empresa.id);
    return empresa;
  }

  function invitar(empresaId: number, correo: string, sesion = sesionAlta) {
    return plataforma('post', `/empresas/${empresaId}/invitaciones`, sesion).send({
      nombre: 'Administradora invitada',
      correo,
    });
  }

  async function invitarYObtenerEnlace(empresaId: number, correo: string): Promise<EnlaceRecibido> {
    const previos = mensajesPara(buzon, correo).length;
    await invitar(empresaId, correo).expect(202);
    await esperarMensaje(buzon, correo, previos + 1);
    return enlaceRecibido(buzon, correo);
  }

  function activar(enlace: Pick<EnlaceRecibido, 'codigoEmpresa' | 'token'>, extra = {}) {
    return peticionCentral(app, 'post', '/api/seguridad/activacion').send({
      ...datosActivacion(enlace, CONTRASENA_DUENO, 'Dueña invitada'),
      ...extra,
    });
  }

  async function activarConMfa(enlace: EnlaceRecibido): Promise<SesionCentral> {
    const aceptada = await activar(enlace).expect(200);
    const pendiente = (aceptada.body as { mfa: { token: string; requiere: string } }).mfa;
    expect(pendiente.requiere).toBe('enrolamiento');
    const { respuesta } = await enrolarTotp(app, pendiente.token);
    return {
      cookie: cookieDeSesionCentral(respuesta) as string,
      codigoEmpresa: enlace.codigoEmpresa,
    };
  }

  async function enlacesDe(empresaId: number): Promise<FilaEnlace[]> {
    const { rows } = await poolPropietario().query<FilaEnlace>(
      `SELECT id, usuario_id AS "usuarioId", correo, token_hash AS "tokenHash", vence_en AS "venceEn",
              creado_en AS "creadoEn", usado_en AS "usadoEn", invalidado_en AS "invalidadoEn"
       FROM enlaces_cuenta WHERE empresa_id = $1 AND proposito = 'invitacion_primer_administrador'
       ORDER BY id`,
      [empresaId],
    );
    return rows;
  }

  async function cuentasDe(empresaId: number): Promise<FilaCuenta[]> {
    const { rows } = await poolPropietario().query<FilaCuenta>(
      `SELECT u.id, u.clase, r.rol_origen AS "rol", u.correo, u.telefono, u.activo,
              u.activada_en AS "activadaEn", u.correo_verificado_en AS "verificado",
              u.contrasena_hash AS "contrasenaHash"
       FROM usuarios u JOIN roles r ON r.id = u.rol_id
       WHERE u.empresa_id = $1 ORDER BY u.id`,
      [empresaId],
    );
    return rows;
  }

  async function aceptacionesDe(usuarioId: number) {
    const { rows } = await poolPropietario().query<{ finalidad: string; version: string }>(
      'SELECT a.finalidad::text AS finalidad, a.version FROM aceptaciones_cuenta a WHERE a.usuario_id = $1 ORDER BY a.finalidad',
      [usuarioId],
    );
    return rows;
  }

  beforeAll(async function () {
    desactivarMfaAutomatico();
    for (const [variable, valor] of Object.entries(LIMITES)) {
      variablesPrevias[variable] = process.env[variable];
      process.env[variable] = valor;
    }
    hashFrase = await hashearContrasena(FRASE);
    buzon = new BuzonLocalCorreo('test');
    const modulo = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(CORREO_TRANSACCIONAL)
      .useValue(buzon)
      .overrideProvider(ALMACEN_LIMITES_PLATAFORMA)
      .useValue(
        new AlmacenLimitesMemoria(function () {
          return reloj;
        }),
      )
      .compile();
    app = modulo.createNestApplication<NestExpressApplication>();
    configurarAplicacion(app);
    await app.init();
    sesionAlta = await operador(['plataforma.empresas.crear']);
    sesionSinPermiso = await operador(['plataforma.empresas.ver']);
    registrarLimpiezaDeEmpresa(
      'DELETE FROM codigos_verificacion_cuenta WHERE empresa_id = ANY($1::int[])',
    );
  });

  beforeEach(function () {
    reloj += 2 * HORA_MS;
  });

  afterAll(async function () {
    await borrarEmpresasDePrueba(creadas);
    await app.close();
    for (const [variable, valor] of Object.entries(variablesPrevias)) {
      if (valor === undefined) {
        delete process.env[variable];
      } else {
        process.env[variable] = valor;
      }
    }
  });

  describe('alta', function () {
    it('solo un operador con plataforma.empresas.crear crea empresas e invita', async function () {
      await plataforma('post', '/empresas', sesionSinPermiso)
        .send({ nombre: 'Sin permiso', identificador: `alta-${sufijo()}` })
        .expect(403);
      await invitar(1, correoNuevo(), sesionSinPermiso).expect(403);
      await request(app.getHttpServer())
        .post('/api/plataforma/empresas')
        .set('Host', HOST_PLATAFORMA_E2E)
        .set('Origin', ORIGEN_PLATAFORMA_E2E)
        .send({ nombre: 'Sin sesión', identificador: `alta-${sufijo()}` })
        .expect(401);
    });

    it('crea la empresa sin marca interna, con los cinco roles predeterminados y sus permisos', async function () {
      const empresa = await crearEmpresa({ nombre: '  Bodega Nueva  ' });
      expect(empresa).toEqual({
        id: expect.any(Number) as number,
        nombre: 'Bodega Nueva',
        identificador: empresa.identificador,
        subdominio: empresa.identificador,
        codigoEmpresa: empresa.identificador,
      });
      const { rows } = await poolPropietario().query<{
        interna: boolean;
        activa: boolean;
        subdominio: string;
      }>('SELECT interna, activa, subdominio FROM empresas WHERE id = $1', [empresa.id]);
      expect(rows).toEqual([{ interna: false, activa: true, subdominio: empresa.identificador }]);
      for (const rol of ROLES_PREDETERMINADOS) {
        const { rows: permisos } = await poolPropietario().query<{ permiso: string }>(
          `SELECT rp.permiso FROM rol_permisos rp JOIN roles r ON r.id = rp.rol_id
           WHERE r.empresa_id = $1 AND r.predeterminado AND r.rol_origen = $2 ORDER BY rp.permiso`,
          [empresa.id, rol],
        );
        expect(
          permisos.map(function (fila) {
            return fila.permiso;
          }),
        ).toEqual([...PERMISOS_ROL_PREDETERMINADO[rol]].sort());
      }
      const { rows: roles } = await poolPropietario().query<{ total: number }>(
        'SELECT count(*)::int AS total FROM roles WHERE empresa_id = $1',
        [empresa.id],
      );
      expect(roles[0].total).toBe(ROLES_PREDETERMINADOS.length);
      expect(await cuentasDe(empresa.id)).toEqual([]);
    });

    it('sus números de pedido y de factura empiezan en 1', async function () {
      const empresa = await crearEmpresa();
      const prisma = app.get(PrismaService);
      const numeros = await prisma.enEmpresaPublica(
        MOTIVO_RUTA_PUBLICA,
        empresa.id,
        async function (tx) {
          return [
            await siguienteNumero(tx, 'pedidos', empresa.id),
            await siguienteNumero(tx, 'facturas', empresa.id),
          ];
        },
      );
      expect(numeros).toEqual([1, 1]);
    });

    it('normaliza el identificador y acepta un subdominio distinto', async function () {
      const base = `alta-${sufijo()}`;
      const empresa = await crearEmpresa({
        identificador: `  ${base.toUpperCase()} `,
        subdominio: `${base}-web`,
      });
      expect(empresa.identificador).toBe(base);
      expect(empresa.subdominio).toBe(`${base}-web`);
      expect(empresa.codigoEmpresa).toBe(`${base}-web`);
      await request(app.getHttpServer())
        .get('/api/catalogo/categorias')
        .set('Host', hostDeEmpresa(`${base}-web`))
        .expect(200);
    });

    it('si el subdominio no sirve como código, el alta queda pendiente de la asignación del operador', async function () {
      const base = `alta-${sufijo()}`;
      const empresa = await crearEmpresa({
        identificador: base,
        subdominio: `${base}-${'s'.repeat(40)}`,
      });
      expect(empresa.codigoEmpresa).toBeNull();
      const asignada = await plataforma('patch', `/empresas/${empresa.id}/codigo`)
        .send({ codigo: `${base}-codigo` })
        .expect(200);
      expect(asignada.body).toEqual({
        id: empresa.id,
        codigoEmpresa: `${base}-codigo`,
        asignado: true,
      });
    });

    it('rechaza datos inválidos, reservados u ocupados sin crear nada', async function () {
      const { rows: antes } = await poolPropietario().query<{ total: number }>(
        'SELECT count(*)::int AS total FROM empresas',
      );
      for (const datos of [
        { identificador: 'admin' },
        { identificador: `alta-${sufijo()}`, subdominio: 'www' },
        { identificador: 'mal_guion' },
        { identificador: '-alta' },
      ]) {
        await plataforma('post', '/empresas')
          .send({ nombre: 'Inválida', ...datos })
          .expect(400);
      }
      await plataforma('post', '/empresas')
        .send({ nombre: 'Ocupada', identificador: 'principal' })
        .expect(409);
      await plataforma('post', '/empresas')
        .send({ nombre: 'Ocupada', identificador: `alta-${sufijo()}`, subdominio: 'principal' })
        .expect(409);
      await plataforma('post', '/empresas').send({ nombre: '   ', identificador: 'x' }).expect(400);
      await plataforma('post', '/empresas')
        .send({ nombre: 'Interna', identificador: `alta-${sufijo()}`, interna: true })
        .expect(400);
      const { rows: despues } = await poolPropietario().query<{ total: number }>(
        'SELECT count(*)::int AS total FROM empresas',
      );
      expect(despues[0].total).toBe(antes[0].total);
    });
  });

  describe('aislamiento', function () {
    it('la empresa nueva no ve las otras, las otras no la ven y la plataforma no lee sus datos', async function () {
      const nueva = await crearEmpresa();
      const otra = await crearEmpresa();
      const correoNueva = correoNuevo();
      const correoOtra = correoNuevo();
      const sesionNueva = await activarConMfa(await invitarYObtenerEnlace(nueva.id, correoNueva));
      const sesionOtra = await activarConMfa(await invitarYObtenerEnlace(otra.id, correoOtra));
      const [duenoNueva] = await cuentasDe(nueva.id);
      const [duenoOtra] = await cuentasDe(otra.id);

      const listaNueva = await peticionCentral(
        app,
        'get',
        '/api/seguridad/usuarios',
        sesionNueva,
      ).expect(200);
      expect(
        (listaNueva.body as UsuarioResumen[]).map(function (usuario) {
          return usuario.id;
        }),
      ).toEqual([duenoNueva.id]);
      const listaOtra = await peticionCentral(
        app,
        'get',
        '/api/seguridad/usuarios',
        sesionOtra,
      ).expect(200);
      expect(
        (listaOtra.body as UsuarioResumen[]).map(function (usuario) {
          return usuario.id;
        }),
      ).toEqual([duenoOtra.id]);

      await peticionCentral(app, 'get', '/api/seguridad/usuarios', {
        cookie: sesionNueva.cookie,
        codigoEmpresa: sesionOtra.codigoEmpresa,
      }).expect(401);
      await peticionCentral(app, 'get', '/api/seguridad/usuarios', {
        cookie: sesionNueva.cookie,
        codigoEmpresa: 'principal',
      }).expect(401);
      await entrarCentral(app, otra.codigoEmpresa as string, correoNueva, CONTRASENA_DUENO).expect(
        401,
      );
      await entrarCentral(app, 'principal', correoNueva, CONTRASENA_DUENO).expect(401);

      const enPrincipal = await app
        .get(PrismaService)
        .enEmpresaPublica(MOTIVO_RUTA_PUBLICA, 1, function (tx) {
          return tx.usuario.findMany({
            where: { id: { in: [duenoNueva.id, duenoOtra.id] } },
          });
        });
      expect(enPrincipal).toEqual([]);

      await conRol('DATABASE_URL_PLATAFORMA', async function (cliente) {
        for (const tabla of [
          'usuarios',
          'roles',
          'rol_permisos',
          'clientes',
          'productos',
          'enlaces_cuenta',
          'aceptaciones_cuenta',
        ]) {
          expect(await codigoDeError(cliente.query(`SELECT 1 FROM "${tabla}" LIMIT 1`))).toBe(
            PRIVILEGIO_INSUFICIENTE,
          );
        }
      });
    });
  });

  describe('invitación', function () {
    it('envía el enlace al correo, responde sin token, guarda solo su hash y crea la cuenta pendiente', async function () {
      const empresa = await crearEmpresa();
      const correo = correoNuevo();
      const respuesta = await invitar(empresa.id, correo.toUpperCase()).expect(202);
      await esperarMensaje(buzon, correo);
      const enlace = enlaceRecibido(buzon, correo);
      expect(enlace.url).toBe(
        `${ORIGEN_CENTRAL_E2E}/activar-cuenta?empresa=${empresa.codigoEmpresa}#${enlace.token}`,
      );
      expect(respuesta.body).toEqual({ mensaje: MENSAJE_INVITACION_ADMINISTRADOR_SOLICITADA });
      const [fila] = await enlacesDe(empresa.id);
      expect(fila.tokenHash).toBe(sha256(enlace.token));
      expect(fila.correo).toBe(correo);
      expect(fila.venceEn.getTime() - fila.creadoEn.getTime()).toBe(24 * HORA_MS);
      expect(JSON.stringify(fila)).not.toContain(enlace.token);
      expect(await cuentasDe(empresa.id)).toEqual([
        {
          id: fila.usuarioId,
          clase: 'dueno',
          rol: 'dueno',
          correo,
          telefono: null,
          activo: false,
          activadaEn: null,
          verificado: null,
          contrasenaHash: null,
        },
      ]);
    });

    it('consultar muestra los datos y los textos sin consumir el enlace', async function () {
      const empresa = await crearEmpresa();
      const correo = correoNuevo();
      const enlace = await invitarYObtenerEnlace(empresa.id, correo);
      const consulta = await peticionCentral(app, 'post', '/api/seguridad/activacion/consultar')
        .send({ codigoEmpresa: enlace.codigoEmpresa, token: enlace.token })
        .expect(200);
      expect(consulta.body).toEqual({
        identificadorEmpresa: empresa.identificador,
        nombre: 'Administradora invitada',
        correo,
        requiereMfa: true,
        textos: [
          {
            finalidad: 'terminos',
            version: TEXTOS_LEGALES_E2E.terminos,
            url: `${ORIGEN_CENTRAL_E2E}/textos-de-prueba/terminos`,
          },
          {
            finalidad: 'aviso_tratamiento',
            version: TEXTOS_LEGALES_E2E.avisoTratamiento,
            url: `${ORIGEN_CENTRAL_E2E}/textos-de-prueba/aviso`,
          },
        ],
      });
      const [fila] = await enlacesDe(empresa.id);
      expect(fila.usadoEn).toBeNull();
    });

    it('al aceptar verifica el correo y registra las aceptaciones, pero la cuenta solo se activa al configurar el MFA', async function () {
      const empresa = await crearEmpresa();
      const correo = correoNuevo();
      const enlace = await invitarYObtenerEnlace(empresa.id, correo);
      const aceptada = await activar(enlace).expect(200);
      const cuerpo = aceptada.body as {
        codigoEmpresa: string;
        mfa: { token: string; requiere: string };
      };
      expect(cuerpo.codigoEmpresa).toBe(empresa.codigoEmpresa);
      expect(cuerpo.mfa.requiere).toBe('enrolamiento');
      expect(cookieDeSesionCentral(aceptada)).toBeNull();

      const [pendiente] = await cuentasDe(empresa.id);
      expect(pendiente.activadaEn).toBeNull();
      expect(pendiente.activo).toBe(false);
      expect(pendiente.verificado).not.toBeNull();
      expect(pendiente.contrasenaHash).toMatch(/^\$argon2id\$/);
      await expect(
        verificarContrasenaCuenta(CONTRASENA_DUENO, pendiente.contrasenaHash),
      ).resolves.toMatchObject({ valida: true });
      expect(await aceptacionesDe(pendiente.id)).toEqual([
        { finalidad: 'terminos', version: TEXTOS_LEGALES_E2E.terminos },
        { finalidad: 'aviso_tratamiento', version: TEXTOS_LEGALES_E2E.avisoTratamiento },
      ]);
      expect((await enlacesDe(empresa.id))[0].usadoEn).not.toBeNull();

      const entrada = await entrarCentral(
        app,
        enlace.codigoEmpresa,
        correo,
        CONTRASENA_DUENO,
      ).expect(200);
      const ingreso = (entrada.body as { mfa: { token: string; requiere: string } }).mfa;
      expect(ingreso.requiere).toBe('enrolamiento');
      expect(cookieDeSesionCentral(entrada)).toBeNull();

      const { respuesta } = await enrolarTotp(app, ingreso.token);
      const sesion = {
        cookie: cookieDeSesionCentral(respuesta) as string,
        codigoEmpresa: enlace.codigoEmpresa,
      };
      const [activa] = await cuentasDe(empresa.id);
      expect(activa.activadaEn).not.toBeNull();
      expect(activa.activo).toBe(true);
      const perfil = await peticionCentral(app, 'get', '/api/seguridad/perfil', sesion).expect(200);
      expect([...(perfil.body as { permisos: string[] }).permisos].sort()).toEqual(
        [...PERMISOS_ROL_PREDETERMINADO.dueno].sort(),
      );
      expect(perfil.body).toMatchObject({ correoVerificado: true });

      await activar(enlace).expect(400);
      await invitar(empresa.id, correoNuevo()).expect(409);
    });

    it('activar con el enlace abre directamente el enrolamiento y luego la sesión', async function () {
      const empresa = await crearEmpresa();
      const sesion = await activarConMfa(await invitarYObtenerEnlace(empresa.id, correoNuevo()));
      await peticionCentral(app, 'get', '/api/seguridad/perfil', sesion).expect(200);
      const [cuenta] = await cuentasDe(empresa.id);
      expect(cuenta.activadaEn).not.toBeNull();
    });

    it('tres activaciones simultáneas: solo una consume el enlace', async function () {
      const empresa = await crearEmpresa();
      const enlace = await invitarYObtenerEnlace(empresa.id, correoNuevo());
      const respuestas = await Promise.all([activar(enlace), activar(enlace), activar(enlace)]);
      expect(
        respuestas
          .map(function (respuesta) {
            return respuesta.status;
          })
          .sort(),
      ).toEqual([200, 400, 400]);
      const cuentas = await cuentasDe(empresa.id);
      expect(cuentas).toHaveLength(1);
      expect(await aceptacionesDe(cuentas[0].id)).toHaveLength(2);
    });

    it('reenviar invalida el enlace anterior y puede corregir el correo de la cuenta pendiente', async function () {
      const empresa = await crearEmpresa();
      const primero = correoNuevo();
      const corregido = correoNuevo();
      const anterior = await invitarYObtenerEnlace(empresa.id, primero);
      const nuevo = await invitarYObtenerEnlace(empresa.id, corregido);
      const filas = await enlacesDe(empresa.id);
      expect(filas).toHaveLength(2);
      expect(filas[0].invalidadoEn).not.toBeNull();
      expect(filas[1].invalidadoEn).toBeNull();
      expect(filas[0].usuarioId).toBe(filas[1].usuarioId);
      const cuentas = await cuentasDe(empresa.id);
      expect(cuentas).toHaveLength(1);
      expect(cuentas[0].correo).toBe(corregido);
      await activar(anterior).expect(400);
      await activar(nuevo).expect(200);
    });

    it('otra empresa, un token inventado, malformado o vencido responden el mismo error y no consumen nada', async function () {
      const empresa = await crearEmpresa();
      const otra = await crearEmpresa();
      const enlace = await invitarYObtenerEnlace(empresa.id, correoNuevo());
      const respuestas = [
        await activar({ ...enlace, codigoEmpresa: otra.codigoEmpresa as string }).expect(400),
        await activar({ ...enlace, codigoEmpresa: 'principal' }).expect(400),
        await activar({ ...enlace, codigoEmpresa: 'no-existe-e2e' }).expect(400),
        await activar({ ...enlace, token: randomBytes(32).toString('base64url') }).expect(400),
        await activar({ ...enlace, token: 'no-es-un-token' }).expect(400),
      ];
      const mensajes = respuestas.map(function (respuesta) {
        return (respuesta.body as { message: string }).message;
      });
      expect(new Set(mensajes).size).toBe(1);
      expect(JSON.stringify(mensajes)).not.toContain(enlace.token);
      const [fila] = await enlacesDe(empresa.id);
      expect(fila.usadoEn).toBeNull();
      expect((await cuentasDe(empresa.id))[0].activadaEn).toBeNull();
      expect(await cuentasDe(otra.id)).toEqual([]);

      const vencido = randomBytes(32).toString('base64url');
      await poolPropietario().query(
        'UPDATE enlaces_cuenta SET invalidado_en = now() WHERE id = $1',
        [fila.id],
      );
      await poolPropietario().query(
        `INSERT INTO enlaces_cuenta (empresa_id, usuario_id, proposito, correo, token_hash, creado_en, vence_en)
         VALUES ($1, $2, 'invitacion_primer_administrador', $3, $4, now() - interval '25 hours',
                 now() - interval '1 hour')`,
        [empresa.id, fila.usuarioId, fila.correo, sha256(vencido)],
      );
      const respuestaVencida = await activar({ ...enlace, token: vencido }).expect(400);
      expect((respuestaVencida.body as { message: string }).message).toBe(mensajes[0]);
      const [cuenta] = await cuentasDe(empresa.id);
      expect(cuenta.contrasenaHash).toBeNull();
      expect(cuenta.verificado).toBeNull();
    });

    it('rechaza datos extra, aceptaciones de otra versión o ausentes sin consumir el enlace', async function () {
      const empresa = await crearEmpresa();
      const enlace = await invitarYObtenerEnlace(empresa.id, correoNuevo());
      for (const extra of [{ empresaId: 1 }, { rolId: 1 }, { clase: 'desarrollador' }]) {
        await activar(enlace, extra).expect(400);
      }
      await activar(enlace, { aceptaciones: { terminos: TEXTOS_LEGALES_E2E.terminos } }).expect(
        400,
      );
      await activar(enlace, {
        aceptaciones: { terminos: 'version-vieja', avisoTratamiento: 'version-vieja' },
      }).expect(409);
      expect((await enlacesDe(empresa.id))[0].usadoEn).toBeNull();
      await activar(enlace).expect(200);
      const cuentas = await cuentasDe(empresa.id);
      expect(cuentas).toEqual([
        expect.objectContaining({ clase: 'dueno', rol: 'dueno' }) as FilaCuenta,
      ]);
    });

    it('fuera del origen central la activación no está disponible', async function () {
      const empresa = await crearEmpresa();
      const enlace = await invitarYObtenerEnlace(empresa.id, correoNuevo());
      const enSubdominio = await request(app.getHttpServer())
        .post('/api/seguridad/activacion')
        .set('Host', hostDeEmpresa(empresa.subdominio))
        .send(datosActivacion(enlace, CONTRASENA_DUENO));
      expect(enSubdominio.status).toBeGreaterThanOrEqual(400);
      await peticionCentral(app, 'post', '/api/seguridad/activacion')
        .set('Origin', 'https://otro.prueba')
        .send(datosActivacion(enlace, CONTRASENA_DUENO))
        .expect(403);
      expect((await enlacesDe(empresa.id))[0].usadoEn).toBeNull();
    });

    it('no se invita en la empresa interna, en una inexistente ni con datos inválidos', async function () {
      await invitar(1, correoNuevo()).expect(409);
      await invitar(2_000_000_000, correoNuevo()).expect(404);
      const empresa = await crearEmpresa();
      await invitar(empresa.id, 'no-es-correo').expect(400);
      await plataforma('post', `/empresas/${empresa.id}/invitaciones`)
        .send({ nombre: 'X', correo: correoNuevo(), empresaId: 1 })
        .expect(400);
      await plataforma('post', `/empresas/${empresa.id}/invitaciones`)
        .send({ correo: correoNuevo(), telefono: '3001234567' })
        .expect(400);
      expect(await enlacesDe(empresa.id)).toEqual([]);
      expect(await cuentasDe(empresa.id)).toEqual([]);
    });

    it('no invita a una dirección en uso en esa empresa, sin revelarlo, y sí a la de otra (D246, D247)', async function () {
      const empresa = await crearEmpresa();
      const otra = await crearEmpresa();
      const correo = correoNuevo();
      const { id } = await clientePropietario().usuario.create({
        data: {
          nombre: 'Encargada ficticia',
          correo: correoNuevo(),
          contrasenaHash: 'sin-uso',
          ...(await asignacionDeRol('encargada', empresa.id)),
        },
      });
      const tx = await poolPropietario().connect();
      try {
        await tx.query('BEGIN');
        await verificarRecuperacionSinApi(tx, empresa.id, id, correo);
        await tx.query('COMMIT');
      } finally {
        tx.release();
      }
      const conOcupado = await invitar(empresa.id, correo).expect(202);
      const conLibre = await invitar(otra.id, correo).expect(202);
      expect(conOcupado.text).toBe(conLibre.text);
      expect(await enlacesDe(empresa.id)).toEqual([]);
      await app.get(TareasCuentasService).esperar();
      expect(mensajesPara(buzon, correo)).toHaveLength(1);
      expect(enlaceRecibido(buzon, correo).codigoEmpresa).toBe(otra.codigoEmpresa);
    });

    it('una empresa sin código de empresa no recibe invitaciones', async function () {
      const base = `alta-${sufijo()}`;
      const empresa = await crearEmpresa({
        identificador: base,
        subdominio: `${base}-${'s'.repeat(40)}`,
      });
      expect(empresa.codigoEmpresa).toBeNull();
      await invitar(empresa.id, correoNuevo()).expect(409);
      expect(await cuentasDe(empresa.id)).toEqual([]);
    });

    it('el token, el enlace y la contraseña no aparecen en los logs', async function () {
      const escrito: string[] = [];
      const salida = jest.spyOn(process.stdout, 'write').mockImplementation(function (texto) {
        escrito.push(String(texto));
        return true;
      });
      const errores = jest.spyOn(process.stderr, 'write').mockImplementation(function (texto) {
        escrito.push(String(texto));
        return true;
      });
      let enlace: EnlaceRecibido;
      try {
        const empresa = await crearEmpresa();
        enlace = await invitarYObtenerEnlace(empresa.id, correoNuevo());
        await activar({ ...enlace, token: randomBytes(32).toString('base64url') }).expect(400);
        await activar(enlace).expect(200);
      } finally {
        salida.mockRestore();
        errores.mockRestore();
      }
      expect(escrito.join('')).not.toContain(enlace.token);
      expect(escrito.join('')).not.toContain(CONTRASENA_DUENO);
    });
  });

  describe('límites', function () {
    it('la emisión se limita por cuenta, por empresa y por IP', async function () {
      const empresa = await crearEmpresa();
      const correo = correoNuevo();
      await invitar(empresa.id, correo).expect(202);
      await invitar(empresa.id, correo).expect(202);
      await invitar(empresa.id, correo).expect(429);

      reloj += 2 * HORA_MS;
      const otraEmpresa = await crearEmpresa();
      for (let intento = 0; intento < 3; intento += 1) {
        await invitar(otraEmpresa.id, correoNuevo()).expect(202);
      }
      await invitar(otraEmpresa.id, correoNuevo()).expect(429);

      reloj += 2 * HORA_MS;
      const varias = [
        await crearEmpresa(),
        await crearEmpresa(),
        await crearEmpresa(),
        await crearEmpresa(),
      ];
      for (const destino of varias) {
        await invitar(destino.id, correoNuevo()).expect(202);
        await invitar(destino.id, correoNuevo()).expect(202);
      }
      await invitar((await crearEmpresa()).id, correoNuevo()).expect(429);
    });

    it('los fallos al consumir se limitan por IP y no por empresa, sin consumir el enlace (D224)', async function () {
      const empresa = await crearEmpresa();
      const enlace = await invitarYObtenerEnlace(empresa.id, correoNuevo());
      const otras = [await crearEmpresa(), await crearEmpresa(), await crearEmpresa()];
      let fallos = 0;
      for (const otra of otras) {
        for (let intento = 0; intento < 4 && fallos < 10; intento += 1) {
          await activar({
            codigoEmpresa: otra.codigoEmpresa as string,
            token: randomBytes(32).toString('base64url'),
          }).expect(400);
          fallos += 1;
        }
      }
      expect(fallos).toBe(10);
      await activar(enlace).expect(429);
      expect((await enlacesDe(empresa.id))[0].usadoEn).toBeNull();

      reloj += 2 * HORA_MS;
      await activar(enlace).expect(200);
    });
  });

  describe('base de datos', function () {
    it('el rol de la API y el de plataforma no leen ni escriben la tabla histórica de invitaciones', async function () {
      for (const variable of ['DATABASE_URL', 'DATABASE_URL_PLATAFORMA']) {
        await conRol(variable, async function (cliente) {
          expect(await codigoDeError(cliente.query('SELECT 1 FROM invitaciones_dueno'))).toBe(
            PRIVILEGIO_INSUFICIENTE,
          );
        });
      }
    });

    it('la API no crea empresas ni invita, y las funciones de la invitación por teléfono ya no existen', async function () {
      await conRol('DATABASE_URL', async function (cliente) {
        expect(
          await codigoDeError(
            cliente.query("SELECT * FROM crear_empresa('x', 'Empresa', 'api-alta', 'api-alta')"),
          ),
        ).toBe(PRIVILEGIO_INSUFICIENTE);
        expect(
          await codigoDeError(
            cliente.query(
              "SELECT * FROM invitar_primer_administrador('x', 1, 'Nombre', 'a@b.co', 'x')",
            ),
          ),
        ).toBe(PRIVILEGIO_INSUFICIENTE);
        expect(
          await codigoDeError(
            cliente.query(
              "INSERT INTO empresas (nombre, identificador, actualizado_en) VALUES ('x', 'api-alta', now())",
            ),
          ),
        ).toBe(PRIVILEGIO_INSUFICIENTE);
      });
      const { rows } = await poolPropietario().query<{ total: number }>(
        `SELECT count(*)::int AS total FROM pg_proc
         WHERE proname IN ('emitir_invitacion_dueno', 'aceptar_invitacion_dueno')`,
      );
      expect(rows[0].total).toBe(0);
    });

    it('la función rechaza sesiones inexistentes sin crear nada', async function () {
      const empresa = await crearEmpresa();
      await conRol('DATABASE_URL_PLATAFORMA', async function (cliente) {
        const { rows: creada } = await cliente.query<{ resultado: string | null }>(
          "SELECT resultado FROM crear_empresa($1, 'Sin sesión', 'alta-sin-sesion', 'alta-sin-sesion')",
          [sha256('sesion-inexistente')],
        );
        expect(creada).toEqual([]);
        const { rows: emitida } = await cliente.query<{ resultado: string | null }>(
          "SELECT resultado FROM invitar_primer_administrador($1, $2, 'Nombre', 'a@b.co', $3)",
          [sha256('sesion-inexistente'), empresa.id, sha256('token')],
        );
        expect(emitida).toEqual([]);
      });
      const { rows } = await poolPropietario().query(
        "SELECT 1 FROM empresas WHERE identificador = 'alta-sin-sesion'",
      );
      expect(rows).toEqual([]);
      expect(await cuentasDe(empresa.id)).toEqual([]);
    });

    it('una cuenta pendiente no se activa sin correo verificado y aceptaciones, ni nace con contraseña', async function () {
      const empresa = await crearEmpresa();
      await invitarYObtenerEnlace(empresa.id, correoNuevo());
      const [cuenta] = await cuentasDe(empresa.id);
      expect(
        await codigoDeError(
          poolPropietario().query(
            "UPDATE usuarios SET contrasena_hash = 'x', activada_en = now(), activo = true WHERE id = $1",
            [cuenta.id],
          ),
        ),
      ).toBe(RESTRICCION);
      expect(
        await codigoDeError(
          poolPropietario().query('UPDATE usuarios SET activo = true WHERE id = $1', [cuenta.id]),
        ),
      ).toBe(RESTRICCION);
      const { rows: rol } = await poolPropietario().query<{ id: number }>(
        "SELECT id FROM roles WHERE empresa_id = $1 AND rol_origen = 'empleado' AND predeterminado",
        [empresa.id],
      );
      expect(
        await codigoDeError(
          poolPropietario().query(
            `INSERT INTO usuarios (empresa_id, nombre, correo, contrasena_hash, clase, rol_id, activo, activada_en, actualizado_en)
             VALUES ($1, 'Con clave', $2, 'x', 'empleado', $3, false, NULL, now())`,
            [empresa.id, correoNuevo(), rol[0].id],
          ),
        ),
      ).toBe(RESTRICCION);
    });

    it('las aceptaciones no se modifican y la activación no se repite ni se deshace', async function () {
      const empresa = await crearEmpresa();
      await activarConMfa(await invitarYObtenerEnlace(empresa.id, correoNuevo()));
      const [cuenta] = await cuentasDe(empresa.id);
      expect(
        await codigoDeError(
          poolPropietario().query(
            "UPDATE aceptaciones_cuenta SET version = 'otra' WHERE usuario_id = $1",
            [cuenta.id],
          ),
        ),
      ).toBe(RESTRICCION);
      for (const sentencia of [
        'UPDATE usuarios SET activada_en = NULL WHERE id = $1',
        "UPDATE usuarios SET activada_en = activada_en + interval '1 minute' WHERE id = $1",
      ]) {
        expect(await codigoDeError(poolPropietario().query(sentencia, [cuenta.id]))).toBe(
          RESTRICCION,
        );
      }
    });

    it('propiedades de las funciones: propietario, search_path, SECURITY DEFINER y EXECUTE sin PUBLIC', async function () {
      const { rows: propietario } = await poolPropietario().query<{ rol: string }>(
        'SELECT current_user AS rol',
      );
      for (const funcion of FUNCIONES) {
        const { rows } = await poolPropietario().query<{
          propietario: string;
          definer: boolean;
          configuracion: string[];
          publico: boolean;
        }>(
          `SELECT pg_get_userbyid(p.proowner) AS propietario, p.prosecdef AS definer,
                  p.proconfig AS configuracion,
                  has_function_privilege('public', p.oid, 'EXECUTE') AS publico
           FROM pg_proc p WHERE p.oid = $1::regprocedure`,
          [funcion.firma],
        );
        expect(rows).toEqual([
          {
            propietario: propietario[0].rol,
            definer: true,
            configuracion: ['search_path=pg_catalog, pg_temp'],
            publico: false,
          },
        ]);
        const { rows: concedidos } = await poolPropietario().query<{ rol: string }>(
          `SELECT DISTINCT a.grantee::regrole::text AS rol
           FROM pg_proc p CROSS JOIN LATERAL aclexplode(p.proacl) a
           WHERE p.oid = $1::regprocedure AND a.grantee <> p.proowner AND a.privilege_type = 'EXECUTE'`,
          [funcion.firma],
        );
        const rolEsperado = await conRol(funcion.rol, async function (cliente) {
          const { rows: actual } = await cliente.query<{ rol: string }>(
            'SELECT current_user AS rol',
          );
          return actual[0].rol;
        });
        expect(
          concedidos.map(function (fila) {
            return fila.rol.replace(/"/g, '');
          }),
        ).toEqual([rolEsperado]);
      }
    });
  });
});
