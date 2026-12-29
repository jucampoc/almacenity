import 'dotenv/config';
import { randomBytes } from 'node:crypto';
import { ORIGEN_CENTRAL_E2E } from './dominio-e2e';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { hash } from 'bcryptjs';
import pg, { type DatabaseError } from 'pg';
import { AppModule } from './../src/app.module';
import { BuzonLocalCorreo } from './../src/comun/correo/buzon-local-correo';
import { CORREO_TRANSACCIONAL } from './../src/comun/correo/correo-transaccional';
import type { PropositoEnlaceCuenta } from './../src/generated/prisma/client';
import {
  calcularHashToken,
  generarTokenVerificacion,
} from './../src/plataforma/verificacion-correo/token-verificacion';
import { PrismaService } from './../src/prisma/prisma.service';
import {
  EnlaceNoEmitido,
  EnlacesCuentaService,
  type SolicitudConsumo,
  type SolicitudEnlace,
} from './../src/seguridad/enlaces/enlaces-cuenta.service';
import { EnvioEnlacesService } from './../src/seguridad/enlaces/envio-enlaces.service';
import { borrarEmpresasDePrueba } from './borrar-empresa-de-prueba';
import { asignacionDeRol, clientePropietario, poolPropietario } from './propietario';

const PREFIJO_TELEFONO = '3990131';
const MIGRACION = join(
  __dirname,
  '../prisma/migrations/20270112120000_correo_enlaces_cuenta/migration.sql',
);
const CHEQUEO = '23514';
const UNICO = '23505';
const HORA_MS = 60 * 60_000;
const VIGENCIAS: [PropositoEnlaceCuenta, number][] = [
  ['invitacion_primer_administrador', 24 * HORA_MS],
  ['invitacion_empleado', 72 * HORA_MS],
  ['restablecimiento_contrasena', HORA_MS],
  ['cambio_correo', HORA_MS],
];

interface FilaEnlace {
  id: number;
  empresaId: number;
  usuarioId: number;
  proposito: string;
  correo: string;
  tokenHash: string;
  creadoEn: Date;
  venceEn: Date;
  usadoEn: Date | null;
  invalidadoEn: Date | null;
}

function urlDe(variable: string): string {
  const url = process.env[variable];
  if (!url) {
    throw new Error(`Las pruebas e2e necesitan ${variable}. Ejecuta "npm run test:e2e".`);
  }
  return url;
}

async function codigoDeError(promesa: Promise<unknown>): Promise<string | undefined> {
  try {
    await promesa;
    return undefined;
  } catch (error) {
    return (error as DatabaseError).code ?? (error as Error).message;
  }
}

async function motivoDe(promesa: Promise<unknown>): Promise<string | undefined> {
  try {
    await promesa;
    return undefined;
  } catch (error) {
    return error instanceof EnlaceNoEmitido ? error.motivo : (error as Error).message;
  }
}

function correoUnico(nombre: string): string {
  return `${nombre}.${randomBytes(4).toString('hex')}@prueba.co`;
}

async function enlacesDe(usuarioId: number): Promise<FilaEnlace[]> {
  const { rows } = await poolPropietario().query<FilaEnlace>(
    `SELECT id, empresa_id AS "empresaId", usuario_id AS "usuarioId", proposito::text AS "proposito",
            correo, token_hash AS "tokenHash", creado_en AS "creadoEn", vence_en AS "venceEn",
            usado_en AS "usadoEn", invalidado_en AS "invalidadoEn"
     FROM enlaces_cuenta WHERE usuario_id = $1 ORDER BY id`,
    [usuarioId],
  );
  return rows;
}

async function cuentaDe(usuarioId: number) {
  const { rows } = await poolPropietario().query<{
    correo: string | null;
    verificado: Date | null;
  }>('SELECT correo, correo_verificado_en AS "verificado" FROM usuarios WHERE id = $1', [
    usuarioId,
  ]);
  return rows[0];
}

describe('Correo de cuenta y enlaces de un solo uso (e2e)', function () {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  let enlaces: EnlacesCuentaService;
  let buzon: BuzonLocalCorreo;
  let contrasenaHash: string;
  let otraEmpresa: number;
  let telefonos = 0;
  const creadas: number[] = [];

  async function crearCuenta(
    correo: string | null,
    empresaId = 1,
    pendiente = false,
  ): Promise<number> {
    telefonos += 1;
    const usuario = await clientePropietario().usuario.create({
      data: {
        nombre: 'Cuenta de enlaces e2e',
        telefono: `${PREFIJO_TELEFONO}${String(telefonos).padStart(3, '0')}`,
        correo,
        ...(await asignacionDeRol('encargada', empresaId)),
        ...(pendiente
          ? { contrasenaHash: null, activo: false, activadaEn: null }
          : { contrasenaHash }),
      },
    });
    return usuario.id;
  }

  async function marcarVerificado(usuarioId: number): Promise<void> {
    await poolPropietario().query(
      'UPDATE usuarios SET correo_verificado_en = now() WHERE id = $1',
      [usuarioId],
    );
  }

  function emitir(solicitud: SolicitudEnlace) {
    return prisma.enEmpresaDeSesion(solicitud.empresaId, function (tx) {
      return enlaces.emitir(solicitud, tx);
    });
  }

  function consumir(solicitud: SolicitudConsumo) {
    return prisma.enEmpresaDeSesion(solicitud.empresaId, function (tx) {
      return enlaces.consumir(solicitud, tx);
    });
  }

  beforeAll(async function () {
    buzon = new BuzonLocalCorreo('test');
    const modulo = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(CORREO_TRANSACCIONAL)
      .useValue(buzon)
      .compile();
    app = modulo.createNestApplication<NestExpressApplication>();
    await app.init();
    prisma = app.get(PrismaService);
    enlaces = app.get(EnlacesCuentaService);
    contrasenaHash = await hash('clave-enlaces-e2e', 4);
    await clientePropietario().usuario.deleteMany({
      where: { telefono: { startsWith: PREFIJO_TELEFONO } },
    });
    const { rows } = await poolPropietario().query<{ id: number }>(
      `INSERT INTO empresas (nombre, identificador, actualizado_en)
       VALUES ('Empresa de enlaces', $1, now()) RETURNING id`,
      [`enlaces-${randomBytes(4).toString('hex')}`],
    );
    otraEmpresa = rows[0].id;
    creadas.push(otraEmpresa);
  });

  afterAll(async function () {
    await poolPropietario().query(
      `DELETE FROM enlaces_cuenta WHERE usuario_id IN
         (SELECT id FROM usuarios WHERE telefono LIKE $1)`,
      [`${PREFIJO_TELEFONO}%`],
    );
    await clientePropietario().usuario.deleteMany({
      where: { telefono: { startsWith: PREFIJO_TELEFONO } },
    });
    await borrarEmpresasDePrueba(creadas);
    await app.close();
  });

  describe('correo de la cuenta', function () {
    it('es único dentro de la empresa después de recortar espacios y pasar a minúsculas', async function () {
      const correo = correoUnico('unico');
      await crearCuenta(correo);
      const otra = await crearCuenta(correoUnico('otra'));
      const error = await codigoDeError(
        poolPropietario().query('UPDATE usuarios SET correo = $2 WHERE id = $1', [
          otra,
          `  ${correo.toUpperCase()} `,
        ]),
      );
      expect(error).toBe(UNICO);
    });

    it('se puede repetir en otra empresa', async function () {
      const correo = correoUnico('repetido');
      await crearCuenta(correo);
      expect(await crearCuenta(correo, otraEmpresa)).toEqual(expect.any(Number));
      const repetida = await crearCuenta(correo.toUpperCase(), otraEmpresa).then(
        function () {
          return 'creada';
        },
        function () {
          return 'rechazada';
        },
      );
      expect(repetida).toBe('rechazada');
    });

    it('una cuenta nace sin correo verificado y no se puede crear verificada', async function () {
      const id = await crearCuenta(correoUnico('nueva'));
      expect((await cuentaDe(id)).verificado).toBeNull();
      const error = await codigoDeError(
        poolPropietario().query(
          `INSERT INTO usuarios (empresa_id, nombre, telefono, correo, correo_verificado_en, contrasena_hash, clase, rol_id, actualizado_en)
           SELECT empresa_id, 'Verificada', $2, $3, now(), contrasena_hash, clase, rol_id, now()
           FROM usuarios WHERE id = $1`,
          [id, `${PREFIJO_TELEFONO}999`, correoUnico('verificada')],
        ),
      );
      expect(error).toBe(CHEQUEO);
    });

    it('cambiar el correo por otra vía quita la verificación; cambiar otros datos la conserva', async function () {
      const id = await crearCuenta(correoUnico('cambio'));
      await marcarVerificado(id);
      await poolPropietario().query("UPDATE usuarios SET nombre = 'Otro nombre' WHERE id = $1", [
        id,
      ]);
      expect((await cuentaDe(id)).verificado).not.toBeNull();
      await poolPropietario().query('UPDATE usuarios SET correo = $2 WHERE id = $1', [
        id,
        correoUnico('otro'),
      ]);
      expect((await cuentaDe(id)).verificado).toBeNull();
    });

    it('sin correo no puede quedar verificada', async function () {
      const id = await crearCuenta(null);
      expect(await codigoDeError(marcarVerificado(id))).toBe(CHEQUEO);
    });
  });

  describe('emisión', function () {
    it.each(VIGENCIAS)(
      '%s guarda solo el hash, ligado a empresa, cuenta y propósito, con su vigencia',
      async function (proposito, vigencia) {
        const correo = correoUnico('vigencia');
        const id = await crearCuenta(correo, 1, proposito.startsWith('invitacion_'));
        await marcarVerificado(id);
        const emitido = await emitir({
          empresaId: 1,
          usuarioId: id,
          proposito,
          correoNuevo: proposito === 'cambio_correo' ? correoUnico('nuevo') : undefined,
        });
        const [fila] = await enlacesDe(id);
        expect(fila).toMatchObject({
          empresaId: 1,
          usuarioId: id,
          proposito,
          correo: emitido.correo,
          tokenHash: calcularHashToken(emitido.token),
          usadoEn: null,
          invalidadoEn: null,
        });
        expect(fila.venceEn.getTime() - fila.creadoEn.getTime()).toBe(vigencia);
        expect(fila.venceEn).toEqual(emitido.venceEn);
        const { rows } = await poolPropietario().query<{ total: number }>(
          `SELECT count(*)::int AS "total" FROM enlaces_cuenta e
           WHERE to_jsonb(e)::text LIKE '%' || $1 || '%'`,
          [emitido.token],
        );
        expect(rows[0].total).toBe(0);
      },
    );

    it('el restablecimiento no se emite a un correo sin verificar', async function () {
      const id = await crearCuenta(correoUnico('sin-verificar'));
      expect(
        await motivoDe(
          emitir({ empresaId: 1, usuarioId: id, proposito: 'restablecimiento_contrasena' }),
        ),
      ).toBe('correo_sin_verificar');
      expect(await enlacesDe(id)).toEqual([]);
    });

    it('no emite para una cuenta de otra empresa', async function () {
      const id = await crearCuenta(correoUnico('ajena'), otraEmpresa);
      expect(
        await motivoDe(emitir({ empresaId: 1, usuarioId: id, proposito: 'invitacion_empleado' })),
      ).toBe('cuenta_inexistente');
    });

    it('el cambio de correo no se emite si el correo nuevo ya lo usa otra cuenta de la empresa', async function () {
      const ocupado = correoUnico('ocupado');
      await crearCuenta(ocupado);
      const id = await crearCuenta(correoUnico('solicita'));
      expect(
        await motivoDe(
          emitir({
            empresaId: 1,
            usuarioId: id,
            proposito: 'cambio_correo',
            correoNuevo: ` ${ocupado.toUpperCase()}`,
          }),
        ),
      ).toBe('correo_en_uso');
    });
  });

  describe('consumo', function () {
    it('es de un solo uso', async function () {
      const id = await crearCuenta(correoUnico('uso'), 1, true);
      const { token } = await emitir({
        empresaId: 1,
        usuarioId: id,
        proposito: 'invitacion_empleado',
      });
      const solicitud = { empresaId: 1, proposito: 'invitacion_empleado' as const, token };
      expect(await consumir(solicitud)).toEqual({
        usuarioId: id,
        proposito: 'invitacion_empleado',
        correo: (await cuentaDe(id)).correo,
      });
      expect(await consumir(solicitud)).toBeNull();
      const [fila] = await enlacesDe(id);
      expect(fila.usadoEn).not.toBeNull();
      expect(fila.invalidadoEn).toBeNull();
    });

    it('una nueva emisión del mismo propósito invalida la anterior', async function () {
      const id = await crearCuenta(correoUnico('reemplazo'));
      await marcarVerificado(id);
      const primero = await emitir({
        empresaId: 1,
        usuarioId: id,
        proposito: 'restablecimiento_contrasena',
      });
      const segundo = await emitir({
        empresaId: 1,
        usuarioId: id,
        proposito: 'restablecimiento_contrasena',
      });
      const filas = await enlacesDe(id);
      expect(filas[0].invalidadoEn).not.toBeNull();
      expect(filas[1].invalidadoEn).toBeNull();
      expect(
        await consumir({
          empresaId: 1,
          proposito: 'restablecimiento_contrasena',
          token: primero.token,
        }),
      ).toBeNull();
      expect(
        await consumir({
          empresaId: 1,
          proposito: 'restablecimiento_contrasena',
          token: segundo.token,
        }),
      ).not.toBeNull();
    });

    it('una cuenta activada no recibe invitaciones y una pendiente no recibe restablecimientos', async function () {
      const activa = await crearCuenta(correoUnico('activa'));
      await marcarVerificado(activa);
      expect(
        await motivoDe(
          emitir({ empresaId: 1, usuarioId: activa, proposito: 'invitacion_empleado' }),
        ),
      ).toBe('cuenta_activada');
      const pendiente = await crearCuenta(correoUnico('pendiente'), 1, true);
      await marcarVerificado(pendiente);
      expect(
        await motivoDe(
          emitir({ empresaId: 1, usuarioId: pendiente, proposito: 'restablecimiento_contrasena' }),
        ),
      ).toBe('cuenta_no_activa');
    });

    it('un enlace vencido no sirve y queda invalidado', async function () {
      const correo = correoUnico('vencido');
      const id = await crearCuenta(correo);
      const token = generarTokenVerificacion();
      await poolPropietario().query(
        `INSERT INTO enlaces_cuenta (empresa_id, usuario_id, proposito, correo, token_hash, creado_en, vence_en)
         VALUES (1, $1, 'invitacion_primer_administrador', $2, $3, now() - interval '25 hours',
                 now() - interval '1 hour')`,
        [id, correo, calcularHashToken(token)],
      );
      expect(
        await consumir({ empresaId: 1, proposito: 'invitacion_primer_administrador', token }),
      ).toBeNull();
      const [fila] = await enlacesDe(id);
      expect(fila.invalidadoEn).not.toBeNull();
      expect(fila.usadoEn).toBeNull();
      expect((await cuentaDe(id)).verificado).toBeNull();
    });

    it('no sirve en otra empresa ni para otro propósito, y en esos intentos no cambia nada', async function () {
      const id = await crearCuenta(correoUnico('ligado'), 1, true);
      const { token } = await emitir({
        empresaId: 1,
        usuarioId: id,
        proposito: 'invitacion_empleado',
      });
      expect(
        await consumir({ empresaId: otraEmpresa, proposito: 'invitacion_empleado', token }),
      ).toBeNull();
      expect(
        await consumir({ empresaId: 1, proposito: 'restablecimiento_contrasena', token }),
      ).toBeNull();
      expect(
        await consumir({ empresaId: 1, proposito: 'invitacion_primer_administrador', token }),
      ).toBeNull();
      const [fila] = await enlacesDe(id);
      expect(fila.usadoEn).toBeNull();
      expect(fila.invalidadoEn).toBeNull();
      expect(
        await consumir({ empresaId: 1, proposito: 'invitacion_empleado', token }),
      ).not.toBeNull();
    });

    it('aceptar la invitación del primer Administrador verifica el correo (D122)', async function () {
      const id = await crearCuenta(correoUnico('primero'), 1, true);
      const { token } = await emitir({
        empresaId: 1,
        usuarioId: id,
        proposito: 'invitacion_primer_administrador',
      });
      expect((await cuentaDe(id)).verificado).toBeNull();
      await consumir({ empresaId: 1, proposito: 'invitacion_primer_administrador', token });
      expect((await cuentaDe(id)).verificado).not.toBeNull();
    });

    it('si el correo de la cuenta cambió después de emitir, el enlace se invalida', async function () {
      const id = await crearCuenta(correoUnico('antes'));
      await marcarVerificado(id);
      const { token } = await emitir({
        empresaId: 1,
        usuarioId: id,
        proposito: 'restablecimiento_contrasena',
      });
      await poolPropietario().query('UPDATE usuarios SET correo = $2 WHERE id = $1', [
        id,
        correoUnico('despues'),
      ]);
      expect(
        await consumir({ empresaId: 1, proposito: 'restablecimiento_contrasena', token }),
      ).toBeNull();
      expect((await enlacesDe(id))[0].invalidadoEn).not.toBeNull();
    });

    it('el cambio de correo no toca el correo vigente hasta verificar el nuevo', async function () {
      const vigente = correoUnico('vigente');
      const nuevo = correoUnico('nuevo');
      const id = await crearCuenta(vigente);
      await marcarVerificado(id);
      const { token } = await emitir({
        empresaId: 1,
        usuarioId: id,
        proposito: 'cambio_correo',
        correoNuevo: nuevo,
      });
      expect(await cuentaDe(id)).toMatchObject({ correo: vigente });
      expect((await cuentaDe(id)).verificado).not.toBeNull();
      expect(await consumir({ empresaId: 1, proposito: 'cambio_correo', token })).toMatchObject({
        correo: nuevo,
      });
      const despues = await cuentaDe(id);
      expect(despues.correo).toBe(nuevo);
      expect(despues.verificado).not.toBeNull();
    });

    it('si otra cuenta tomó el correo nuevo antes de verificarlo, el cambio no se aplica', async function () {
      const vigente = correoUnico('quieto');
      const nuevo = correoUnico('disputado');
      const id = await crearCuenta(vigente);
      const { token } = await emitir({
        empresaId: 1,
        usuarioId: id,
        proposito: 'cambio_correo',
        correoNuevo: nuevo,
      });
      await crearCuenta(nuevo);
      expect(await consumir({ empresaId: 1, proposito: 'cambio_correo', token })).toBeNull();
      expect((await cuentaDe(id)).correo).toBe(vigente);
      expect((await enlacesDe(id))[0].invalidadoEn).not.toBeNull();
    });
  });

  describe('envío por el buzón local', function () {
    it('el enlace llega al buzón con el token en el fragmento; la base no lo guarda', async function () {
      const correo = correoUnico('buzon');
      const id = await crearCuenta(correo, 1, true);
      buzon.vaciar();
      const emitido = await emitir({
        empresaId: 1,
        usuarioId: id,
        proposito: 'invitacion_empleado',
      });
      await app.get(EnvioEnlacesService).enviar({
        proposito: 'invitacion_empleado',
        destinatario: emitido.correo,
        base: `${ORIGEN_CENTRAL_E2E}/cuenta/enlace`,
        token: emitido.token,
        venceEn: emitido.venceEn,
      });
      const [mensaje] = buzon.mensajes();
      expect(mensaje.destinatario).toBe(correo);
      expect(mensaje.texto).toContain(`${ORIGEN_CENTRAL_E2E}/cuenta/enlace#${emitido.token}`);
      expect(mensaje.texto).toContain('72 horas');
    });
  });

  describe('protecciones en la base', function () {
    async function enlacePendiente(): Promise<{ id: number; usuarioId: number }> {
      const usuarioId = await crearCuenta(correoUnico('proteger'), 1, true);
      await emitir({ empresaId: 1, usuarioId, proposito: 'invitacion_empleado' });
      return { id: (await enlacesDe(usuarioId))[0].id, usuarioId };
    }

    it.each([
      ['cambiar el hash', `UPDATE enlaces_cuenta SET token_hash = repeat('b', 64) WHERE id = $1`],
      ['cambiar el correo', "UPDATE enlaces_cuenta SET correo = 'otro@prueba.co' WHERE id = $1"],
      [
        'alargar la vigencia',
        "UPDATE enlaces_cuenta SET vence_en = vence_en + interval '1 hour' WHERE id = $1",
      ],
      [
        'cambiar el propósito',
        "UPDATE enlaces_cuenta SET proposito = 'cambio_correo' WHERE id = $1",
      ],
    ])('el rol propietario no puede %s', async function (_caso, sentencia) {
      const { id } = await enlacePendiente();
      expect(await codigoDeError(poolPropietario().query(sentencia, [id]))).toBe(CHEQUEO);
    });

    it('un enlace usado o invalidado no vuelve a cambiar', async function () {
      const { id } = await enlacePendiente();
      await poolPropietario().query('UPDATE enlaces_cuenta SET usado_en = now() WHERE id = $1', [
        id,
      ]);
      for (const sentencia of [
        'UPDATE enlaces_cuenta SET usado_en = NULL WHERE id = $1',
        'UPDATE enlaces_cuenta SET invalidado_en = now() WHERE id = $1',
        'UPDATE enlaces_cuenta SET usado_en = now() WHERE id = $1',
      ]) {
        expect(await codigoDeError(poolPropietario().query(sentencia, [id]))).toBe(CHEQUEO);
      }
    });

    it('rechaza inserciones con estado, vigencia, hash o correo inválidos y dos pendientes del mismo propósito', async function () {
      const { usuarioId } = await enlacePendiente();
      const correo = (await cuentaDe(usuarioId)).correo as string;
      const casos: [string, string, unknown[]][] = [
        [
          CHEQUEO,
          `INSERT INTO enlaces_cuenta (empresa_id, usuario_id, proposito, correo, token_hash, creado_en, vence_en, usado_en)
           VALUES (1, $1, 'cambio_correo', $2, repeat('c', 64), now(), now() + interval '1 hour', now())`,
          [usuarioId, correo],
        ],
        [
          CHEQUEO,
          `INSERT INTO enlaces_cuenta (empresa_id, usuario_id, proposito, correo, token_hash, creado_en, vence_en)
           VALUES (1, $1, 'cambio_correo', $2, repeat('c', 64), now(), now() + interval '2 hours')`,
          [usuarioId, correo],
        ],
        [
          CHEQUEO,
          `INSERT INTO enlaces_cuenta (empresa_id, usuario_id, proposito, correo, token_hash, creado_en, vence_en)
           VALUES (1, $1, 'cambio_correo', $2, 'token-en-claro', now(), now() + interval '1 hour')`,
          [usuarioId, correo],
        ],
        [
          CHEQUEO,
          `INSERT INTO enlaces_cuenta (empresa_id, usuario_id, proposito, correo, token_hash, creado_en, vence_en)
           VALUES (1, $1, 'cambio_correo', $2, repeat('c', 64), now(), now() + interval '1 hour')`,
          [usuarioId, ` ${correo.toUpperCase()}`],
        ],
        [
          UNICO,
          `INSERT INTO enlaces_cuenta (empresa_id, usuario_id, proposito, correo, token_hash, creado_en, vence_en)
           VALUES (1, $1, 'invitacion_empleado', $2, repeat('c', 64), now(), now() + interval '72 hours')`,
          [usuarioId, correo],
        ],
      ];
      for (const [codigo, sentencia, valores] of casos) {
        expect(await codigoDeError(poolPropietario().query(sentencia, valores))).toBe(codigo);
      }
    });

    it('tiene RLS activo y forzado: la API no ve enlaces de otra empresa', async function () {
      const ajena = await crearCuenta(correoUnico('rls'), otraEmpresa, true);
      await prisma.enEmpresaDeSesion(otraEmpresa, function (tx) {
        return enlaces.emitir(
          { empresaId: otraEmpresa, usuarioId: ajena, proposito: 'invitacion_empleado' },
          tx,
        );
      });
      const { rows } = await poolPropietario().query<{ activa: boolean; forzada: boolean }>(
        `SELECT relrowsecurity AS "activa", relforcerowsecurity AS "forzada"
         FROM pg_class WHERE oid = 'enlaces_cuenta'::regclass`,
      );
      expect(rows[0]).toEqual({ activa: true, forzada: true });
      const cliente = new pg.Client({ connectionString: urlDe('DATABASE_URL') });
      await cliente.connect();
      try {
        await cliente.query('BEGIN');
        await cliente.query("SELECT set_config('app.empresa_id', '1', true)");
        const visibles = await cliente.query<{ total: number }>(
          'SELECT count(*)::int AS "total" FROM enlaces_cuenta WHERE usuario_id = $1',
          [ajena],
        );
        expect(visibles.rows[0].total).toBe(0);
        const insercion = await codigoDeError(
          cliente.query(
            `INSERT INTO enlaces_cuenta (empresa_id, usuario_id, proposito, correo, token_hash, creado_en, vence_en)
             VALUES ($1, $2, 'cambio_correo', 'x@prueba.co', repeat('d', 64), now(), now() + interval '1 hour')`,
            [otraEmpresa, ajena],
          ),
        );
        expect(insercion).toBe('42501');
      } finally {
        await cliente.query('ROLLBACK');
        await cliente.end();
      }
    });
  });

  describe('migración', function () {
    async function reaplicar(cliente: pg.PoolClient, antes: string[]) {
      await cliente.query('DROP TABLE "enlaces_cuenta" CASCADE');
      await cliente.query('DROP FUNCTION "enlaces_cuenta_proteger"()');
      await cliente.query('DROP FUNCTION "vigencia_enlace_cuenta"("proposito_enlace_cuenta")');
      await cliente.query('DROP TYPE "proposito_enlace_cuenta" CASCADE');
      await cliente.query('DROP TRIGGER "usuarios_correo_verificacion" ON "usuarios"');
      await cliente.query('DROP FUNCTION "usuarios_correo_verificacion"()');
      await cliente.query('ALTER TABLE "usuarios" DROP COLUMN "correo_verificado_en"');
      await cliente.query('DROP INDEX "usuarios_correo_normalizado_key"');
      for (const sentencia of antes) {
        await cliente.query(sentencia);
      }
      await cliente.query(readFileSync(MIGRACION, 'utf8'));
    }

    it('aplicada sobre datos existentes deja todos los correos sin verificar', async function () {
      const id = await crearCuenta(correoUnico('existente'));
      await marcarVerificado(id);
      const cliente = await poolPropietario().connect();
      try {
        await cliente.query('BEGIN');
        await reaplicar(cliente, []);
        const { rows } = await cliente.query<{ total: number }>(
          'SELECT count(*)::int AS "total" FROM usuarios WHERE correo_verificado_en IS NOT NULL',
        );
        expect(rows[0].total).toBe(0);
      } finally {
        await cliente.query('ROLLBACK');
        cliente.release();
      }
    });

    it('se detiene sin cambiar nada si dos cuentas de una empresa chocan al normalizar el correo', async function () {
      const correo = correoUnico('choque');
      const primera = await crearCuenta(correo);
      const segunda = await crearCuenta(correoUnico('segunda'));
      const cliente = await poolPropietario().connect();
      try {
        await cliente.query('BEGIN');
        const error = await codigoDeError(
          reaplicar(cliente, [
            `UPDATE usuarios SET correo = '${correo.toUpperCase()}' WHERE id = ${segunda}`,
          ]),
        );
        expect(error).toBe(UNICO);
      } finally {
        await cliente.query('ROLLBACK');
        cliente.release();
      }
      expect((await cuentaDe(primera)).correo).toBe(correo);
      const { rows } = await poolPropietario().query<{ existe: boolean }>(
        `SELECT to_regclass('public.enlaces_cuenta') IS NOT NULL AS "existe"`,
      );
      expect(rows[0].existe).toBe(true);
    });
  });
});
