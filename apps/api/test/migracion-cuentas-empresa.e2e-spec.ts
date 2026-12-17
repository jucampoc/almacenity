import 'dotenv/config';
import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { hash } from 'bcryptjs';
import type pg from 'pg';
import request from 'supertest';
import type { RolDeSemilla } from './../prisma/roles-predeterminados';
import { AppModule } from './../src/app.module';
import { configurarAplicacion } from './../src/comun/configurar-aplicacion';
import { BuzonLocalCorreo } from './../src/comun/correo/buzon-local-correo';
import {
  CORREO_TRANSACCIONAL,
  ErrorCorreoTransaccional,
} from './../src/comun/correo/correo-transaccional';
import type { PrismaClient } from './../src/generated/prisma/client';
import { PrismaService } from './../src/prisma/prisma.service';
import { TareasCuentasService } from './../src/seguridad/cuentas/tareas-cuentas';
import { LimitesEnlacesService } from './../src/seguridad/enlaces/limites-enlaces.service';
import {
  MENSAJE_EMPRESA_NO_MIGRABLE,
  MENSAJE_EMPRESA_SUSPENDIDA,
  MENSAJE_MIGRACION_EN_CURSO,
  MENSAJE_ORIGEN_DATOS,
  MENSAJE_SIN_MIGRACION,
  MigracionCuentasService,
} from './../src/seguridad/migracion-cuentas/migracion-cuentas.service';
import { SeguridadModule } from './../src/seguridad/seguridad.module';
import { intentar } from './aislamiento/sql-revertido';
import {
  CONTRASENA_EMPRESA_B,
  HOST_EMPRESA_B,
  limpiarEmpresaB,
  sembrarEmpresaB,
  type SemillaEmpresaB,
} from './aislamiento/semilla-empresa-b';
import {
  cookieDeSesionCentral,
  datosActivacion,
  enlaceRecibido,
  enrolarTotp,
  entrarCentral,
  mensajesPara,
  peticionCentral,
} from './cuentas-e2e';
import { hostDeEmpresa } from './dominio-e2e';
import { desactivarMfaAutomatico, reactivarMfaAutomatico } from './mfa-automatico-e2e';
import { asignacionDeRol, clientePropietario, poolPropietario } from './propietario';

const DOMINIO = 'aislamiento-b.prueba';
const CONTRASENA_NUEVA = 'clave-migracion-e2e-1';
const CONTRASENA_PRINCIPAL = 'clave-migracion-principal';
const FICTICIOS = { datosFicticios: true, copiaReferencia: null };
const HORAS_72_MS = 72 * 60 * 60_000;
const MIGRACIONES = join(__dirname, '../prisma/migrations');
const REVERSION = join(
  __dirname,
  '../prisma/reversiones/20270202130000_migracion_cuentas_empresa.sql',
);
const TABLAS_MIGRACION = [
  'comprobaciones_migracion_cuentas',
  'migraciones_cuentas_detalle',
  'migraciones_cuentas',
];
const TABLAS_CONSERVADAS = [
  'clientes',
  'pedidos',
  'pedido_detalles',
  'facturas',
  'pagos',
  'movimientos_inventario',
  'usuario_permisos_historial',
  'roles',
  'rol_permisos',
];

interface FilaCuenta {
  correo: string | null;
  telefono: string | null;
  verificada: boolean;
  activo: boolean;
  activadaEn: Date | null;
  contrasenaHash: string | null;
  rolId: number;
  clase: string;
  empresaId: number;
}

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

function migracion(nombre: string): string {
  return readFileSync(join(MIGRACIONES, nombre, 'migration.sql'), 'utf8');
}

async function esquema(cliente: pg.PoolClient): Promise<string[]> {
  const { rows } = await cliente.query<{ linea: string }>(
    `SELECT 'columna ' || table_name || '.' || column_name || ' ' || udt_name || ' ' || is_nullable AS linea
       FROM information_schema.columns WHERE table_schema = 'public'
     UNION ALL SELECT 'restriccion ' || conrelid::regclass || ' ' || conname || ' ' || pg_get_constraintdef(oid)
       FROM pg_constraint WHERE connamespace = 'public'::regnamespace
     UNION ALL SELECT 'indice ' || indexdef FROM pg_indexes WHERE schemaname = 'public'
     UNION ALL SELECT 'trigger ' || pg_get_triggerdef(oid) FROM pg_trigger WHERE NOT tgisinternal
     UNION ALL SELECT 'politica ' || tablename || ' ' || policyname || ' ' || coalesce(qual, '') || ' ' || coalesce(with_check, '')
       FROM pg_policies WHERE schemaname = 'public'
     UNION ALL SELECT 'rls ' || relname || ' ' || relrowsecurity || relforcerowsecurity
       FROM pg_class WHERE relnamespace = 'public'::regnamespace AND relkind = 'r'
     UNION ALL SELECT 'funcion ' || p.oid::regprocedure || ' ' || md5(p.prosrc) || ' ' || coalesce(p.proacl, acldefault('f', p.proowner))::text
       FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace
     UNION ALL SELECT 'enum ' || t.typname || ' ' || string_agg(e.enumlabel, ',' ORDER BY e.enumsortorder)
       FROM pg_type t JOIN pg_enum e ON e.enumtypid = t.oid GROUP BY t.typname`,
  );
  return rows
    .map(function (fila) {
      return fila.linea;
    })
    .sort();
}

describe('Migración de cuentas por empresa (D134, D147, e2e)', function () {
  let app: NestExpressApplication;
  let prisma: PrismaClient;
  let buzon: BuzonLocalCorreo;
  let migraciones: MigracionCuentasService;
  let limites: LimitesEnlacesService;
  let b: SemillaEmpresaB;
  let codigoB: string;
  let codigoPrincipal: string;
  let sinCorreo: { id: number; telefono: string };
  let noValida: { id: number; telefono: string };
  let inactiva: { id: number; telefono: string };
  let verificada: { id: number; telefono: string };
  let pendiente: number;
  let gemela: { id: number; telefono: string; correo: string };
  let filasIniciales: Record<string, string>;
  let telefonos = 500;

  function correoDe(rol: string): string {
    return `${rol}@${DOMINIO}`;
  }

  async function crearCuenta(
    empresaId: number,
    rol: RolDeSemilla,
    datos: { correo?: string | null; activo?: boolean; telefono?: string },
    contrasena = CONTRASENA_EMPRESA_B,
  ) {
    telefonos += 1;
    const telefono = datos.telefono ?? `3990098${telefonos}`;
    const { id } = await prisma.usuario.create({
      data: {
        nombre: `Cuenta ficticia ${telefonos}`,
        telefono,
        correo: datos.correo ?? null,
        activo: datos.activo ?? true,
        contrasenaHash: await hash(contrasena, 4),
        ...(await asignacionDeRol(rol, empresaId)),
      },
    });
    return { id, telefono };
  }

  async function cuenta(id: number): Promise<FilaCuenta> {
    const { rows } = await poolPropietario().query<FilaCuenta>(
      `SELECT correo, telefono, correo_verificado_en IS NOT NULL AS verificada, activo,
              activada_en AS "activadaEn", contrasena_hash AS "contrasenaHash", rol_id AS "rolId",
              clase::text AS clase, empresa_id AS "empresaId"
       FROM usuarios WHERE id = $1`,
      [id],
    );
    return rows[0];
  }

  async function filas(empresaId: number): Promise<Record<string, string>> {
    const resultado: Record<string, string> = {};
    for (const tabla of TABLAS_CONSERVADAS) {
      const { rows } = await poolPropietario().query<{ huella: string }>(
        `SELECT count(*) || ':' || md5(coalesce(string_agg(to_jsonb(t)::text, '|' ORDER BY t.id), '')) AS huella
         FROM "${tabla}" t WHERE empresa_id = $1`,
        [empresaId],
      );
      resultado[tabla] = rows[0].huella;
    }
    return resultado;
  }

  async function enlaces(usuarioId: number) {
    const { rows } = await poolPropietario().query<{
      vigenciaMs: number;
      usado: boolean;
      invalidado: boolean;
    }>(
      `SELECT (extract(epoch FROM vence_en - creado_en) * 1000)::int AS "vigenciaMs",
              usado_en IS NOT NULL AS usado, invalidado_en IS NOT NULL AS invalidado
       FROM enlaces_cuenta WHERE usuario_id = $1 AND proposito = 'migracion_cuenta' ORDER BY id`,
      [usuarioId],
    );
    return rows;
  }

  function aceptar(enlace: { codigoEmpresa: string; token: string }) {
    return peticionCentral(app, 'post', '/api/seguridad/activacion').send(
      datosActivacion(enlace, CONTRASENA_NUEVA),
    );
  }

  function entrarPorTelefono(telefono: string, contrasena: string, host = HOST_EMPRESA_B) {
    return request(app.getHttpServer())
      .post('/api/seguridad/iniciar-sesion')
      .set('Host', host)
      .send({ telefono, contrasena });
  }

  async function asignarCodigo(empresaId: number): Promise<string> {
    const codigo = `migracion-${randomBytes(4).toString('hex')}`;
    await poolPropietario().query(
      `INSERT INTO codigos_empresa (codigo, empresa_id, origen) VALUES ($1, $2, 'alta')`,
      [codigo, empresaId],
    );
    await poolPropietario().query('UPDATE empresas SET codigo_empresa = $1 WHERE id = $2', [
      codigo,
      empresaId,
    ]);
    return codigo;
  }

  async function borrarRegistros(): Promise<void> {
    const cliente = await poolPropietario().connect();
    try {
      await cliente.query('BEGIN');
      for (const tabla of TABLAS_MIGRACION) {
        await cliente.query(`ALTER TABLE ${tabla} DISABLE TRIGGER USER`);
        await cliente.query(`DELETE FROM ${tabla}`);
        await cliente.query(`ALTER TABLE ${tabla} ENABLE TRIGGER USER`);
      }
      await cliente.query("DELETE FROM enlaces_cuenta WHERE proposito = 'migracion_cuenta'");
      await cliente.query('COMMIT');
    } catch (error) {
      await cliente.query('ROLLBACK');
      throw error;
    } finally {
      cliente.release();
    }
  }

  function ejecutarOrden(...argumentos: string[]) {
    const resultado = spawnSync(
      process.execPath,
      [
        resolve(__dirname, '../../../node_modules/ts-node/dist/bin.js'),
        'prisma/migrar-cuentas.ts',
        ...argumentos,
      ],
      { cwd: resolve(__dirname, '..'), env: process.env, encoding: 'utf8' },
    );
    return { codigo: resultado.status, salida: `${resultado.stdout}${resultado.stderr}` };
  }

  beforeAll(async function () {
    desactivarMfaAutomatico();
    buzon = new BuzonLocalCorreo('test');
    const modulo = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(CORREO_TRANSACCIONAL)
      .useValue(buzon)
      .compile();
    app = modulo.createNestApplication<NestExpressApplication>();
    configurarAplicacion(app);
    await app.init();
    migraciones = app.get(MigracionCuentasService, { strict: false });
    limites = app.select(SeguridadModule).get(LimitesEnlacesService, { strict: true });
    prisma = clientePropietario();
    b = await sembrarEmpresaB(prisma);
    const { rows } = await poolPropietario().query<{ codigo: string | null }>(
      'SELECT codigo_empresa AS codigo FROM empresas WHERE id IN (1, $1) ORDER BY id',
      [b.empresaId],
    );
    codigoPrincipal = rows[0].codigo as string;
    codigoB = rows[1].codigo ?? (await asignarCodigo(b.empresaId));
    sinCorreo = await crearCuenta(b.empresaId, 'empacador', {});
    noValida = await crearCuenta(b.empresaId, 'empacador', { correo: 'sin-arroba' });
    inactiva = await crearCuenta(b.empresaId, 'empacador', {
      correo: correoDe('inactiva'),
      activo: false,
    });
    verificada = await crearCuenta(b.empresaId, 'empacador', { correo: correoDe('verificada') });
    await poolPropietario().query(
      'UPDATE usuarios SET correo_verificado_en = now() WHERE id = $1',
      [verificada.id],
    );
    pendiente = (
      await prisma.usuario.create({
        data: {
          nombre: 'Cuenta pendiente',
          correo: correoDe('pendiente'),
          activo: false,
          activadaEn: null,
          ...(await asignacionDeRol('empacador', b.empresaId)),
        },
      })
    ).id;
    gemela = {
      ...(await crearCuenta(
        1,
        'empacador',
        { correo: correoDe('empacador'), telefono: b.usuarios.empacador.telefono },
        CONTRASENA_PRINCIPAL,
      )),
      correo: correoDe('empacador'),
    };
    filasIniciales = await filas(b.empresaId);
  });

  afterAll(async function () {
    reactivarMfaAutomatico();
    await borrarRegistros();
    await prisma.usuario.deleteMany({ where: { id: gemela.id } });
    await limpiarEmpresaB(prisma);
    await app.close();
  });

  it('el esquema se puede revertir antes de usarlo y volver a aplicar queda igual', async function () {
    await enTransaccionRevertida(async function (cliente) {
      const antes = await esquema(cliente);
      await cliente.query(readFileSync(REVERSION, 'utf8'));
      const revertido = await esquema(cliente);

      expect(revertido.join('\n')).not.toMatch(/migraci[oó]n(es)?_(cuentas?|migracion)/);
      expect(
        antes.filter(function (linea) {
          return !revertido.includes(linea) && !/migraci/.test(linea);
        }),
      ).toEqual([]);
      const vigencia =
        /CREATE OR REPLACE FUNCTION "vigencia_enlace_cuenta"[^$]*\$\$[^$]*\$\$;/.exec(
          migracion('20270201120000_vigencia_enlace_registro'),
        ) as RegExpExecArray;
      await cliente.query(vigencia[0]);
      expect(await esquema(cliente)).toEqual(revertido);

      await cliente.query(migracion('20270202120000_proposito_migracion_cuenta'));
      await cliente.query(migracion('20270202130000_migracion_cuentas_empresa'));
      expect(await esquema(cliente)).toEqual(antes);
    });
  });

  describe('preparar', function () {
    it('se detiene sin declarar el origen de los datos, con un código que no existe o con la empresa suspendida', async function () {
      await expect(migraciones.preparar('no-existe', FICTICIOS)).rejects.toThrow(
        MENSAJE_EMPRESA_NO_MIGRABLE,
      );
      await expect(
        migraciones.preparar(codigoB, { datosFicticios: false, copiaReferencia: null }),
      ).rejects.toThrow(MENSAJE_ORIGEN_DATOS);
      await expect(migraciones.invitar(codigoB)).rejects.toThrow(MENSAJE_SIN_MIGRACION);
      await expect(migraciones.revertir(codigoB)).rejects.toThrow(MENSAJE_SIN_MIGRACION);

      await prisma.empresa.update({ where: { id: b.empresaId }, data: { activa: false } });
      await expect(migraciones.preparar(codigoB, FICTICIOS)).rejects.toThrow(
        MENSAJE_EMPRESA_SUSPENDIDA,
      );
      await prisma.empresa.update({ where: { id: b.empresaId }, data: { activa: true } });
    });

    it('clasifica las cuentas sin cambiarlas y bloquea las que no tienen un correo utilizable', async function () {
      const antes = await cuenta(sinCorreo.id);

      const estado = await migraciones.preparar(codigoB, FICTICIOS);

      expect(estado).toMatchObject({
        correcta: true,
        situaciones: {
          invitable: 5,
          sin_correo: 1,
          correo_no_valido: 1,
          verificada: 1,
          inactiva: 1,
          pendiente_activacion: 1,
        },
        enRevision: [sinCorreo.id, noValida.id],
        verificadasSinAceptaciones: [verificada.id],
        invitacionesVigentes: 0,
      });
      expect(await cuenta(sinCorreo.id)).toEqual(antes);
      expect((await cuenta(b.usuarios.cliente.id)).verificada).toBe(false);
      expect(await filas(b.empresaId)).toEqual(filasIniciales);
      expect(buzon.mensajes()).toEqual([]);
      const { rows } = await poolPropietario().query(
        `SELECT usuario_id AS usuario, cliente_id AS cliente FROM migraciones_cuentas_detalle
         WHERE empresa_id = $1 AND cliente_id IS NOT NULL`,
        [b.empresaId],
      );
      expect(rows).toEqual([{ usuario: b.usuarios.cliente.id, cliente: b.clienteId }]);
    });

    it('solo admite una migración en curso por empresa, también si se piden dos a la vez', async function () {
      await expect(migraciones.preparar(codigoB, FICTICIOS)).rejects.toThrow(
        MENSAJE_MIGRACION_EN_CURSO,
      );
      const intentos = await Promise.allSettled([
        migraciones.preparar(codigoPrincipal, FICTICIOS),
        migraciones.preparar(codigoPrincipal, FICTICIOS),
      ]);
      expect(
        intentos
          .map(function (intento) {
            return intento.status;
          })
          .sort(),
      ).toEqual(['fulfilled', 'rejected']);
    });
  });

  describe('invitar', function () {
    it('si un envío falla, anula esa invitación y se detiene; al repetir continúa', async function () {
      const espia = jest
        .spyOn(buzon, 'enviar')
        .mockRejectedValueOnce(new ErrorCorreoTransaccional('Fallo de prueba'));
      const resultado = await migraciones.invitar(codigoB);
      espia.mockRestore();

      expect(resultado).toEqual({
        enviadas: 0,
        yaInvitadas: 0,
        restantes: 5,
        motivo: 'envio_fallido',
      });
      const { rows } = await poolPropietario().query<{ vigentes: number; total: number }>(
        `SELECT count(*) FILTER (WHERE invalidado_en IS NULL)::int AS vigentes, count(*)::int AS total
         FROM enlaces_cuenta WHERE empresa_id = $1 AND proposito = 'migracion_cuenta'`,
        [b.empresaId],
      );
      expect(rows).toEqual([{ vigentes: 0, total: 1 }]);
    });

    it('respeta la capacidad de correos de la empresa y retoma lo que faltaba sin repetir', async function () {
      const limitesEmision = limites.limitesEmision as { empresa: number };
      const anterior = limitesEmision.empresa;
      limitesEmision.empresa = 3;
      const parcial = await migraciones.invitar(codigoB);
      limitesEmision.empresa = anterior;
      const completa = await migraciones.invitar(codigoB);

      expect(parcial).toEqual({
        enviadas: 2,
        yaInvitadas: 0,
        restantes: 3,
        motivo: 'capacidad',
      });
      expect(completa).toEqual({ enviadas: 3, yaInvitadas: 2, restantes: 0, motivo: 'completo' });
      expect(await migraciones.invitar(codigoB)).toEqual({
        enviadas: 0,
        yaInvitadas: 5,
        restantes: 0,
        motivo: 'completo',
      });
    });

    it('cada cuenta con correo recibe un solo enlace de 72 horas de su empresa y nadie más', async function () {
      for (const rol of ['dueno', 'encargada', 'empacador', 'distribuidor', 'cliente'] as const) {
        expect(mensajesPara(buzon, correoDe(rol))).toHaveLength(1);
        expect(enlaceRecibido(buzon, correoDe(rol))).toMatchObject({
          codigoEmpresa: codigoB,
          ruta: '/activar-cuenta',
        });
        expect((await enlaces(b.usuarios[rol].id)).pop()).toEqual({
          vigenciaMs: HORAS_72_MS,
          usado: false,
          invalidado: false,
        });
      }
      expect(buzon.mensajes()).toHaveLength(5);
      for (const id of [sinCorreo.id, noValida.id, inactiva.id, verificada.id, pendiente]) {
        expect(await enlaces(id)).toEqual([]);
      }
      expect(await enlaces(gemela.id)).toEqual([]);
      expect((await cuenta(b.usuarios.empacador.id)).verificada).toBe(false);
    });
  });

  describe('aceptar', function () {
    it('el código de otra empresa no sirve, ni gasta el enlace', async function () {
      const enlace = enlaceRecibido(buzon, correoDe('empacador'));
      await aceptar({ ...enlace, codigoEmpresa: codigoPrincipal }).expect(400);
      expect((await cuenta(gemela.id)).verificada).toBe(false);
      expect((await enlaces(b.usuarios.empacador.id)).pop()).toMatchObject({ usado: false });
    });

    it('dos aceptaciones a la vez: solo una vale, y la cuenta de la otra empresa no cambia', async function () {
      const id = b.usuarios.empacador.id;
      const antes = await cuenta(id);
      const otra = await cuenta(gemela.id);
      const enlace = enlaceRecibido(buzon, correoDe('empacador'));

      const respuestas = await Promise.all([aceptar(enlace), aceptar(enlace)]);

      expect(
        respuestas
          .map(function (respuesta) {
            return respuesta.status;
          })
          .sort(),
      ).toEqual([200, 400]);
      const despues = await cuenta(id);
      expect(despues).toEqual({
        ...antes,
        verificada: true,
        contrasenaHash: expect.stringMatching(/^\$argon2id\$/) as string,
      });
      expect(await cuenta(gemela.id)).toEqual(otra);
      await entrarCentral(app, codigoB, correoDe('empacador'), CONTRASENA_NUEVA).expect(200);
      await entrarCentral(app, codigoPrincipal, correoDe('empacador'), CONTRASENA_NUEVA).expect(
        401,
      );
      await entrarPorTelefono(
        gemela.telefono,
        CONTRASENA_PRINCIPAL,
        hostDeEmpresa('principal'),
      ).expect(200);
      await entrarPorTelefono(gemela.telefono, CONTRASENA_NUEVA).expect(200);
      await entrarPorTelefono(gemela.telefono, CONTRASENA_EMPRESA_B).expect(401);
    });

    it('el cliente conserva su perfil y sus pedidos, y los consulta con la sesión central', async function () {
      const id = b.usuarios.cliente.id;
      const enlace = enlaceRecibido(buzon, correoDe('cliente'));
      const consulta = await peticionCentral(app, 'post', '/api/seguridad/activacion/consultar')
        .send({ codigoEmpresa: codigoB, token: enlace.token })
        .expect(200);
      expect(JSON.stringify(consulta.body)).not.toContain(b.usuarios.cliente.telefono);

      const aceptada = await aceptar(enlace).expect(200);

      const sesion = {
        cookie: cookieDeSesionCentral(aceptada) as string,
        codigoEmpresa: codigoB,
      };
      const pedidos = await peticionCentral(app, 'get', '/api/ventas/mis-pedidos', sesion).expect(
        200,
      );
      expect(
        (pedidos.body as { pedidos: { numero: number }[] }).pedidos.map(function (pedido) {
          return pedido.numero;
        }),
      ).toEqual([b.pedidoNumero]);
      expect(await filas(b.empresaId)).toEqual(filasIniciales);
      const { rows } = await poolPropietario().query(
        `SELECT finalidad::text FROM aceptaciones_cuenta WHERE usuario_id = $1 ORDER BY 1`,
        [id],
      );
      expect(rows).toEqual([{ finalidad: 'aviso_tratamiento' }, { finalidad: 'terminos' }]);
    });

    it('un Administrador debe completar el MFA antes de tener sesión', async function () {
      const aceptada = await aceptar(enlaceRecibido(buzon, correoDe('dueno'))).expect(200);
      expect(cookieDeSesionCentral(aceptada)).toBeNull();
      const { mfa } = aceptada.body as { mfa: { token: string; requiere: string } };
      expect(mfa.requiere).toBe('enrolamiento');
      const { respuesta } = await enrolarTotp(app, mfa.token);
      const cookie = cookieDeSesionCentral(respuesta) as string;
      await peticionCentral(app, 'get', '/api/seguridad/perfil', {
        cookie,
        codigoEmpresa: codigoB,
      }).expect(200);
    });

    it('un enlace vencido no verifica el correo y la cuenta se puede invitar otra vez', async function () {
      const id = b.usuarios.encargada.id;
      const enlace = enlaceRecibido(buzon, correoDe('encargada'));
      const cliente = await poolPropietario().connect();
      try {
        await cliente.query('BEGIN');
        await cliente.query('ALTER TABLE enlaces_cuenta DISABLE TRIGGER USER');
        await cliente.query(
          `UPDATE enlaces_cuenta SET creado_en = creado_en - interval '73 hours',
             vence_en = vence_en - interval '73 hours'
           WHERE usuario_id = $1 AND proposito = 'migracion_cuenta' AND invalidado_en IS NULL`,
          [id],
        );
        await cliente.query('ALTER TABLE enlaces_cuenta ENABLE TRIGGER USER');
        await cliente.query('COMMIT');
      } finally {
        cliente.release();
      }
      await aceptar(enlace).expect(400);
      expect((await cuenta(id)).verificada).toBe(false);
      expect(await migraciones.invitar(codigoB)).toMatchObject({ enviadas: 1, yaInvitadas: 1 });
      expect(enlaceRecibido(buzon, correoDe('encargada')).token).not.toBe(enlace.token);
    });
  });

  describe('cuentas bloqueadas', function () {
    it('sin correo verificado no hay acceso central y el acceso por teléfono sigue igual', async function () {
      for (const correo of [correoDe('encargada'), 'sin-arroba', correoDe('inactiva')]) {
        const respuesta = await entrarCentral(app, codigoB, correo, CONTRASENA_EMPRESA_B);
        expect([400, 401]).toContain(respuesta.status);
      }
      await entrarPorTelefono(noValida.telefono, CONTRASENA_EMPRESA_B).expect(200);
      expect(await cuenta(noValida.id)).toMatchObject({ correo: 'sin-arroba', verificada: false });
    });

    it('una cuenta sin correo lo agrega con su sesión y contraseña, y solo vale al confirmarlo', async function () {
      const nuevo = `agregado@${DOMINIO}`;
      const sesion = await entrarPorTelefono(sinCorreo.telefono, CONTRASENA_EMPRESA_B).expect(200);
      const { tokenAcceso } = sesion.body as { tokenAcceso: string };
      await request(app.getHttpServer())
        .post('/api/seguridad/perfil/correo')
        .set('Host', HOST_EMPRESA_B)
        .set('Authorization', `Bearer ${tokenAcceso}`)
        .send({ correoNuevo: nuevo, contrasena: CONTRASENA_EMPRESA_B })
        .expect(202);
      await app.get(TareasCuentasService, { strict: false }).esperar();
      expect((await cuenta(sinCorreo.id)).correo).toBeNull();

      await peticionCentral(app, 'post', '/api/seguridad/correo-acceso/confirmar')
        .send({ codigoEmpresa: codigoB, token: enlaceRecibido(buzon, nuevo).token })
        .expect(200);

      expect(await cuenta(sinCorreo.id)).toMatchObject({ correo: nuevo, verificada: true });
      const estado = await migraciones.comprobar(codigoB);
      expect(estado.enRevision).toEqual([noValida.id]);
      expect(estado.verificadasSinAceptaciones).toEqual([sinCorreo.id, verificada.id]);
    });
  });

  describe('comprobar', function () {
    it('confirma que usuarios, perfiles, pedidos e historial siguen iguales', async function () {
      expect(await migraciones.comprobar(codigoB)).toMatchObject({
        correcta: true,
        tablasDistintas: [],
        perfilesCambiados: [],
        situaciones: { verificada: 5, invitable: 2, correo_no_valido: 1 },
        invitacionesVigentes: 2,
      });
      expect(await filas(b.empresaId)).toEqual(filasIniciales);
    });

    it('detecta un pedido alterado y un perfil que cambió de cuenta', async function () {
      const pool = poolPropietario();
      await pool.query('UPDATE pedidos SET creado_por = $2 WHERE id = $1', [
        b.pedidoId,
        b.usuarios.dueno.id,
      ]);
      const alterado = await migraciones.comprobar(codigoB);
      await pool.query('UPDATE pedidos SET creado_por = $2 WHERE id = $1', [
        b.pedidoId,
        b.usuarios.encargada.id,
      ]);
      expect(alterado).toMatchObject({ correcta: false, tablasDistintas: ['pedidos'] });

      const cambiarPerfil = async function (usuarioId: number) {
        const cliente = await pool.connect();
        try {
          await cliente.query('BEGIN');
          await cliente.query('ALTER TABLE clientes DISABLE TRIGGER USER');
          await cliente.query('UPDATE clientes SET usuario_id = $2 WHERE id = $1', [
            b.clienteId,
            usuarioId,
          ]);
          await cliente.query('ALTER TABLE clientes ENABLE TRIGGER USER');
          await cliente.query('COMMIT');
        } finally {
          cliente.release();
        }
      };
      await cambiarPerfil(b.usuarios.distribuidor.id);
      const reasignado = await migraciones.comprobar(codigoB);
      await cambiarPerfil(b.usuarios.cliente.id);
      expect(reasignado).toMatchObject({ correcta: false, perfilesCambiados: [b.clienteId] });
      expect((await migraciones.comprobar(codigoB)).correcta).toBe(true);
    });
  });

  it('el registro es inmutable y cada empresa solo ve el suyo', async function () {
    const servicio = app.get(PrismaService);
    const vistas = await servicio.enEmpresaDeSesion(1, function (tx) {
      return tx.$queryRaw<{ empresa: number }[]>`
        SELECT DISTINCT empresa_id AS empresa FROM migraciones_cuentas_detalle
        UNION SELECT DISTINCT empresa_id FROM migraciones_cuentas
        UNION SELECT DISTINCT empresa_id FROM comprobaciones_migracion_cuentas`;
    });
    expect(vistas).toEqual([{ empresa: 1 }]);
    await enTransaccionRevertida(async function (cliente) {
      await cliente.query(`SELECT set_config('app.empresa_id', $1, true)`, [String(b.empresaId)]);
      for (const sentencia of [
        "UPDATE migraciones_cuentas SET copia_referencia = 'otra', datos_ficticios = false",
        'DELETE FROM migraciones_cuentas_detalle',
        "UPDATE migraciones_cuentas_detalle SET situacion = 'verificada'",
        'UPDATE comprobaciones_migracion_cuentas SET correcta = true',
        'DELETE FROM comprobaciones_migracion_cuentas',
        'DELETE FROM migraciones_cuentas',
      ]) {
        const error = await intentar(cliente, function () {
          return cliente.query(sentencia);
        });
        expect(error?.code).toBe('23514');
      }
    });
    const { rows } = await poolPropietario().query<{ texto: string }>(
      `SELECT resultados::text AS texto FROM comprobaciones_migracion_cuentas`,
    );
    expect(JSON.stringify(rows)).not.toContain(DOMINIO);
  });

  describe('revertir', function () {
    it('anula solo las invitaciones pendientes de esa empresa y conserva lo que cada persona completó', async function () {
      expect((await migraciones.invitar(codigoPrincipal)).motivo).toBe('completo');
      const completada = await cuenta(b.usuarios.empacador.id);
      const sinAceptar = await cuenta(b.usuarios.distribuidor.id);

      const { invitacionesAnuladas, estado } = await migraciones.revertir(codigoB);

      expect(invitacionesAnuladas).toBe(2);
      expect(estado).toMatchObject({ correcta: true, invitacionesVigentes: 0 });
      await aceptar(enlaceRecibido(buzon, correoDe('distribuidor'))).expect(400);
      expect(await cuenta(b.usuarios.distribuidor.id)).toEqual(sinAceptar);
      await entrarPorTelefono(b.usuarios.distribuidor.telefono, CONTRASENA_EMPRESA_B).expect(200);
      expect(await cuenta(b.usuarios.empacador.id)).toEqual(completada);
      await entrarCentral(app, codigoB, correoDe('empacador'), CONTRASENA_NUEVA).expect(200);
      expect(await filas(b.empresaId)).toEqual(filasIniciales);
      expect((await enlaces(gemela.id)).pop()).toMatchObject({ usado: false, invalidado: false });
      await expect(migraciones.invitar(codigoB)).rejects.toThrow(MENSAJE_SIN_MIGRACION);
    });

    it('la empresa se puede preparar otra vez y el esquema ya no se puede revertir', async function () {
      expect((await migraciones.preparar(codigoB, FICTICIOS)).situaciones).toMatchObject({
        verificada: 5,
        invitable: 2,
      });
      await enTransaccionRevertida(async function (cliente) {
        await expect(cliente.query(readFileSync(REVERSION, 'utf8'))).rejects.toThrow(
          'solo es posible antes de usarla',
        );
      });
    });
  });

  it('la orden de consola exige la base correcta y no muestra datos personales', function () {
    const base = new URL(process.env.DATABASE_URL as string).pathname.slice(1);
    const sinOrigen = ejecutarOrden('preparar', '--base', base, '--empresa', codigoB);
    expect(sinOrigen.codigo).toBe(1);
    expect(sinOrigen.salida).toContain('Uso:');
    const otraBase = ejecutarOrden('revertir', '--base', 'almacenity', '--empresa', codigoB);
    expect(otraBase.codigo).toBe(1);
    expect(otraBase.salida).toContain('no se hizo nada');
    const correcta = ejecutarOrden('comprobar', '--base', base, '--empresa', codigoB);
    expect(correcta.salida).toContain('Comprobación: correcta');
    expect(correcta.codigo).toBe(0);
    expect(correcta.salida).not.toMatch(/@|39900|postgres/);
  }, 120_000);
});
