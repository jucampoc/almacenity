import 'dotenv/config';
import { randomBytes } from 'node:crypto';
import { Logger } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test, TestingModule } from '@nestjs/testing';
import pg from 'pg';
import request from 'supertest';
import {
  CODIGO_REAUTENTICACION_PENDIENTE,
  type DetalleCasoReclamo,
  type PaginaCasosReclamo,
  type PaginaMisPedidos,
  type PaginaRechazosTelefono,
} from '@almacenity/tipos';
import { hashearContrasena } from './../prisma/aprovisionamiento-operadores';
import { AppModule } from './../src/app.module';
import { configurarAplicacion } from './../src/comun/configurar-aplicacion';
import { BuzonLocalCorreo } from './../src/comun/correo/buzon-local-correo';
import { CORREO_TRANSACCIONAL } from './../src/comun/correo/correo-transaccional';
import type { PrismaClient } from './../src/generated/prisma/client';
import { NOMBRE_COOKIE_SEGURA } from './../src/plataforma/autenticacion/cookie-sesion';
import { codigoTotp, pasoDeTiempo } from './../src/plataforma/mfa/totp';
import { hashDeIdentificadorSesion } from './../src/plataforma/sesiones/sesiones-plataforma.service';
import { TareasCuentasService } from './../src/seguridad/cuentas/tareas-cuentas';
import {
  limpiarEmpresaB,
  sembrarEmpresaB,
  type SemillaEmpresaB,
} from './aislamiento/semilla-empresa-b';
import { AutenticadorWebauthn, type OpcionesDesafio } from './autenticador-webauthn';
import {
  cookieDeSesionCentral,
  mensajesPara,
  peticionCentral,
  type SesionCentral,
} from './cuentas-e2e';
import {
  HOST_PLATAFORMA_E2E,
  hostDeEmpresa,
  ORIGEN_PLATAFORMA_E2E,
  TEXTOS_LEGALES_E2E,
} from './dominio-e2e';
import { clientePropietario, poolPropietario } from './propietario';

const FRASE = 'frase de acceso del soporte e2e';
const CONTRASENA = 'clave-soporte-e2e-1';
const DOMINIO_CORREO = 'soporte-e2e.prueba';
const PREFIJO_TELEFONO = '3990199';
const NOMBRE_PERFIL = 'Perfil reservado del soporte';
const MOTIVO = 'Prueba de control del contacto revisada';
const CHECK_INCUMPLIDO = '23514';
const PRIVILEGIO_INSUFICIENTE = '42501';
const VER = 'plataforma.reclamos.ver';
const REVISAR = 'plataforma.reclamos.revisar';
const APROBAR = 'plataforma.reclamos.aprobar';
const RECHAZOS = 'plataforma.rechazos_telefono.ver';
const PATRON_CODIGO = /\b([0-9]{6})\b/;

interface Operador {
  id: number;
  sesion: string;
  autenticador: AutenticadorWebauthn;
}

interface Cuenta {
  id: number;
  correo: string;
  sesion: SesionCentral;
}

interface Caso {
  id: number;
  perfilId: number;
  correo: string;
  anterior: Cuenta | null;
  reclamante: Cuenta;
}

function cookieOperador(respuesta: request.Response): string {
  const cabecera = respuesta.headers['set-cookie'] as unknown as string[] | undefined;
  const linea = (cabecera ?? []).find(function (texto) {
    return texto.startsWith(`${NOMBRE_COOKIE_SEGURA}=`);
  }) as string;
  return linea.slice(NOMBRE_COOKIE_SEGURA.length + 1).split(';')[0];
}

describe('Soporte central de reclamos y rechazos por teléfono (e2e)', function () {
  let app: NestExpressApplication;
  let prisma: PrismaClient;
  let buzon: BuzonLocalCorreo;
  let tareas: TareasCuentasService;
  let semillaB: SemillaEmpresaB;
  let codigoA: string;
  let creadorId: number;
  let hashFrase: string;
  let revisora: Operador;
  let aprobadora: Operador;
  const operadores: number[] = [];

  function enviar(ruta: string, sesion: string, cuerpo: object = {}) {
    return request(app.getHttpServer())
      .post(ruta)
      .set('Host', HOST_PLATAFORMA_E2E)
      .set('Origin', ORIGEN_PLATAFORMA_E2E)
      .set('Cookie', `${NOMBRE_COOKIE_SEGURA}=${sesion}`)
      .send(cuerpo);
  }

  function consultar(ruta: string, sesion: string) {
    return request(app.getHttpServer())
      .get(ruta)
      .set('Host', HOST_PLATAFORMA_E2E)
      .set('Cookie', `${NOMBRE_COOKIE_SEGURA}=${sesion}`);
  }

  async function crearOperador(permisos: string[]): Promise<{ id: number; correo: string }> {
    const correo = `soporte.${randomBytes(6).toString('hex')}@${DOMINIO_CORREO}`;
    const { rows } = await poolPropietario().query<{ id: number }>(
      `INSERT INTO operadores_plataforma (nombre, correo, contrasena_hash, correo_verificado_en, permisos, actualizado_en)
       VALUES ('Operador de soporte', $1, $2, now(), $3::text[], now()) RETURNING id`,
      [correo, hashFrase, permisos],
    );
    operadores.push(rows[0].id);
    return { id: rows[0].id, correo };
  }

  async function entrar(correo: string): Promise<string> {
    const respuesta = await request(app.getHttpServer())
      .post('/api/plataforma/sesion/iniciar')
      .set('Host', HOST_PLATAFORMA_E2E)
      .set('Origin', ORIGEN_PLATAFORMA_E2E)
      .send({ correo, contrasena: FRASE })
      .expect(200);
    return cookieOperador(respuesta);
  }

  async function operador(permisos: string[]): Promise<Operador> {
    const { id, correo } = await crearOperador(permisos);
    const inicial = await entrar(correo);
    const autenticador = new AutenticadorWebauthn(
      ORIGEN_PLATAFORMA_E2E,
      new URL(ORIGEN_PLATAFORMA_E2E).hostname,
    );
    const desafio = await enviar('/api/plataforma/mfa/passkeys/opciones-registro', inicial).expect(
      200,
    );
    const registro = await enviar('/api/plataforma/mfa/passkeys/registro', inicial, {
      respuesta: autenticador.registro(desafio.body as OpcionesDesafio),
    }).expect(200);
    return { id, sesion: cookieOperador(registro), autenticador };
  }

  async function reautenticar(persona: Operador): Promise<void> {
    const opciones = await enviar(
      '/api/plataforma/mfa/passkeys/opciones-reautenticacion',
      persona.sesion,
    ).expect(200);
    await enviar('/api/plataforma/mfa/passkeys/reautenticacion', persona.sesion, {
      respuesta: persona.autenticador.autenticacion(opciones.body as OpcionesDesafio),
    }).expect(204);
  }

  async function detalle(id: number, persona = revisora): Promise<DetalleCasoReclamo> {
    const respuesta = await consultar(`/api/plataforma/reclamos/${id}`, persona.sesion).expect(200);
    return respuesta.body as DetalleCasoReclamo;
  }

  async function revisar(id: number, decision = 'vincular', persona = revisora) {
    const { evidencia } = await detalle(id, persona);
    await reautenticar(persona);
    return enviar(`/api/plataforma/reclamos/${id}/revision`, persona.sesion, {
      decision,
      motivo: MOTIVO,
      evidenciaId: evidencia?.id ?? null,
    });
  }

  async function aprobar(id: number, decision = 'aprobada', persona = aprobadora) {
    const { revisionPorAprobar } = await detalle(id);
    await reautenticar(persona);
    return enviar(`/api/plataforma/reclamos/${id}/aprobacion`, persona.sesion, {
      revisionId: revisionPorAprobar?.id ?? 1,
      decision,
      motivo: MOTIVO,
    });
  }

  function codigoRecibido(correo: string): string {
    const recibidos = mensajesPara(buzon, correo).filter(function (recibido) {
      return PATRON_CODIGO.test(recibido.texto);
    });
    return (PATRON_CODIGO.exec(recibidos[recibidos.length - 1].texto) as RegExpExecArray)[1];
  }

  async function cuentaNueva(): Promise<Cuenta> {
    const correo = `cuenta.${randomBytes(5).toString('hex')}@${DOMINIO_CORREO}`;
    await peticionCentral(app, 'post', '/api/seguridad/registro-cliente')
      .send({ codigoEmpresa: codigoA, correo })
      .expect(202);
    await tareas.esperar();
    const verificada = await peticionCentral(
      app,
      'post',
      '/api/seguridad/registro-cliente/verificar',
    )
      .send({
        codigoEmpresa: codigoA,
        correo,
        nombre: 'Cliente del soporte',
        contrasena: CONTRASENA,
        codigo: codigoRecibido(correo),
        aceptaciones: {
          terminos: TEXTOS_LEGALES_E2E.terminos,
          avisoTratamiento: TEXTOS_LEGALES_E2E.avisoTratamiento,
        },
      })
      .expect(200);
    const { id } = await prisma.usuario.findFirstOrThrow({ where: { correo } });
    return {
      id,
      correo,
      sesion: { cookie: cookieDeSesionCentral(verificada) as string, codigoEmpresa: codigoA },
    };
  }

  async function perfilNuevo(correoContacto: string | null, telefono: string | null = null) {
    const { id } = await prisma.cliente.create({
      data: {
        empresaId: 1,
        nombre: NOMBRE_PERFIL,
        telefono,
        direccion: 'Dirección reservada 12',
        correoContacto,
      },
    });
    return id;
  }

  async function pedidoDe(perfilId: number): Promise<number> {
    const { rows } = await poolPropietario().query<{ numero: number }>(
      `INSERT INTO pedidos (empresa_id, numero, cliente_id, creado_por, total, actualizado_en)
       SELECT 1, coalesce(max(numero), 0) + 1, $1, $2, 987654, now() FROM pedidos
       WHERE empresa_id = 1 RETURNING numero`,
      [perfilId, creadorId],
    );
    return rows[0].numero;
  }

  async function demostrarContacto(cuenta: Cuenta, correo: string): Promise<boolean> {
    await peticionCentral(app, 'post', '/api/ventas/compra/reclamos/correo', cuenta.sesion)
      .send({ correo, confirmo: true })
      .expect(202);
    await tareas.esperar();
    const respuesta = await peticionCentral(
      app,
      'post',
      '/api/ventas/compra/reclamos/correo/confirmar',
      cuenta.sesion,
    )
      .send({ correo, codigo: codigoRecibido(correo) })
      .expect(200);
    return (respuesta.body as { vinculado: boolean }).vinculado;
  }

  async function casoDe(cuenta: Cuenta): Promise<number> {
    const { id } = await prisma.reclamoPerfilCliente.findFirstOrThrow({
      where: { usuarioId: cuenta.id },
      orderBy: { id: 'desc' },
    });
    return id;
  }

  async function casoConOtraCuenta(conPedidos: boolean): Promise<Caso> {
    const correo = `contacto.${randomBytes(5).toString('hex')}@${DOMINIO_CORREO}`;
    const perfilId = await perfilNuevo(correo);
    const anterior = await cuentaNueva();
    expect(await demostrarContacto(anterior, correo)).toBe(true);
    if (conPedidos) {
      await pedidoDe(perfilId);
    }
    const reclamante = await cuentaNueva();
    expect(await demostrarContacto(reclamante, correo)).toBe(false);
    return { id: await casoDe(reclamante), perfilId, correo, anterior, reclamante };
  }

  async function titular(perfilId: number): Promise<number | null> {
    return (await prisma.cliente.findUniqueOrThrow({ where: { id: perfilId } })).usuarioId;
  }

  async function decisiones(id: number): Promise<number> {
    return (await detalle(id)).revisiones.length;
  }

  async function empresaActiva(activa: boolean): Promise<void> {
    await poolPropietario().query('UPDATE empresas SET activa = $1 WHERE id = 1', [activa]);
  }

  async function limpiar(): Promise<void> {
    const cliente = await poolPropietario().connect();
    const cuentas = `SELECT id FROM usuarios WHERE correo LIKE '%@${DOMINIO_CORREO}'`;
    const perfiles = `SELECT id FROM clientes WHERE empresa_id = 1
      AND (nombre = '${NOMBRE_PERFIL}' OR usuario_id IN (${cuentas}))`;
    const reclamos = `SELECT id FROM reclamos_perfil_cliente WHERE usuario_id IN (${cuentas})`;
    try {
      await cliente.query('BEGIN');
      for (const tabla of ['aprobaciones_reclamo_operador', 'revisiones_reclamo_operador']) {
        await cliente.query(`ALTER TABLE ${tabla} DISABLE TRIGGER USER`);
      }
      await cliente.query(`DELETE FROM aprobaciones_reclamo_operador WHERE revision_id IN
        (SELECT id FROM revisiones_reclamo_operador WHERE reclamo_id IN (${reclamos}))`);
      await cliente.query(
        `DELETE FROM revisiones_reclamo_operador WHERE reclamo_id IN (${reclamos})`,
      );
      for (const tabla of ['aprobaciones_reclamo_operador', 'revisiones_reclamo_operador']) {
        await cliente.query(`ALTER TABLE ${tabla} ENABLE TRIGGER USER`);
      }
      await cliente.query(`DELETE FROM pedidos WHERE cliente_id IN (${perfiles})`);
      await cliente.query(`DELETE FROM sesiones_cuenta WHERE usuario_id IN (${cuentas})`);
      await cliente.query(`DELETE FROM aceptaciones_cuenta WHERE usuario_id IN (${cuentas})`);
      await cliente.query(`DELETE FROM clientes WHERE id IN (${perfiles})`);
      await cliente.query(`DELETE FROM usuarios WHERE id IN (${cuentas})`);
      await cliente.query('COMMIT');
    } catch (error) {
      await cliente.query('ROLLBACK');
      throw error;
    } finally {
      cliente.release();
    }
  }

  beforeAll(async function () {
    hashFrase = await hashearContrasena(FRASE);
    buzon = new BuzonLocalCorreo('test');
    const modulo: TestingModule = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(CORREO_TRANSACCIONAL)
      .useValue(buzon)
      .compile();
    app = modulo.createNestApplication<NestExpressApplication>();
    configurarAplicacion(app);
    await app.init();
    tareas = app.get(TareasCuentasService);
    prisma = clientePropietario();
    await limpiarEmpresaB(prisma);
    semillaB = await sembrarEmpresaB(prisma);
    const empresa = await prisma.empresa.findUniqueOrThrow({ where: { id: 1 } });
    codigoA = empresa.codigoEmpresa as string;
    creadorId = (
      await prisma.usuario.findFirstOrThrow({
        where: { empresaId: 1, rolAsignado: { rolOrigen: 'encargada' } },
      })
    ).id;
    revisora = await operador([VER, REVISAR, APROBAR]);
    aprobadora = await operador([VER, APROBAR]);
  });

  afterAll(async function () {
    await tareas.esperar();
    await limpiar();
    await limpiarEmpresaB(prisma);
    await app.close();
  });

  describe('permisos mínimos (D170)', function () {
    it('cada operación exige su propio permiso y ninguno de empresas la abre', async function () {
      const soloVer = await operador([VER]);
      const deEmpresas = await operador([
        'plataforma.empresas.ver',
        'plataforma.empresas.crear',
        'plataforma.empresas.subdominio',
        'plataforma.empresas.suspender',
      ]);
      const revision = { decision: 'no_resuelto', motivo: MOTIVO, evidenciaId: null };
      const aprobacion = { revisionId: 1, decision: 'aprobada', motivo: MOTIVO };

      await consultar('/api/plataforma/reclamos', soloVer.sesion).expect(200);
      await enviar('/api/plataforma/reclamos/1/revision', soloVer.sesion, revision).expect(403);
      await enviar('/api/plataforma/reclamos/1/aprobacion', soloVer.sesion, aprobacion).expect(403);
      await consultar('/api/plataforma/rechazos-telefono?empresaId=1', soloVer.sesion).expect(403);
      await consultar('/api/plataforma/empresas', soloVer.sesion).expect(403);
      await enviar('/api/plataforma/reclamos/1/revision', aprobadora.sesion, revision).expect(403);

      await consultar('/api/plataforma/reclamos', deEmpresas.sesion).expect(403);
      await consultar('/api/plataforma/reclamos/1', deEmpresas.sesion).expect(403);
      await enviar('/api/plataforma/reclamos/1/revision', deEmpresas.sesion, revision).expect(403);
      await consultar('/api/plataforma/rechazos-telefono?empresaId=1', deEmpresas.sesion).expect(
        403,
      );
    });

    it('la base no admite reclamos y empresas en el mismo operador', async function () {
      for (const permiso of [VER, REVISAR, APROBAR]) {
        await expect(crearOperador([permiso, 'plataforma.empresas.ver'])).rejects.toMatchObject({
          code: CHECK_INCUMPLIDO,
          constraint: 'operadores_plataforma_soporte_separado_check',
        });
      }
    });

    it('sin MFA completo no se consulta ni se decide', async function () {
      const { correo } = await crearOperador([VER, REVISAR]);
      const sesion = await entrar(correo);
      const respuesta = await consultar('/api/plataforma/reclamos', sesion).expect(403);
      expect(respuesta.body).toMatchObject({ codigo: 'MFA_PENDIENTE' });
      await enviar('/api/plataforma/reclamos/1/revision', sesion, {
        decision: 'no_resuelto',
        motivo: MOTIVO,
        evidenciaId: null,
      }).expect(403);
      await enviar('/api/plataforma/mfa/reautenticacion/totp', sesion, { codigo: '123456' }).expect(
        403,
      );
      expect(
        await conPlataforma(function (cliente) {
          return cliente.query('SELECT public.reautenticar_totp_operador($1, 1) AS valida', [
            hashDeIdentificadorSesion(sesion),
          ]);
        }),
      ).toMatchObject({ rows: [{ valida: false }] });
    });

    it('las cuentas de empresa no llegan al soporte, tampoco con su sesión en el origen reservado', async function () {
      const cuenta = await cuentaNueva();
      for (const host of [hostDeEmpresa('principal'), HOST_PLATAFORMA_E2E]) {
        const respuesta = await request(app.getHttpServer())
          .get('/api/plataforma/reclamos')
          .set('Host', host)
          .set('Cookie', cuenta.sesion.cookie)
          .set('X-Almacenity-Empresa', codigoA);
        expect([401, 403, 404]).toContain(respuesta.status);
        expect(JSON.stringify(respuesta.body)).not.toContain('casos');
      }
      const { rows } = await poolPropietario().query<{ total: number }>(
        `SELECT count(*)::int AS total FROM rol_permisos WHERE permiso LIKE 'plataforma.%'`,
      );
      expect(rows[0].total).toBe(0);
    });
  });

  async function conPlataforma<T>(operacion: (cliente: pg.Client) => Promise<T>): Promise<T> {
    const cliente = new pg.Client({ connectionString: process.env.DATABASE_URL_PLATAFORMA });
    await cliente.connect();
    try {
      return await operacion(cliente);
    } finally {
      await cliente.end();
    }
  }

  describe('reautenticación reciente (D170)', function () {
    it('sin reautenticarse, o con una vencida, no se decide; cada una sirve para una decisión', async function () {
      const perfilId = await perfilNuevo(null, `${PREFIJO_TELEFONO}001`);
      const { sesion, id } = await cuentaNueva();
      for (const telefono of [`${PREFIJO_TELEFONO}001`, `${PREFIJO_TELEFONO}002`]) {
        await peticionCentral(app, 'post', '/api/ventas/compra/reclamos', sesion)
          .send({ telefono, confirmo: true })
          .expect(202);
      }
      const casos = await prisma.reclamoPerfilCliente.findMany({
        where: { usuarioId: id },
        orderBy: { id: 'asc' },
      });
      const persona = await operador([VER, REVISAR]);
      const cerrar = function (caso: number) {
        return enviar(`/api/plataforma/reclamos/${caso}/revision`, persona.sesion, {
          decision: 'no_resuelto',
          motivo: MOTIVO,
          evidenciaId: null,
        });
      };

      const sinFactor = await cerrar(casos[0].id);
      expect(sinFactor.status).toBe(403);
      expect(sinFactor.body).toMatchObject({ codigo: CODIGO_REAUTENTICACION_PENDIENTE });

      await reautenticar(persona);
      await poolPropietario().query(
        `UPDATE sesiones_operador SET reautenticada_en = now() - interval '301 seconds'
         WHERE identificador_hash = $1`,
        [hashDeIdentificadorSesion(persona.sesion)],
      );
      expect((await cerrar(casos[0].id)).status).toBe(403);

      await reautenticar(persona);
      const cerrado = await cerrar(casos[0].id);
      expect(cerrado.body).toEqual({ id: casos[0].id, estado: 'no_resuelto' });
      expect((await cerrar(casos[1].id)).status).toBe(403);
      expect(await decisiones(casos[1].id)).toBe(0);
      expect(await titular(perfilId)).toBeNull();
    });

    it('con TOTP exige un código correcto y no reutilizado', async function () {
      const { correo, id } = await crearOperador([VER, REVISAR]);
      const inicial = await entrar(correo);
      const registro = await enviar('/api/plataforma/mfa/totp', inicial).expect(200);
      const { secreto } = registro.body as { secreto: string };
      const paso = pasoDeTiempo(Date.now());
      const confirmacion = await enviar('/api/plataforma/mfa/totp/confirmar', inicial, {
        codigo: codigoTotp(secreto, paso),
      }).expect(200);
      const sesion = cookieOperador(confirmacion);
      const ruta = '/api/plataforma/mfa/reautenticacion/totp';
      const reautenticada = async function () {
        const { rows } = await poolPropietario().query<{ si: boolean }>(
          'SELECT reautenticada_en IS NOT NULL AS si FROM sesiones_operador WHERE operador_id = $1 AND cerrada_en IS NULL',
          [id],
        );
        return rows[0].si;
      };

      const usado = await enviar(ruta, sesion, { codigo: codigoTotp(secreto, paso) });
      expect(usado.status).toBeGreaterThanOrEqual(400);
      expect(await reautenticada()).toBe(false);
      await enviar(ruta, sesion, { codigo: codigoTotp(secreto, paso + 1) }).expect(204);
      expect(await reautenticada()).toBe(true);
    });
  });

  describe('evidencia y revisión (D172)', function () {
    it('sin prueba de control el caso solo queda pendiente o se cierra sin resolver, con los perfiles separados', async function () {
      const telefono = `${PREFIJO_TELEFONO}010`;
      const perfilId = await perfilNuevo(null, telefono);
      const cuenta = await cuentaNueva();
      await peticionCentral(app, 'post', '/api/ventas/compra/reclamos', cuenta.sesion)
        .send({ telefono, confirmo: true })
        .expect(202);
      const id = await casoDe(cuenta);

      expect(await detalle(id)).toMatchObject({
        estado: 'pendiente',
        evidencia: null,
        impedimento: 'sin_evidencia',
      });
      const forzada = await revisar(id, 'vincular');
      expect(forzada.status).toBeGreaterThanOrEqual(400);
      expect(await titular(perfilId)).toBeNull();
      expect(await decisiones(id)).toBe(0);

      const cerrado = await revisar(id, 'no_resuelto');
      expect(cerrado.body).toEqual({ id, estado: 'no_resuelto' });
      expect(await titular(perfilId)).toBeNull();
      expect((await revisar(id, 'no_resuelto')).status).toBe(409);
    });

    it('con prueba y sin pedidos basta una revisión para revincular, y queda registrada', async function () {
      const caso = await casoConOtraCuenta(false);
      expect(await detalle(caso.id)).toMatchObject({
        perfilDeOtraCuenta: true,
        historialesDistintos: false,
        impedimento: null,
      });

      const revisado = await revisar(caso.id);
      expect(revisado.body).toEqual({ id: caso.id, estado: 'vinculado' });
      expect(await titular(caso.perfilId)).toBe(caso.reclamante.id);
      const { revisiones } = await detalle(caso.id);
      expect(revisiones).toEqual([
        {
          id: expect.any(Number) as number,
          decision: 'vincular',
          motivo: MOTIVO,
          evidencia: {
            tipo: 'codigo_correo_contacto',
            demostradaEn: expect.any(String) as string,
          },
          requiereSegundaAprobacion: false,
          revisadaPor: 'Operador de soporte',
          revisadaEn: expect.any(String) as string,
          aprobacion: null,
        },
      ]);
    });

    it('una cuenta que ya tiene perfil no se vincula a otro: queda bloqueado', async function () {
      const correo = `contacto.${randomBytes(5).toString('hex')}@${DOMINIO_CORREO}`;
      const perfilId = await perfilNuevo(correo);
      await pedidoDe(perfilId);
      const cuenta = await cuentaNueva();
      await peticionCentral(app, 'put', '/api/ventas/compra/perfil', cuenta.sesion)
        .send({ nombre: 'Con perfil propio', direccion: 'Calle 8' })
        .expect(200);
      const propio = await prisma.cliente.findFirstOrThrow({ where: { usuarioId: cuenta.id } });
      await pedidoDe(propio.id);
      expect(await demostrarContacto(cuenta, correo)).toBe(false);
      const id = await casoDe(cuenta);

      expect(await detalle(id)).toMatchObject({
        cuentaConPerfil: true,
        historialesDistintos: true,
        impedimento: 'cuenta_con_perfil',
      });
      const respuesta = await revisar(id);
      expect(respuesta.status).toBe(409);
      expect(respuesta.body).toMatchObject({ impedimento: 'cuenta_con_perfil' });
      expect(await titular(perfilId)).toBeNull();
      expect(await titular(propio.id)).toBe(cuenta.id);
      expect(await decisiones(id)).toBe(0);
    });

    it('no expone pedidos, contactos completos, teléfonos ni nombres de clientes', async function () {
      const caso = await casoConOtraCuenta(true);
      const lista = await consultar('/api/plataforma/reclamos', revisora.sesion).expect(200);
      const ficha = await consultar(`/api/plataforma/reclamos/${caso.id}`, revisora.sesion).expect(
        200,
      );
      expect(lista.headers['cache-control']).toBe('no-store');
      const texto = JSON.stringify([lista.body, ficha.body]);
      for (const reservado of [
        caso.correo,
        caso.reclamante.correo,
        caso.anterior?.correo as string,
        NOMBRE_PERFIL,
        'Dirección reservada',
        '987654',
        PREFIJO_TELEFONO,
      ]) {
        expect(texto).not.toContain(reservado);
      }
      expect(texto).not.toMatch(/"(pedidos?|total_pedidos|usuarioId|clienteId|telefono)":/);
      expect((ficha.body as DetalleCasoReclamo).correoEnmascarado).toBe(`c***@${DOMINIO_CORREO}`);
      const ids = (lista.body as PaginaCasosReclamo).casos.map(function (fila) {
        return Object.keys(fila).sort().join();
      });
      expect(new Set(ids).size).toBe(1);
      await conPlataforma(async function (cliente) {
        for (const tabla of ['pedidos', 'clientes', 'reclamos_perfil_cliente', 'usuarios']) {
          await expect(cliente.query(`SELECT 1 FROM ${tabla}`)).rejects.toMatchObject({
            code: PRIVILEGIO_INSUFICIENTE,
          });
        }
      });
    });
  });

  describe('segunda aprobación con historiales distintos (D96, D171)', function () {
    it('exige otra persona y solo entonces revincula, sin mover pedidos, y retira las promociones de la cuenta anterior', async function () {
      const caso = await casoConOtraCuenta(true);
      const anterior = caso.anterior as Cuenta;
      await prisma.autorizacionPromociones.create({
        data: {
          empresaId: 1,
          usuarioId: anterior.id,
          clienteId: caso.perfilId,
          canal: 'correo',
          version: 'version-de-prueba',
        },
      });
      const revisado = await revisar(caso.id);
      expect(revisado.body).toEqual({ id: caso.id, estado: 'por_aprobar' });
      expect(await titular(caso.perfilId)).toBe(anterior.id);

      const propia = await aprobar(caso.id, 'aprobada', revisora);
      expect(propia.status).toBe(403);
      expect(await titular(caso.perfilId)).toBe(anterior.id);

      const aprobado = await aprobar(caso.id);
      expect(aprobado.body).toEqual({ id: caso.id, estado: 'vinculado' });
      expect(await titular(caso.perfilId)).toBe(caso.reclamante.id);
      expect(await prisma.pedido.count({ where: { clienteId: caso.perfilId } })).toBe(1);
      const { rows } = await poolPropietario().query<{ distintas: boolean; fechada: boolean }>(
        `SELECT r.revisada_por <> a.resuelta_por AS distintas, a.resuelta_en IS NOT NULL AS fechada
         FROM aprobaciones_reclamo_operador a JOIN revisiones_reclamo_operador r ON r.id = a.revision_id
         WHERE r.reclamo_id = $1`,
        [caso.id],
      );
      expect(rows).toEqual([{ distintas: true, fechada: true }]);
      expect(
        await prisma.autorizacionPromociones.count({
          where: { clienteId: caso.perfilId, retiradaEn: null },
        }),
      ).toBe(0);

      const pedidos = await peticionCentral(
        app,
        'get',
        '/api/ventas/mis-pedidos',
        caso.reclamante.sesion,
      ).expect(200);
      expect((pedidos.body as PaginaMisPedidos).pedidos).toHaveLength(1);
      const deAnterior = await peticionCentral(
        app,
        'get',
        '/api/ventas/mis-pedidos',
        anterior.sesion,
      );
      expect(deAnterior.status).toBe(403);
    });

    it('la base tampoco admite que apruebe quien revisó ni un cambio de vínculo sin la aprobación', async function () {
      const caso = await casoConOtraCuenta(true);
      await revisar(caso.id);
      const { revisionPorAprobar } = await detalle(caso.id);
      await expect(
        poolPropietario().query(
          `INSERT INTO aprobaciones_reclamo_operador (revision_id, decision, motivo, resuelta_por)
           VALUES ($1, 'aprobada', $2, $3)`,
          [revisionPorAprobar?.id, MOTIVO, revisora.id],
        ),
      ).rejects.toMatchObject({ code: CHECK_INCUMPLIDO });
      await expect(
        poolPropietario().query('UPDATE clientes SET usuario_id = $1 WHERE id = $2', [
          caso.reclamante.id,
          caso.perfilId,
        ]),
      ).rejects.toMatchObject({ code: CHECK_INCUMPLIDO });
      expect(await titular(caso.perfilId)).toBe(caso.anterior?.id);
    });

    it('rechazar devuelve el caso a revisión sin tocar el vínculo, y la auditoría no se edita ni se borra', async function () {
      const caso = await casoConOtraCuenta(true);
      await revisar(caso.id);
      const rechazo = await aprobar(caso.id, 'rechazada');
      expect(rechazo.body).toEqual({ id: caso.id, estado: 'pendiente' });
      expect(await titular(caso.perfilId)).toBe(caso.anterior?.id);
      for (const sentencia of [
        'UPDATE revisiones_reclamo_operador SET motivo = motivo WHERE reclamo_id = $1',
        'DELETE FROM revisiones_reclamo_operador WHERE reclamo_id = $1',
        `UPDATE aprobaciones_reclamo_operador SET decision = 'aprobada' WHERE revision_id IN
           (SELECT id FROM revisiones_reclamo_operador WHERE reclamo_id = $1)`,
        `DELETE FROM aprobaciones_reclamo_operador WHERE revision_id IN
           (SELECT id FROM revisiones_reclamo_operador WHERE reclamo_id = $1)`,
        'UPDATE evidencias_reclamo_perfil SET demostrada_en = now() WHERE reclamo_id = $1',
      ]) {
        await expect(poolPropietario().query(sentencia, [caso.id])).rejects.toMatchObject({
          code: CHECK_INCUMPLIDO,
        });
      }
      expect((await revisar(caso.id)).body).toEqual({ id: caso.id, estado: 'por_aprobar' });
      expect(await decisiones(caso.id)).toBe(2);
    });
  });

  describe('cambios y concurrencia', function () {
    it.each([
      [
        'el contacto cambió',
        'contacto_cambiado',
        function (caso: Caso) {
          return prisma.cliente.update({
            where: { id: caso.perfilId },
            data: { correoContacto: `otro.${caso.correo}`, correoContactoVerificadoEn: null },
          });
        },
      ],
      [
        'el perfil se desactivó',
        'perfil_no_disponible',
        function (caso: Caso) {
          return prisma.cliente.update({ where: { id: caso.perfilId }, data: { activo: false } });
        },
      ],
      [
        'la cuenta se desactivó',
        'cuenta_no_disponible',
        function (caso: Caso) {
          return prisma.usuario.update({
            where: { id: caso.reclamante.id },
            data: { activo: false },
          });
        },
      ],
      [
        'la cuenta creó su propio perfil',
        'cuenta_con_perfil',
        function (caso: Caso) {
          return prisma.cliente.create({
            data: {
              empresaId: 1,
              nombre: NOMBRE_PERFIL,
              direccion: 'Calle 9',
              usuarioId: caso.reclamante.id,
            },
          });
        },
      ],
      [
        'otro perfil usa el mismo contacto',
        'contacto_repetido',
        function (caso: Caso) {
          return perfilNuevo(caso.correo);
        },
      ],
    ] as const)(
      'si %s después de la revisión, la aprobación no vincula',
      async function (_caso, impedimento, cambiar) {
        const caso = await casoConOtraCuenta(true);
        await revisar(caso.id);
        await cambiar(caso);

        const respuesta = await aprobar(caso.id);
        expect(respuesta.status).toBe(409);
        expect(respuesta.body).toMatchObject({ impedimento });
        expect(await titular(caso.perfilId)).toBe(caso.anterior?.id);
        expect((await detalle(caso.id)).estado).toBe('por_aprobar');
      },
    );

    it('una empresa inactiva no admite vínculos', async function () {
      const caso = await casoConOtraCuenta(false);
      await empresaActiva(false);
      try {
        const respuesta = await revisar(caso.id);
        expect(respuesta.body).toMatchObject({ impedimento: 'empresa_no_disponible' });
      } finally {
        await empresaActiva(true);
      }
      expect(await titular(caso.perfilId)).toBe(caso.anterior?.id);
    });

    it('una prueba nueva obliga a revisar otra vez', async function () {
      const caso = await casoConOtraCuenta(true);
      const antes = (await detalle(caso.id)).evidencia?.id as number;
      await poolPropietario().query(
        `INSERT INTO evidencias_reclamo_perfil (empresa_id, reclamo_id, cliente_id, tipo)
         VALUES (1, $1, $2, 'codigo_correo_contacto')`,
        [caso.id, caso.perfilId],
      );
      await reautenticar(revisora);
      const respuesta = await enviar(
        `/api/plataforma/reclamos/${caso.id}/revision`,
        revisora.sesion,
        { decision: 'vincular', motivo: MOTIVO, evidenciaId: antes },
      );
      expect(respuesta.status).toBe(409);
      expect(await decisiones(caso.id)).toBe(0);
    });

    it('dos aprobaciones simultáneas registran una sola', async function () {
      const caso = await casoConOtraCuenta(true);
      await revisar(caso.id);
      const otra = await operador([VER, APROBAR]);
      const revisionId = (await detalle(caso.id)).revisionPorAprobar?.id as number;
      await reautenticar(aprobadora);
      await reautenticar(otra);
      const respuestas = await Promise.all(
        [aprobadora, otra].map(function (persona) {
          return enviar(`/api/plataforma/reclamos/${caso.id}/aprobacion`, persona.sesion, {
            revisionId,
            decision: 'aprobada',
            motivo: MOTIVO,
          });
        }),
      );
      expect(
        respuestas
          .map(function (respuesta) {
            return respuesta.status;
          })
          .sort(),
      ).toEqual([200, 409]);
      const { rows } = await poolPropietario().query<{ total: number }>(
        'SELECT count(*)::int AS total FROM aprobaciones_reclamo_operador WHERE revision_id = $1',
        [revisionId],
      );
      expect(rows[0].total).toBe(1);
      expect(await titular(caso.perfilId)).toBe(caso.reclamante.id);
    });

    it('dos cuentas que reclaman el mismo perfil: la segunda aprobación del otro caso ya no vale', async function () {
      const caso = await casoConOtraCuenta(true);
      const tercera = await cuentaNueva();
      expect(await demostrarContacto(tercera, caso.correo)).toBe(false);
      const otroCaso = await casoDe(tercera);
      await revisar(caso.id);
      await revisar(otroCaso);
      expect((await aprobar(caso.id)).body).toMatchObject({ estado: 'vinculado' });

      const respuesta = await aprobar(otroCaso);
      expect(respuesta.status).toBe(409);
      expect(respuesta.body).toMatchObject({ impedimento: 'caso_cambiado' });
      expect(await titular(caso.perfilId)).toBe(caso.reclamante.id);
    });
  });

  describe('aislamiento por empresa', function () {
    it('la api de una empresa solo ve sus pruebas y sus rechazos, y no la auditoría del soporte', async function () {
      const caso = await casoConOtraCuenta(false);
      await prisma.rechazoTelefonoCliente.create({ data: { empresaId: 1, operacion: 'alta' } });
      const cliente = new pg.Client({ connectionString: process.env.DATABASE_URL });
      await cliente.connect();
      try {
        for (const [empresa, visible] of [
          [1, true],
          [semillaB.empresaId, false],
          [null, false],
        ] as const) {
          await cliente.query('BEGIN');
          if (empresa !== null) {
            await cliente.query("SELECT set_config('app.empresa_id', $1, true)", [String(empresa)]);
          }
          const pruebas = await cliente.query(
            'SELECT 1 FROM evidencias_reclamo_perfil WHERE reclamo_id = $1',
            [caso.id],
          );
          const rechazos = await cliente.query(
            'SELECT 1 FROM rechazos_telefono_cliente WHERE empresa_id = 1',
          );
          expect(pruebas.rows.length > 0).toBe(visible);
          expect(rechazos.rows.length > 0).toBe(visible);
          await cliente.query('ROLLBACK');
        }
        for (const tabla of ['revisiones_reclamo_operador', 'aprobaciones_reclamo_operador']) {
          await expect(cliente.query(`SELECT 1 FROM ${tabla}`)).rejects.toMatchObject({
            code: PRIVILEGIO_INSUFICIENTE,
          });
        }
        await expect(
          cliente.query("SELECT * FROM consultar_reclamos_operador('x', NULL, 1, 0)"),
        ).rejects.toMatchObject({ code: PRIVILEGIO_INSUFICIENTE });
      } finally {
        await cliente.end();
      }
    });
  });

  describe('rechazos por teléfono sin el número (D167, D173)', function () {
    it('el mismo número da huellas distintas por empresa, no queda en claro y no sale en respuestas ni registros', async function () {
      const telefono = `${PREFIJO_TELEFONO}500`;
      await perfilNuevo(null, telefono);
      const registros: string[] = [];
      const espias = (['log', 'warn', 'error', 'debug', 'verbose'] as const).map(function (nivel) {
        return jest.spyOn(Logger.prototype, nivel).mockImplementation(function (
          ...partes: unknown[]
        ) {
          registros.push(JSON.stringify(partes));
        });
      });
      const cuenta = await cuentaNueva();
      try {
        for (let intento = 0; intento < 2; intento += 1) {
          const respuesta = await peticionCentral(
            app,
            'put',
            '/api/ventas/compra/perfil',
            cuenta.sesion,
          )
            .send({ nombre: 'Ana', direccion: 'Calle 2', telefono })
            .expect(409);
          expect(JSON.stringify(respuesta.body)).not.toContain(telefono);
        }
      } finally {
        espias.forEach(function (espia) {
          espia.mockRestore();
        });
      }
      expect(registros.join()).not.toContain(telefono);

      const { rows } = await poolPropietario().query<{ fila: string; huella: string }>(
        `SELECT r::text AS fila, telefono_hmac AS huella FROM rechazos_telefono_cliente r
         WHERE realizado_por = $1 ORDER BY id`,
        [cuenta.id],
      );
      expect(rows).toHaveLength(2);
      expect(rows[0].huella).toMatch(/^[0-9a-f]{64}$/);
      expect(rows[1].huella).toBe(rows[0].huella);
      expect(rows[0].fila).not.toContain(telefono);
      await expect(
        poolPropietario().query(
          "INSERT INTO rechazos_telefono_cliente (empresa_id, telefono, operacion) VALUES (1, $1, 'alta')",
          [telefono],
        ),
      ).rejects.toMatchObject({
        code: CHECK_INCUMPLIDO,
        constraint: 'rechazos_telefono_cliente_sin_telefono_check',
      });

      const lector = await operador([RECHAZOS]);
      const deA = await consultar(
        '/api/plataforma/rechazos-telefono?empresaId=1',
        lector.sesion,
      ).expect(200);
      const pagina = deA.body as PaginaRechazosTelefono;
      expect(pagina.rechazos[0]).toEqual({
        id: expect.any(Number) as number,
        huella: rows[0].huella.slice(0, 16),
        versionClave: 1,
        operacion: 'compra',
        creadoEn: expect.any(String) as string,
      });
      expect(JSON.stringify(deA.body)).not.toContain(telefono);
      const deB = await consultar(
        `/api/plataforma/rechazos-telefono?empresaId=${semillaB.empresaId}`,
        lector.sesion,
      ).expect(200);
      expect((deB.body as PaginaRechazosTelefono).rechazos).toEqual([]);
      await consultar('/api/plataforma/rechazos-telefono', lector.sesion).expect(400);
      await consultar('/api/plataforma/reclamos', lector.sesion).expect(403);
    });
  });
});
