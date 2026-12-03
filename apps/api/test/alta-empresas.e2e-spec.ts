import 'dotenv/config';
import { createHash, randomBytes } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import pg, { type DatabaseError } from 'pg';
import request from 'supertest';
import {
  PERMISOS_ROL_PREDETERMINADO,
  ROLES_PREDETERMINADOS,
  type RespuestaInicioSesion,
  type UsuarioResumen,
} from '@almacenity/tipos';
import { hashearContrasena } from './../prisma/aprovisionamiento-operadores';
import { AppModule } from './../src/app.module';
import { configurarAplicacion } from './../src/comun/configurar-aplicacion';
import { MOTIVO_RUTA_PUBLICA, PrismaService } from './../src/prisma/prisma.service';
import { NOMBRE_COOKIE_SEGURA } from './../src/plataforma/autenticacion/cookie-sesion';
import {
  CANAL_INVITACIONES,
  CanalInvitacionesSimulado,
} from './../src/plataforma/invitaciones/canal-invitaciones';
import { ALMACEN_LIMITES_PLATAFORMA } from './../src/plataforma/limites/almacen-limites';
import { AlmacenLimitesMemoria } from './../src/plataforma/limites/almacen-limites-memoria';
import { codigoTotp, pasoDeTiempo } from './../src/plataforma/mfa/totp';
import { siguienteNumero } from './../src/ventas/numeracion';
import { borrarEmpresasDePrueba } from './borrar-empresa-de-prueba';
import { HOST_PLATAFORMA_E2E, ORIGEN_PLATAFORMA_E2E, hostDeEmpresa } from './dominio-e2e';
import { poolPropietario } from './propietario';

const FRASE = 'frase de acceso de alta de empresas e2e';
const CONTRASENA_DUENO = 'clave-dueno-alta-e2e';
const PRIVILEGIO_INSUFICIENTE = '42501';
const HORA_MS = 60 * 60_000;
const LIMITES: Record<string, string> = {
  INVITACIONES_EMISIONES_POR_IP: '8',
  INVITACIONES_EMISIONES_POR_EMPRESA: '3',
  INVITACIONES_EMISIONES_POR_TELEFONO: '3',
  INVITACIONES_FALLOS_ACEPTACION_POR_IP: '12',
  INVITACIONES_FALLOS_ACEPTACION_POR_EMPRESA: '6',
  INVITACIONES_FALLOS_ACEPTACION_POR_TELEFONO: '4',
  INVITACIONES_FALLOS_ACEPTACION_POR_INVITACION: '3',
};
const FUNCIONES = [
  { firma: 'crear_empresa(text,text,text,text)', rol: 'DATABASE_URL_PLATAFORMA' },
  { firma: 'emitir_invitacion_dueno(text,integer,text,text)', rol: 'DATABASE_URL_PLATAFORMA' },
  { firma: 'aceptar_invitacion_dueno(text,integer,text,text,text)', rol: 'DATABASE_URL' },
];

interface EmpresaNueva {
  id: number;
  nombre: string;
  identificador: string;
  subdominio: string;
  codigoEmpresa: string | null;
}

interface FilaInvitacion {
  id: number;
  telefono: string;
  tokenHash: string;
  venceEn: Date;
  creadoEn: Date;
  usadaEn: Date | null;
  revocadaEn: Date | null;
  usuarioId: number | null;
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

function telefonoNuevo(): string {
  return `39902${String(Math.floor(Math.random() * 100_000)).padStart(5, '0')}`;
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

describe('Alta de empresas e invitación del primer dueño (e2e)', function () {
  let app: NestExpressApplication;
  let canal: CanalInvitacionesSimulado;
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

  function invitar(empresaId: number, telefono: string, sesion = sesionAlta) {
    return plataforma('post', `/empresas/${empresaId}/invitaciones`, sesion).send({ telefono });
  }

  async function invitarYObtenerToken(empresaId: number, telefono: string): Promise<string> {
    await invitar(empresaId, telefono).expect(201);
    const enviada = canal.enviadas[canal.enviadas.length - 1];
    expect(enviada.telefono).toBe(telefono);
    return enviada.enlace.split('#')[1];
  }

  function aceptar(subdominio: string, cuerpo: Record<string, unknown>) {
    return request(app.getHttpServer())
      .post('/api/seguridad/invitaciones/aceptar')
      .set('Host', hostDeEmpresa(subdominio))
      .send(cuerpo);
  }

  function datosAceptacion(token: string, telefono: string) {
    return { token, telefono, nombre: 'Dueña invitada', contrasena: CONTRASENA_DUENO };
  }

  async function iniciarSesion(subdominio: string, telefono: string, estado = 200) {
    const respuesta = await request(app.getHttpServer())
      .post('/api/seguridad/iniciar-sesion')
      .set('Host', hostDeEmpresa(subdominio))
      .send({ telefono, contrasena: CONTRASENA_DUENO })
      .expect(estado);
    return (respuesta.body as RespuestaInicioSesion).tokenAcceso;
  }

  async function invitaciones(empresaId: number): Promise<FilaInvitacion[]> {
    const { rows } = await poolPropietario().query<FilaInvitacion>(
      `SELECT id, telefono, token_hash AS "tokenHash", vence_en AS "venceEn", creado_en AS "creadoEn",
              usada_en AS "usadaEn", revocada_en AS "revocadaEn", usuario_id AS "usuarioId"
       FROM invitaciones_dueno WHERE empresa_id = $1 ORDER BY id`,
      [empresaId],
    );
    return rows;
  }

  async function usuariosDe(empresaId: number) {
    const { rows } = await poolPropietario().query<{ id: number; clase: string; rol: string }>(
      `SELECT u.id, u.clase, r.rol_origen AS "rol" FROM usuarios u JOIN roles r ON r.id = u.rol_id
       WHERE u.empresa_id = $1 ORDER BY u.id`,
      [empresaId],
    );
    return rows;
  }

  beforeAll(async function () {
    for (const [variable, valor] of Object.entries(LIMITES)) {
      variablesPrevias[variable] = process.env[variable];
      process.env[variable] = valor;
    }
    hashFrase = await hashearContrasena(FRASE);
    canal = new CanalInvitacionesSimulado();
    const modulo = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(CANAL_INVITACIONES)
      .useValue(canal)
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
      await invitar(1, telefonoNuevo(), sesionSinPermiso).expect(403);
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
      expect(await usuariosDe(empresa.id)).toEqual([]);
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
      const telefonoNueva = telefonoNuevo();
      const telefonoOtra = telefonoNuevo();
      await aceptar(
        nueva.subdominio,
        datosAceptacion(await invitarYObtenerToken(nueva.id, telefonoNueva), telefonoNueva),
      ).expect(204);
      await aceptar(
        otra.subdominio,
        datosAceptacion(await invitarYObtenerToken(otra.id, telefonoOtra), telefonoOtra),
      ).expect(204);
      const tokenNueva = await iniciarSesion(nueva.subdominio, telefonoNueva);
      const tokenOtra = await iniciarSesion(otra.subdominio, telefonoOtra);
      const [duenoNueva] = await usuariosDe(nueva.id);
      const [duenoOtra] = await usuariosDe(otra.id);

      const listaNueva = await request(app.getHttpServer())
        .get('/api/seguridad/usuarios')
        .set('Host', hostDeEmpresa(nueva.subdominio))
        .set('Authorization', `Bearer ${tokenNueva}`)
        .expect(200);
      expect(
        (listaNueva.body as UsuarioResumen[]).map(function (usuario) {
          return usuario.id;
        }),
      ).toEqual([duenoNueva.id]);
      const listaOtra = await request(app.getHttpServer())
        .get('/api/seguridad/usuarios')
        .set('Host', hostDeEmpresa(otra.subdominio))
        .set('Authorization', `Bearer ${tokenOtra}`)
        .expect(200);
      expect(
        (listaOtra.body as UsuarioResumen[]).map(function (usuario) {
          return usuario.id;
        }),
      ).toEqual([duenoOtra.id]);

      await request(app.getHttpServer())
        .get('/api/seguridad/usuarios')
        .set('Host', hostDeEmpresa('principal'))
        .set('Authorization', `Bearer ${tokenNueva}`)
        .expect(401);
      await request(app.getHttpServer())
        .get('/api/seguridad/usuarios')
        .set('Host', hostDeEmpresa(nueva.subdominio))
        .set('Authorization', `Bearer ${tokenOtra}`)
        .expect(401);
      await iniciarSesion('principal', telefonoNueva, 401);

      const enPrincipal = await app
        .get(PrismaService)
        .enEmpresaPublica(MOTIVO_RUTA_PUBLICA, 1, function (tx) {
          return tx.usuario.findMany({
            where: { id: { in: [duenoNueva.id, duenoOtra.id] } },
          });
        });
      expect(enPrincipal).toEqual([]);

      await conRol('DATABASE_URL_PLATAFORMA', async function (cliente) {
        for (const tabla of ['usuarios', 'roles', 'rol_permisos', 'clientes', 'productos']) {
          expect(await codigoDeError(cliente.query(`SELECT 1 FROM "${tabla}" LIMIT 1`))).toBe(
            PRIVILEGIO_INSUFICIENTE,
          );
        }
      });
    });
  });

  describe('invitación', function () {
    it('envía el enlace por el canal, responde sin token y guarda solo su hash', async function () {
      const empresa = await crearEmpresa();
      const telefono = telefonoNuevo();
      const antes = Date.now();
      const respuesta = await invitar(empresa.id, telefono).expect(201);
      const enviada = canal.enviadas[canal.enviadas.length - 1];
      const token = enviada.enlace.split('#')[1];
      expect(enviada.enlace).toBe(
        `https://${empresa.subdominio}.almacenity.prueba/invitacion#${token}`,
      );
      expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
      expect(Object.keys(respuesta.body as object).sort()).toEqual(['empresaId', 'venceEn']);
      expect(respuesta.text).not.toContain(token);
      const venceEn = new Date((respuesta.body as { venceEn: string }).venceEn).getTime();
      expect(venceEn).toBeGreaterThanOrEqual(antes + 24 * HORA_MS - 60_000);
      expect(venceEn).toBeLessThanOrEqual(Date.now() + 24 * HORA_MS + 60_000);
      const [fila] = await invitaciones(empresa.id);
      expect(fila.tokenHash).toBe(sha256(token));
      expect(fila.venceEn.getTime() - fila.creadoEn.getTime()).toBe(24 * HORA_MS);
      expect(JSON.stringify(fila)).not.toContain(token);
    });

    it('al aceptar crea al primer dueño con el rol Dueño predeterminado y consume la invitación', async function () {
      const empresa = await crearEmpresa();
      const telefono = telefonoNuevo();
      const token = await invitarYObtenerToken(empresa.id, telefono);
      await aceptar(empresa.subdominio, datosAceptacion(token, telefono)).expect(204);
      const usuarios = await usuariosDe(empresa.id);
      expect(usuarios).toEqual([
        { id: expect.any(Number) as number, clase: 'dueno', rol: 'dueno' },
      ]);
      const [fila] = await invitaciones(empresa.id);
      expect(fila.usadaEn).not.toBeNull();
      expect(fila.usuarioId).toBe(usuarios[0].id);
      const { rows } = await poolPropietario().query<{ contrasenaHash: string }>(
        'SELECT contrasena_hash AS "contrasenaHash" FROM usuarios WHERE id = $1',
        [usuarios[0].id],
      );
      expect(rows[0].contrasenaHash).toMatch(/^\$2[aby]\$10\$/);
      expect(rows[0].contrasenaHash).not.toContain(CONTRASENA_DUENO);
      const tokenSesion = await iniciarSesion(empresa.subdominio, telefono);
      const perfil = await request(app.getHttpServer())
        .get('/api/seguridad/perfil')
        .set('Host', hostDeEmpresa(empresa.subdominio))
        .set('Authorization', `Bearer ${tokenSesion}`)
        .expect(200);
      expect([...(perfil.body as { permisos: string[] }).permisos].sort()).toEqual(
        [...PERMISOS_ROL_PREDETERMINADO.dueno].sort(),
      );
      await aceptar(empresa.subdominio, datosAceptacion(token, telefono)).expect(400);
      await invitar(empresa.id, telefonoNuevo()).expect(409);
    });

    it('dos aceptaciones simultáneas: solo una crea al dueño', async function () {
      const empresa = await crearEmpresa();
      const telefono = telefonoNuevo();
      const token = await invitarYObtenerToken(empresa.id, telefono);
      const respuestas = await Promise.all([
        aceptar(empresa.subdominio, datosAceptacion(token, telefono)),
        aceptar(empresa.subdominio, datosAceptacion(token, telefono)),
        aceptar(empresa.subdominio, datosAceptacion(token, telefono)),
      ]);
      expect(
        respuestas
          .map(function (respuesta) {
            return respuesta.status;
          })
          .sort(),
      ).toEqual([204, 400, 400]);
      expect(await usuariosDe(empresa.id)).toHaveLength(1);
    });

    it('reenviar revoca la invitación anterior', async function () {
      const empresa = await crearEmpresa();
      const telefono = telefonoNuevo();
      const primero = await invitarYObtenerToken(empresa.id, telefono);
      const segundo = await invitarYObtenerToken(empresa.id, telefono);
      const filas = await invitaciones(empresa.id);
      expect(filas).toHaveLength(2);
      expect(filas[0].revocadaEn).not.toBeNull();
      expect(filas[1].revocadaEn).toBeNull();
      await aceptar(empresa.subdominio, datosAceptacion(primero, telefono)).expect(400);
      await aceptar(empresa.subdominio, datosAceptacion(segundo, telefono)).expect(204);
    });

    it('con otro teléfono, en otra empresa, vencida o con un token inválido responde el mismo error y no consume nada', async function () {
      const empresa = await crearEmpresa();
      const otra = await crearEmpresa();
      const telefono = telefonoNuevo();
      const token = await invitarYObtenerToken(empresa.id, telefono);
      const otroTelefono = await aceptar(
        empresa.subdominio,
        datosAceptacion(token, telefonoNuevo()),
      ).expect(400);
      const otraEmpresa = await aceptar(otra.subdominio, datosAceptacion(token, telefono)).expect(
        400,
      );
      const enPrincipal = await aceptar('principal', datosAceptacion(token, telefono)).expect(400);
      const inventado = await aceptar(
        empresa.subdominio,
        datosAceptacion(randomBytes(32).toString('base64url'), telefono),
      ).expect(400);
      const malformado = await aceptar(
        empresa.subdominio,
        datosAceptacion('no-es-un-token', telefono),
      ).expect(400);
      const mensajes = [otroTelefono, otraEmpresa, enPrincipal, inventado, malformado].map(
        function (respuesta) {
          return (respuesta.body as { message: string }).message;
        },
      );
      expect(new Set(mensajes).size).toBe(1);
      expect(JSON.stringify(mensajes)).not.toContain(token);
      const [fila] = await invitaciones(empresa.id);
      expect(fila.usadaEn).toBeNull();
      expect(await usuariosDe(empresa.id)).toEqual([]);
      expect(await usuariosDe(otra.id)).toEqual([]);

      const vencida = randomBytes(32).toString('base64url');
      const telefonoVencida = telefonoNuevo();
      const { rows } = await poolPropietario().query<{ id: number }>(
        'SELECT id FROM operadores_plataforma ORDER BY id LIMIT 1',
      );
      await poolPropietario().query(
        `INSERT INTO invitaciones_dueno (empresa_id, telefono, token_hash, vence_en, emitida_por, creado_en)
         VALUES ($1, $2, $3, now() - interval '1 minute', $4, now() - interval '24 hours 1 minute')`,
        [otra.id, telefonoVencida, sha256(vencida), rows[0].id],
      );
      await aceptar(otra.subdominio, datosAceptacion(vencida, telefonoVencida)).expect(400);
      expect(await usuariosDe(otra.id)).toEqual([]);
    });

    it('la empresa y el rol enviados por el cliente se rechazan', async function () {
      const empresa = await crearEmpresa();
      const telefono = telefonoNuevo();
      const token = await invitarYObtenerToken(empresa.id, telefono);
      for (const extra of [{ empresaId: 1 }, { rolId: 1 }, { clase: 'desarrollador' }]) {
        await aceptar(empresa.subdominio, { ...datosAceptacion(token, telefono), ...extra }).expect(
          400,
        );
      }
      const [fila] = await invitaciones(empresa.id);
      expect(fila.usadaEn).toBeNull();
      await aceptar(empresa.subdominio, datosAceptacion(token, telefono)).expect(204);
      expect(await usuariosDe(empresa.id)).toEqual([
        { id: expect.any(Number) as number, clase: 'dueno', rol: 'dueno' },
      ]);
    });

    it('si la creación del dueño falla, la invitación sigue pendiente y no queda usuario', async function () {
      const empresa = await crearEmpresa();
      const telefono = telefonoNuevo();
      const token = await invitarYObtenerToken(empresa.id, telefono);
      await poolPropietario().query(`
        CREATE FUNCTION falla_alta_e2e() RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN
          IF NEW.nombre = 'Falla alta e2e' THEN
            RAISE EXCEPTION 'falla de prueba';
          END IF;
          RETURN NEW;
        END;
        $$`);
      await poolPropietario().query(
        `CREATE TRIGGER falla_alta_e2e AFTER INSERT ON usuarios
         FOR EACH ROW EXECUTE FUNCTION falla_alta_e2e()`,
      );
      try {
        const respuesta = await aceptar(empresa.subdominio, {
          ...datosAceptacion(token, telefono),
          nombre: 'Falla alta e2e',
        });
        expect(respuesta.status).toBeGreaterThanOrEqual(500);
        expect(respuesta.text).not.toContain(token);
        expect(respuesta.text).not.toContain(CONTRASENA_DUENO);
      } finally {
        await poolPropietario().query('DROP TRIGGER falla_alta_e2e ON usuarios');
        await poolPropietario().query('DROP FUNCTION falla_alta_e2e()');
      }
      const [fila] = await invitaciones(empresa.id);
      expect(fila.usadaEn).toBeNull();
      expect(await usuariosDe(empresa.id)).toEqual([]);
      await aceptar(empresa.subdominio, datosAceptacion(token, telefono)).expect(204);
    });

    it('no se invita en la empresa interna, en una inexistente ni con un teléfono inválido', async function () {
      await invitar(1, telefonoNuevo()).expect(409);
      await invitar(2_000_000_000, telefonoNuevo()).expect(404);
      const empresa = await crearEmpresa();
      await invitar(empresa.id, '12ab').expect(400);
      await plataforma('post', `/empresas/${empresa.id}/invitaciones`)
        .send({ telefono: telefonoNuevo(), empresaId: 1 })
        .expect(400);
      expect(await invitaciones(empresa.id)).toEqual([]);
      expect(await invitaciones(1)).toEqual([]);
    });

    it('el token y la contraseña no aparecen en los logs', async function () {
      const escrito: string[] = [];
      const salida = jest.spyOn(process.stdout, 'write').mockImplementation(function (texto) {
        escrito.push(String(texto));
        return true;
      });
      const errores = jest.spyOn(process.stderr, 'write').mockImplementation(function (texto) {
        escrito.push(String(texto));
        return true;
      });
      let token: string;
      try {
        const empresa = await crearEmpresa();
        const telefono = telefonoNuevo();
        token = await invitarYObtenerToken(empresa.id, telefono);
        await aceptar(empresa.subdominio, datosAceptacion(token, telefonoNuevo())).expect(400);
        await aceptar(empresa.subdominio, datosAceptacion(token, telefono)).expect(204);
      } finally {
        salida.mockRestore();
        errores.mockRestore();
      }
      expect(escrito.join('')).not.toContain(token);
      expect(escrito.join('')).not.toContain(CONTRASENA_DUENO);
    });
  });

  describe('límites', function () {
    it('la emisión se limita por empresa, por teléfono y por IP', async function () {
      const empresa = await crearEmpresa();
      for (let intento = 0; intento < 3; intento += 1) {
        await invitar(empresa.id, telefonoNuevo()).expect(201);
      }
      await invitar(empresa.id, telefonoNuevo()).expect(429);

      reloj += 2 * HORA_MS;
      const telefono = telefonoNuevo();
      const otras = [await crearEmpresa(), await crearEmpresa(), await crearEmpresa()];
      for (const otra of otras) {
        await invitar(otra.id, telefono).expect(201);
      }
      await invitar(empresa.id, telefono).expect(429);

      reloj += 2 * HORA_MS;
      const varias = [...otras, empresa, await crearEmpresa()];
      let emitidas = 0;
      for (const destino of varias) {
        for (let intento = 0; intento < 2 && emitidas < 8; intento += 1) {
          await invitar(destino.id, telefonoNuevo()).expect(201);
          emitidas += 1;
        }
      }
      expect(emitidas).toBe(8);
      await invitar((await crearEmpresa()).id, telefonoNuevo()).expect(429);
    });

    it('los fallos de aceptación se limitan por invitación, teléfono, empresa e IP', async function () {
      const empresa = await crearEmpresa();
      const telefono = telefonoNuevo();
      const token = await invitarYObtenerToken(empresa.id, telefono);
      for (let intento = 0; intento < 3; intento += 1) {
        await aceptar(empresa.subdominio, datosAceptacion(token, telefonoNuevo())).expect(400);
      }
      await aceptar(empresa.subdominio, datosAceptacion(token, telefono)).expect(429);
      expect((await invitaciones(empresa.id))[0].usadaEn).toBeNull();

      reloj += HORA_MS;
      for (let intento = 0; intento < 4; intento += 1) {
        await aceptar(
          empresa.subdominio,
          datosAceptacion(randomBytes(32).toString('base64url'), telefono),
        ).expect(400);
      }
      await aceptar(empresa.subdominio, datosAceptacion(token, telefono)).expect(429);

      reloj += HORA_MS;
      for (let intento = 0; intento < 6; intento += 1) {
        await aceptar(
          empresa.subdominio,
          datosAceptacion(randomBytes(32).toString('base64url'), telefonoNuevo()),
        ).expect(400);
      }
      await aceptar(empresa.subdominio, datosAceptacion(token, telefono)).expect(429);

      reloj += HORA_MS;
      const otra = await crearEmpresa();
      for (const destino of [otra.subdominio, 'principal']) {
        for (let intento = 0; intento < 6; intento += 1) {
          await aceptar(
            destino,
            datosAceptacion(randomBytes(32).toString('base64url'), telefonoNuevo()),
          ).expect(400);
        }
      }
      await aceptar(empresa.subdominio, datosAceptacion(token, telefono)).expect(429);

      reloj += HORA_MS;
      await aceptar(empresa.subdominio, datosAceptacion(token, telefono)).expect(204);
    });
  });

  describe('base de datos', function () {
    it('el rol de la API y el de plataforma no leen ni escriben la tabla de invitaciones', async function () {
      for (const variable of ['DATABASE_URL', 'DATABASE_URL_PLATAFORMA']) {
        await conRol(variable, async function (cliente) {
          expect(await codigoDeError(cliente.query('SELECT 1 FROM invitaciones_dueno'))).toBe(
            PRIVILEGIO_INSUFICIENTE,
          );
          expect(
            await codigoDeError(
              cliente.query(
                `INSERT INTO invitaciones_dueno (empresa_id, telefono, token_hash, vence_en, emitida_por)
                 VALUES (1, '3000000000', $1, now() + interval '1 hour', 1)`,
                [sha256('x')],
              ),
            ),
          ).toBe(PRIVILEGIO_INSUFICIENTE);
        });
      }
    });

    it('la API no crea empresas ni emite invitaciones, y la plataforma no acepta', async function () {
      await conRol('DATABASE_URL', async function (cliente) {
        expect(
          await codigoDeError(
            cliente.query("SELECT * FROM crear_empresa('x', 'Empresa', 'api-alta', 'api-alta')"),
          ),
        ).toBe(PRIVILEGIO_INSUFICIENTE);
        expect(
          await codigoDeError(
            cliente.query("SELECT * FROM emitir_invitacion_dueno('x', 1, '3000000000', 'x')"),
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
      await conRol('DATABASE_URL_PLATAFORMA', async function (cliente) {
        expect(
          await codigoDeError(
            cliente.query("SELECT * FROM aceptar_invitacion_dueno($1, 1, '3000000000', 'x', 'x')", [
              sha256('x'),
            ]),
          ),
        ).toBe(PRIVILEGIO_INSUFICIENTE);
      });
    });

    it('las funciones rechazan sesiones sin permiso o inexistentes sin crear nada', async function () {
      await conRol('DATABASE_URL_PLATAFORMA', async function (cliente) {
        const { rows: creada } = await cliente.query<{ resultado: string | null }>(
          "SELECT resultado FROM crear_empresa($1, 'Sin sesión', 'alta-sin-sesion', 'alta-sin-sesion')",
          [sha256('sesion-inexistente')],
        );
        expect(creada).toEqual([]);
        const { rows: emitida } = await cliente.query<{ resultado: string | null }>(
          "SELECT resultado FROM emitir_invitacion_dueno($1, 1, '3000000000', $2)",
          [sha256('sesion-inexistente'), sha256('token')],
        );
        expect(emitida).toEqual([]);
      });
      const { rows } = await poolPropietario().query(
        "SELECT 1 FROM empresas WHERE identificador = 'alta-sin-sesion'",
      );
      expect(rows).toEqual([]);
    });

    it('las invitaciones no se modifican después de usarse o revocarse ni se borran', async function () {
      const empresa = await crearEmpresa();
      const telefono = telefonoNuevo();
      await invitarYObtenerToken(empresa.id, telefono);
      await invitarYObtenerToken(empresa.id, telefono);
      const [revocada, pendiente] = await invitaciones(empresa.id);
      for (const sentencia of [
        'UPDATE invitaciones_dueno SET revocada_en = NULL WHERE id = $1',
        "UPDATE invitaciones_dueno SET vence_en = vence_en + interval '1 hour' WHERE id = $1",
        'DELETE FROM invitaciones_dueno WHERE id = $1',
      ]) {
        expect(await codigoDeError(poolPropietario().query(sentencia, [revocada.id]))).toBe(
          '23514',
        );
      }
      expect(
        await codigoDeError(
          poolPropietario().query(
            "UPDATE invitaciones_dueno SET telefono = '3000000001' WHERE id = $1",
            [pendiente.id],
          ),
        ),
      ).toBe('23514');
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
