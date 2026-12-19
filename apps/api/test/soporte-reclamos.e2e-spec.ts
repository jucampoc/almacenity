import 'dotenv/config';
import { randomBytes } from 'node:crypto';
import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test, TestingModule } from '@nestjs/testing';
import pg from 'pg';
import request from 'supertest';
import {
  CODIGO_REAUTENTICACION_PENDIENTE,
  type DetalleCorreccionVinculo,
  type DetalleCasoReclamo,
  type EstadoSeparacionPerfil,
  type ColasCorreo,
  type MetricasAuditoriaSoporte,
  type PaginaAvisosEnRevision,
  type PaginaCasosReclamo,
  type PaginaCorreccionesVinculo,
  type PaginaMisPedidos,
  type PaginaRechazosTelefono,
  type PaginaSolicitudesSeparacion,
  type RespuestaInicioSesion,
  type SolicitudSeparacionSoporte,
} from '@almacenity/tipos';
import { hashearContrasena } from './../prisma/aprovisionamiento-operadores';
import { AppModule } from './../src/app.module';
import { configurarAplicacion } from './../src/comun/configurar-aplicacion';
import { BuzonLocalCorreo } from './../src/comun/correo/buzon-local-correo';
import {
  ambitoDePlazo,
  CORREO_TRANSACCIONAL,
  ErrorCorreoTransaccional,
  type CorreoTransaccional,
  RETRY_AFTER_REPRESENTABLE_S,
  segundosDeRetryAfter,
} from './../src/comun/correo/correo-transaccional';
import type { PrismaClient } from './../src/generated/prisma/client';
import { NOMBRE_COOKIE_SEGURA } from './../src/plataforma/autenticacion/cookie-sesion';
import { codigoTotp, generarSecretoTotp, pasoDeTiempo } from './../src/plataforma/mfa/totp';
import { hashDeIdentificadorSesion } from './../src/plataforma/sesiones/sesiones-plataforma.service';
import { ConexionPlataformaService } from './../src/plataforma/conexion/conexion-plataforma.service';
import { RechazosSoporteRepository } from './../src/plataforma/rechazos-soporte/rechazos-soporte.repository';
import { TareasCuentasService } from './../src/seguridad/cuentas/tareas-cuentas';
import { cifrarConContexto, leerClaveMfa } from './../src/plataforma/mfa/cifrado-secretos';
import { EnvioEnlacesService } from './../src/seguridad/enlaces/envio-enlaces.service';
import { LimitesCuentasService } from './../src/seguridad/limites-cuentas/limites-cuentas.service';
import { contextoCifradoTotp, intentoMfa } from './../src/seguridad/mfa/reglas-mfa';
import { AvisosVinculoRepository } from './../src/ventas/compra/avisos-vinculo.repository';
import { AvisosVinculoService } from './../src/ventas/compra/avisos-vinculo.service';
import {
  limpiarEmpresaB,
  sembrarEmpresaB,
  type SemillaEmpresaB,
} from './aislamiento/semilla-empresa-b';
import { AutenticadorWebauthn, type OpcionesDesafio } from './autenticador-webauthn';
import {
  borrarSolicitudesInvitacionE2e,
  cookieDeSesionCentral,
  enlaceRecibido,
  mensajesPara,
  peticionCentral,
  type SesionCentral,
} from './cuentas-e2e';
import {
  HOST_PLATAFORMA_E2E,
  hostDeEmpresa,
  ORIGEN_CENTRAL_E2E,
  ORIGEN_PLATAFORMA_E2E,
  TEXTOS_LEGALES_E2E,
} from './dominio-e2e';
import { clientePropietario, poolPropietario } from './propietario';

const FRASE = 'frase de acceso del soporte e2e';
const CONTRASENA = 'clave-soporte-e2e-1';
const DOMINIO_CORREO = 'soporte-e2e.prueba';
const PREFIJO_TELEFONO = '3990199';
const TABLAS_AUDITORIA = [
  'aprobaciones_correccion_operador',
  'correcciones_vinculo_operador',
  'aprobaciones_reclamo_operador',
  'revisiones_reclamo_operador',
];
const MAXIMO_INTENTOS_AVISO = 6;
const TABLAS_INMUTABLES = [
  'rechazos_accion_soporte',
  'rechazos_reenvio_aviso',
  'reenvios_aviso_vinculo',
  'intentos_aviso_vinculo',
  'cierres_aviso_vinculo',
  'reanudaciones_cola_correo',
  'avisos_correccion_vinculo',
  ...TABLAS_AUDITORIA,
  'solicitudes_separacion_perfil',
  'cambios_correo_contacto',
];
const NOMBRE_PERFIL = 'Perfil reservado del soporte';
const MOTIVO = 'Prueba de control del contacto revisada';
const CHECK_INCUMPLIDO = '23514';
const PRIVILEGIO_INSUFICIENTE = '42501';
const VER = 'plataforma.reclamos.ver';
const REVISAR = 'plataforma.reclamos.revisar';
const APROBAR = 'plataforma.reclamos.aprobar';
const REENVIAR = 'plataforma.avisos_vinculo.reenviar';
const RECHAZOS = 'plataforma.rechazos_telefono.ver';
const CERRAR = 'plataforma.avisos_vinculo.cerrar';
const REANUDAR = 'plataforma.cola_correo.reanudar';
const SIN_TRIGGER_PLAZOS = 'ALTER TABLE plazos_proveedor_correo DISABLE TRIGGER USER';
const VENCER_PLAZOS = `UPDATE plazos_proveedor_correo
  SET no_enviar_antes_de = now() - interval '1 second' WHERE no_enviar_antes_de > now()`;
const CON_TRIGGER_PLAZOS = 'ALTER TABLE plazos_proveedor_correo ENABLE TRIGGER USER';
const PATRON_CODIGO = /\b([0-9]{6})\b/;
const AVISO_PENDIENTE = {
  id: expect.any(Number) as number,
  generacion: 1,
  proximoIntentoEn: expect.any(String) as string,
  reenvios: [],
  destinatarioVerificado: true,
  reenvioDisponibleEn: null,
  plazoProveedorEn: null,
  motivoRevision: null,
  ultimoIntento: null,
  cierre: null,
  reanudadoEn: null,
  entregaConsultable: false,
  tipo: 'perfil_separado',
  estado: 'pendiente',
  intentos: 0,
  fallo: null,
  resueltoEn: null,
};

function intentoDe(estado: 'aceptado' | 'rechazado' | 'incierto', generacion = 1) {
  return {
    generacion,
    estado,
    iniciadoEn: expect.any(String) as string,
    resueltoEn: estado === 'incierto' ? null : (expect.any(String) as string),
  };
}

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
  let avisos: AvisosVinculoService;
  let semillaB: SemillaEmpresaB;
  let codigoA: string;
  let creadorId: number;
  let hashFrase: string;
  let revisora: Operador;
  let aprobadora: Operador;
  let reenviadora: Operador;
  let cerradora: Operador;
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
        token: enlaceRecibido(buzon, correo).token,
        nombre: 'Cliente del soporte',
        contrasena: CONTRASENA,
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

  async function proponer(id: number, persona = revisora) {
    const { evidencia } = await detalle(id, persona);
    await reautenticar(persona);
    return enviar('/api/plataforma/correcciones-vinculo/revinculaciones', persona.sesion, {
      reclamoId: id,
      evidenciaId: evidencia?.id ?? 1,
      motivo: MOTIVO,
    });
  }

  async function resolverCorreccion(id: number, decision = 'aprobada', persona = aprobadora) {
    await reautenticar(persona);
    return enviar(`/api/plataforma/correcciones-vinculo/${id}/aprobacion`, persona.sesion, {
      decision,
      motivo: MOTIVO,
    });
  }

  async function correccion(id: number, persona = aprobadora): Promise<DetalleCorreccionVinculo> {
    const respuesta = await consultar(
      `/api/plataforma/correcciones-vinculo/${id}`,
      persona.sesion,
    ).expect(200);
    return respuesta.body as DetalleCorreccionVinculo;
  }

  function pedirSeparacion(cuenta: Cuenta, cuerpo: object = {}) {
    return peticionCentral(app, 'post', '/api/ventas/compra/perfil/separacion', cuenta.sesion).send(
      { contrasena: CONTRASENA, confirmo: true, ...cuerpo },
    );
  }

  function confirmarSeparacion(cuenta: Cuenta, codigo: string) {
    return peticionCentral(
      app,
      'post',
      '/api/ventas/compra/perfil/separacion/confirmar',
      cuenta.sesion,
    ).send({ codigo });
  }

  async function solicitudDe(cuenta: Cuenta): Promise<number> {
    const { id } = await prisma.solicitudSeparacionPerfil.findFirstOrThrow({
      where: { usuarioId: cuenta.id },
      orderBy: { id: 'desc' },
    });
    return id;
  }

  async function solicitudConfirmada(cuenta: Cuenta): Promise<number> {
    await pedirSeparacion(cuenta).expect(202);
    await confirmarSeparacion(cuenta, codigoRecibido(cuenta.correo)).expect(200);
    return solicitudDe(cuenta);
  }

  async function separar(solicitudId: number, persona = revisora) {
    await reautenticar(persona);
    return enviar('/api/plataforma/correcciones-vinculo/separaciones', persona.sesion, {
      solicitudId,
      motivo: MOTIVO,
    });
  }

  async function solicitudSoporte(id: number): Promise<SolicitudSeparacionSoporte> {
    const respuesta = await consultar(
      `/api/plataforma/correcciones-vinculo/solicitudes/${id}`,
      revisora.sesion,
    ).expect(200);
    return respuesta.body as SolicitudSeparacionSoporte;
  }

  async function perfilVinculado(conPedidos: boolean) {
    const correo = `contacto.${randomBytes(5).toString('hex')}@${DOMINIO_CORREO}`;
    const perfilId = await perfilNuevo(correo);
    const cuenta = await cuentaNueva();
    expect(await demostrarContacto(cuenta, correo)).toBe(true);
    if (conPedidos) {
      await pedidoDe(perfilId);
    }
    return { perfilId, correo, cuenta };
  }

  async function separarAnterior(caso: Caso, conPedidos: boolean): Promise<void> {
    const propuesta = await separar(await solicitudConfirmada(caso.anterior as Cuenta));
    const { id } = propuesta.body as { id: number };
    if (conPedidos) {
      expect((await resolverCorreccion(id)).body).toEqual({ id, estado: 'separado' });
    } else {
      expect(propuesta.body).toEqual({ id, estado: 'separado' });
    }
    expect(await titular(caso.perfilId)).toBeNull();
  }

  async function casoSeparado(conPedidos: boolean): Promise<Caso> {
    const caso = await casoConOtraCuenta(conPedidos);
    await separarAnterior(caso, conPedidos);
    return caso;
  }

  async function revisionAntigua(caso: Caso): Promise<void> {
    await poolPropietario().query(
      `INSERT INTO revisiones_reclamo_operador (empresa_id, reclamo_id, evidencia_id, cliente_id,
         decision, motivo, requiere_segunda_aprobacion, revisada_por)
       SELECT empresa_id, reclamo_id, id, cliente_id, 'vincular', $2, true, $3
       FROM evidencias_reclamo_perfil WHERE reclamo_id = $1 ORDER BY id DESC LIMIT 1`,
      [caso.id, MOTIVO, revisora.id],
    );
  }

  async function pedidosDe(perfilId: number): Promise<string[]> {
    const { rows } = await poolPropietario().query<{ fila: string }>(
      'SELECT p::text AS fila FROM pedidos p WHERE cliente_id = $1 ORDER BY id',
      [perfilId],
    );
    return rows.map(function (fila) {
      return fila.fila;
    });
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
      for (const tabla of TABLAS_INMUTABLES) {
        await cliente.query(`ALTER TABLE ${tabla} DISABLE TRIGGER USER`);
      }
      await cliente.query(`DELETE FROM rechazos_accion_soporte WHERE operador_id IN
        (SELECT id FROM operadores_plataforma WHERE correo LIKE '%@${DOMINIO_CORREO}')`);
      await cliente.query(`DELETE FROM rechazos_reenvio_aviso WHERE operador_id IN
        (SELECT id FROM operadores_plataforma WHERE correo LIKE '%@${DOMINIO_CORREO}')`);
      await cliente.query(`DELETE FROM reenvios_aviso_vinculo WHERE aviso_id IN
        (SELECT id FROM avisos_correccion_vinculo WHERE usuario_id IN (${cuentas}))`);
      await cliente.query(`DELETE FROM cierres_aviso_vinculo WHERE aviso_id IN
        (SELECT id FROM avisos_correccion_vinculo WHERE usuario_id IN (${cuentas}))`);
      await cliente.query(`DELETE FROM intentos_aviso_vinculo WHERE aviso_id IN
        (SELECT id FROM avisos_correccion_vinculo WHERE usuario_id IN (${cuentas}))`);
      await cliente.query(`DELETE FROM avisos_correccion_vinculo WHERE correccion_id IN
        (SELECT id FROM correcciones_vinculo_operador WHERE cliente_id IN (${perfiles}))
        OR reclamo_id IN (${reclamos})`);
      await cliente.query(`DELETE FROM reanudaciones_cola_correo WHERE reanudada_por IN
        (SELECT id FROM operadores_plataforma WHERE correo LIKE '%@${DOMINIO_CORREO}')`);
      await cliente.query(`DELETE FROM aprobaciones_correccion_operador WHERE correccion_id IN
        (SELECT id FROM correcciones_vinculo_operador WHERE cliente_id IN (${perfiles}))`);
      await cliente.query(
        `DELETE FROM correcciones_vinculo_operador WHERE cliente_id IN (${perfiles})`,
      );
      await cliente.query(`DELETE FROM aprobaciones_reclamo_operador WHERE revision_id IN
        (SELECT id FROM revisiones_reclamo_operador WHERE reclamo_id IN (${reclamos}))`);
      await cliente.query(
        `DELETE FROM revisiones_reclamo_operador WHERE reclamo_id IN (${reclamos})`,
      );
      await cliente.query(`DELETE FROM solicitudes_separacion_perfil
        WHERE cliente_id IN (${perfiles}) OR usuario_id IN (${cuentas})`);
      await cliente.query(`DELETE FROM cambios_correo_contacto
        WHERE cliente_id IN (${perfiles}) OR cambiado_por IN (${cuentas})`);
      for (const tabla of TABLAS_INMUTABLES) {
        await cliente.query(`ALTER TABLE ${tabla} ENABLE TRIGGER USER`);
      }
      await cliente.query(`DELETE FROM pedidos WHERE cliente_id IN (${perfiles})`);
      await cliente.query(`DELETE FROM sesiones_cuenta WHERE usuario_id IN (${cuentas})`);
      await cliente.query('ALTER TABLE enlaces_cuenta DISABLE TRIGGER USER');
      await cliente.query(`DELETE FROM enlaces_cuenta WHERE usuario_id IN (${cuentas})`);
      await cliente.query('ALTER TABLE enlaces_cuenta ENABLE TRIGGER USER');
      await borrarSolicitudesInvitacionE2e(cliente, cuentas);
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

  async function vencerPlazos(): Promise<void> {
    const cliente = await poolPropietario().connect();
    try {
      await cliente.query('BEGIN');
      await cliente.query(SIN_TRIGGER_PLAZOS);
      await cliente.query(VENCER_PLAZOS);
      await cliente.query(CON_TRIGGER_PLAZOS);
      await cliente.query('COMMIT');
    } catch (error) {
      await cliente.query('ROLLBACK');
      throw error;
    } finally {
      cliente.release();
    }
  }

  async function vaciarPlazosYContador(): Promise<void> {
    await vencerPlazos();
    await poolPropietario().query(
      'TRUNCATE rechazos_reenvio_suprimidos, rechazos_accion_suprimidos',
    );
  }

  beforeEach(vaciarPlazosYContador);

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
    avisos = app.get(AvisosVinculoService);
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
    reenviadora = await operador([VER, REENVIAR]);
    cerradora = await operador([VER, CERRAR]);
  });

  afterAll(async function () {
    await tareas.esperar();
    await limpiar();
    await vaciarPlazosYContador();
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
        'plataforma.empresas.suscripcion',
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

    it('un perfil separado no se vincula con la revisión ordinaria: solo con una revinculación (D175)', async function () {
      const caso = await casoSeparado(false);
      expect(await detalle(caso.id)).toMatchObject({
        estado: 'pendiente',
        perfilDeOtraCuenta: false,
        impedimento: 'perfil_separado',
      });
      const ordinaria = await revisar(caso.id);
      expect(ordinaria.status).toBe(409);
      expect(ordinaria.body).toMatchObject({ impedimento: 'perfil_separado' });
      expect(await titular(caso.perfilId)).toBeNull();

      expect((await proponer(caso.id)).body).toMatchObject({ estado: 'revinculado' });
      expect(await titular(caso.perfilId)).toBe(caso.reclamante.id);
      expect((await detalle(caso.id)).estado).toBe('vinculado');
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

  describe('segunda aprobación (D96, D171, D176)', function () {
    it('revincular un perfil separado que tiene pedidos exige otra persona, sin mover pedidos', async function () {
      const caso = await casoSeparado(true);
      const antes = await pedidosDe(caso.perfilId);
      const propuesta = await proponer(caso.id);
      const { id } = propuesta.body as { id: number };
      expect(propuesta.body).toEqual({ id, estado: 'por_aprobar' });
      expect(await titular(caso.perfilId)).toBeNull();

      const propia = await resolverCorreccion(id, 'aprobada', revisora);
      expect(propia.status).toBe(403);
      expect(await titular(caso.perfilId)).toBeNull();
      await peticionCentral(app, 'get', '/api/ventas/mis-pedidos', caso.reclamante.sesion).expect(
        403,
      );

      expect((await resolverCorreccion(id)).body).toEqual({ id, estado: 'revinculado' });
      expect(await titular(caso.perfilId)).toBe(caso.reclamante.id);
      expect(await pedidosDe(caso.perfilId)).toEqual(antes);
      const pedidos = await peticionCentral(
        app,
        'get',
        '/api/ventas/mis-pedidos',
        caso.reclamante.sesion,
      ).expect(200);
      expect((pedidos.body as PaginaMisPedidos).pedidos).toHaveLength(1);
    });

    it('la base no admite una corrección de un perfil con pedidos sin segunda aprobación, ni otra separación con prueba ajena', async function () {
      const caso = await casoConOtraCuenta(true);
      const insertar = function (operacion: string, segunda: boolean) {
        return poolPropietario().query(
          `INSERT INTO correcciones_vinculo_operador (empresa_id, operacion, reclamo_id, evidencia_id,
             cliente_id, cuenta_separada_id, cuenta_destino_id, motivo, requiere_segunda_aprobacion, propuesta_por)
           SELECT 1, $1, reclamo_id, id, cliente_id, $2, $3, $4, $5, $6
           FROM evidencias_reclamo_perfil WHERE reclamo_id = $7 ORDER BY id DESC LIMIT 1`,
          [
            operacion,
            caso.anterior?.id,
            operacion === 'revinculacion' ? caso.reclamante.id : null,
            MOTIVO,
            segunda,
            revisora.id,
            caso.id,
          ],
        );
      };
      for (const [operacion, segunda] of [
        ['revinculacion', false],
        ['separacion_con_prueba', true],
      ] as const) {
        await expect(insertar(operacion, segunda)).rejects.toMatchObject({
          code: CHECK_INCUMPLIDO,
        });
      }
      expect(await titular(caso.perfilId)).toBe(caso.anterior?.id);
    });

    it('una revisión ordinaria que ya esperaba aprobación sobre un perfil separado solo se puede rechazar', async function () {
      const caso = await casoSeparado(true);
      await revisionAntigua(caso);
      const { revisionPorAprobar, estado } = await detalle(caso.id);
      expect(estado).toBe('por_aprobar');
      await expect(
        poolPropietario().query(
          `INSERT INTO aprobaciones_reclamo_operador (revision_id, decision, motivo, resuelta_por)
           VALUES ($1, 'aprobada', $2, $3)`,
          [revisionPorAprobar?.id, MOTIVO, revisora.id],
        ),
      ).rejects.toMatchObject({ code: CHECK_INCUMPLIDO });
      expect((await aprobar(caso.id, 'aprobada', revisora)).status).toBe(403);
      const aprobacion = await aprobar(caso.id);
      expect(aprobacion.status).toBe(409);
      expect(aprobacion.body).toMatchObject({ impedimento: 'perfil_separado' });

      expect((await aprobar(caso.id, 'rechazada')).body).toEqual({
        id: caso.id,
        estado: 'pendiente',
      });
      expect(await titular(caso.perfilId)).toBeNull();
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
      expect((await proponer(caso.id)).body).toMatchObject({ estado: 'por_aprobar' });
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
            data: { correoContacto: `otro.${caso.correo}` },
          });
        },
      ],
      [
        'el contacto cambió y volvió a ser el mismo',
        'contacto_cambiado',
        async function (caso: Caso) {
          for (const correoContacto of [`otro.${caso.correo}`, caso.correo]) {
            await prisma.cliente.update({
              where: { id: caso.perfilId },
              data: { correoContacto },
            });
          }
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
      'si %s después de proponerla, la aprobación no revincula',
      async function (_caso, impedimento, cambiar) {
        const caso = await casoSeparado(true);
        const { id } = (await proponer(caso.id)).body as { id: number };
        await cambiar(caso);

        const respuesta = await resolverCorreccion(id);
        expect(respuesta.status).toBe(409);
        expect(respuesta.body).toMatchObject({ impedimento });
        expect(await titular(caso.perfilId)).toBeNull();
        expect((await correccion(id)).estado).toBe('por_aprobar');
      },
    );

    it('una empresa inactiva no admite revinculaciones', async function () {
      const caso = await casoSeparado(false);
      await empresaActiva(false);
      try {
        const respuesta = await proponer(caso.id);
        expect(respuesta.body).toMatchObject({ impedimento: 'empresa_no_disponible' });
      } finally {
        await empresaActiva(true);
      }
      expect(await titular(caso.perfilId)).toBeNull();
    });

    it('una prueba nueva obliga a revisar otra vez', async function () {
      const caso = await casoSeparado(true);
      const antes = (await detalle(caso.id)).evidencia?.id as number;
      await poolPropietario().query(
        `INSERT INTO evidencias_reclamo_perfil (empresa_id, reclamo_id, cliente_id, tipo)
         VALUES (1, $1, $2, 'codigo_correo_contacto')`,
        [caso.id, caso.perfilId],
      );
      await reautenticar(revisora);
      const respuesta = await enviar(
        '/api/plataforma/correcciones-vinculo/revinculaciones',
        revisora.sesion,
        { reclamoId: caso.id, motivo: MOTIVO, evidenciaId: antes },
      );
      expect(respuesta.status).toBe(409);
      expect(await titular(caso.perfilId)).toBeNull();
    });

    it('dos cuentas que reclaman el mismo perfil: solo una corrección a la vez', async function () {
      const caso = await casoSeparado(true);
      const tercera = await cuentaNueva();
      expect(await demostrarContacto(tercera, caso.correo)).toBe(false);
      const { id } = (await proponer(caso.id)).body as { id: number };
      expect((await proponer(await casoDe(tercera))).status).toBe(409);
      expect((await resolverCorreccion(id)).body).toMatchObject({ estado: 'revinculado' });
      expect(await titular(caso.perfilId)).toBe(caso.reclamante.id);
    });
  });

  describe('una cuenta tiene un solo perfil por empresa (D174)', function () {
    async function cuentaConPerfil(): Promise<Cuenta & { perfilId: number }> {
      const cuenta = await cuentaNueva();
      await peticionCentral(app, 'put', '/api/ventas/compra/perfil', cuenta.sesion)
        .send({ nombre: 'Con perfil propio', direccion: 'Calle 8' })
        .expect(200);
      const { id } = await prisma.cliente.findFirstOrThrow({ where: { usuarioId: cuenta.id } });
      await pedidoDe(id);
      return { ...cuenta, perfilId: id };
    }

    async function fila(perfilId: number): Promise<string> {
      const { rows } = await poolPropietario().query<{ fila: string }>(
        'SELECT c::text AS fila FROM clientes c WHERE id = $1',
        [perfilId],
      );
      return rows[0].fila;
    }

    it('ningún reclamo le da un segundo perfil, con respuesta idéntica exista o no, y nada cambia', async function () {
      const correo = `contacto.${randomBytes(5).toString('hex')}@${DOMINIO_CORREO}`;
      const telefono = `${PREFIJO_TELEFONO}700`;
      const ajeno = await perfilNuevo(correo, telefono);
      await pedidoDe(ajeno);
      const cuenta = await cuentaConPerfil();
      const antes = [
        await fila(cuenta.perfilId),
        await fila(ajeno),
        await pedidosDe(cuenta.perfilId),
        await pedidosDe(ajeno),
      ];
      const ruta = '/api/ventas/compra/reclamos';
      const intentos: [string, object][] = [
        [ruta, { telefono, confirmo: true }],
        [ruta, { telefono: `${PREFIJO_TELEFONO}799`, confirmo: true }],
        [`${ruta}/correo`, { correo, confirmo: true }],
        [`${ruta}/correo`, { correo: `nadie@${DOMINIO_CORREO}`, confirmo: true }],
        [`${ruta}/correo/confirmar`, { correo, codigo: '123456' }],
      ];
      const respuestas = new Set<string>();
      for (const [destino, cuerpo] of intentos) {
        const respuesta = await peticionCentral(app, 'post', destino, cuenta.sesion)
          .send(cuerpo)
          .expect(409);
        respuestas.add(JSON.stringify(respuesta.body));
      }
      await tareas.esperar();

      expect(respuestas.size).toBe(1);
      expect(mensajesPara(buzon, correo)).toHaveLength(0);
      expect(await prisma.reclamoPerfilCliente.count({ where: { usuarioId: cuenta.id } })).toBe(0);
      await peticionCentral(app, 'put', '/api/ventas/compra/perfil', cuenta.sesion)
        .send({ nombre: 'Con perfil propio', direccion: 'Calle 8', telefono })
        .expect(409);
      expect([
        await fila(cuenta.perfilId),
        await fila(ajeno),
        await pedidosDe(cuenta.perfilId),
        await pedidosDe(ajeno),
      ]).toEqual(antes);
      expect(await titular(ajeno)).toBeNull();
    });

    it('un código pedido antes de crear el perfil propio tampoco sirve después', async function () {
      const correo = `contacto.${randomBytes(5).toString('hex')}@${DOMINIO_CORREO}`;
      const ajeno = await perfilNuevo(correo);
      const cuenta = await cuentaNueva();
      await peticionCentral(app, 'post', '/api/ventas/compra/reclamos/correo', cuenta.sesion)
        .send({ correo, confirmo: true })
        .expect(202);
      await tareas.esperar();
      await peticionCentral(app, 'put', '/api/ventas/compra/perfil', cuenta.sesion)
        .send({ nombre: 'Con perfil propio', direccion: 'Calle 8' })
        .expect(200);
      await peticionCentral(
        app,
        'post',
        '/api/ventas/compra/reclamos/correo/confirmar',
        cuenta.sesion,
      )
        .send({ correo, codigo: codigoRecibido(correo) })
        .expect(409);
      expect(await titular(ajeno)).toBeNull();
      expect(await prisma.reclamoPerfilCliente.count({ where: { usuarioId: cuenta.id } })).toBe(0);
    });

    it('un caso anterior de una cuenta con perfil no se vincula ni con la revisión ni en la base', async function () {
      const correo = `contacto.${randomBytes(5).toString('hex')}@${DOMINIO_CORREO}`;
      const ajeno = await perfilNuevo(correo);
      const cuenta = await cuentaConPerfil();
      const { rows } = await poolPropietario().query<{ id: number }>(
        `INSERT INTO reclamos_perfil_cliente
           (empresa_id, usuario_id, cliente_id, correo_declarado, motivo, origen)
         VALUES (1, $1, $2, $3, 'conflicto', 'compra') RETURNING id`,
        [cuenta.id, ajeno, correo],
      );
      await poolPropietario().query(
        `INSERT INTO evidencias_reclamo_perfil (empresa_id, reclamo_id, cliente_id, tipo)
         VALUES (1, $1, $2, 'codigo_correo_contacto')`,
        [rows[0].id, ajeno],
      );
      const revision = await revisar(rows[0].id);
      expect(revision.status).toBe(409);
      expect(revision.body).toMatchObject({ impedimento: 'cuenta_con_perfil' });
      const separacion = await proponer(rows[0].id);
      expect(separacion.status).toBe(409);
      expect(separacion.body).toMatchObject({ impedimento: 'cuenta_con_perfil' });
      await expect(
        poolPropietario().query(
          'UPDATE clientes SET usuario_id = $1, correo_contacto_verificado_en = now() WHERE id = $2',
          [cuenta.id, ajeno],
        ),
      ).rejects.toMatchObject({ code: '23505' });
      expect(await titular(ajeno)).toBeNull();
      expect(await titular(cuenta.perfilId)).toBe(cuenta.id);
    });
  });

  describe('revinculación a otra cuenta (D174 a D176)', function () {
    it('la revisión ordinaria no separa el perfil de otra cuenta', async function () {
      const caso = await casoConOtraCuenta(false);
      expect(await detalle(caso.id)).toMatchObject({
        perfilDeOtraCuenta: true,
        impedimento: 'perfil_de_otra_cuenta',
      });
      const respuesta = await revisar(caso.id);
      expect(respuesta.status).toBe(409);
      expect(respuesta.body).toMatchObject({ impedimento: 'perfil_de_otra_cuenta' });
      expect(await titular(caso.perfilId)).toBe(caso.anterior?.id);
      expect(await decisiones(caso.id)).toBe(0);
    });

    it('con pedidos revincula solo con la aprobación de otra persona, en una sola operación, y los pedidos no se mueven', async function () {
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
      const antes = await pedidosDe(caso.perfilId);
      const propuesta = await proponer(caso.id);
      const { id } = propuesta.body as { id: number };
      expect(propuesta.body).toEqual({ id, estado: 'por_aprobar' });
      expect(await titular(caso.perfilId)).toBe(anterior.id);
      expect((await proponer(caso.id)).status).toBe(409);

      const propia = await resolverCorreccion(id, 'aprobada', revisora);
      expect(propia.status).toBe(403);
      expect(await titular(caso.perfilId)).toBe(anterior.id);
      await expect(
        poolPropietario().query(
          `INSERT INTO aprobaciones_correccion_operador (correccion_id, decision, motivo, resuelta_por)
           VALUES ($1, 'aprobada', $2, $3)`,
          [id, MOTIVO, revisora.id],
        ),
      ).rejects.toMatchObject({ code: CHECK_INCUMPLIDO });

      await peticionCentral(app, 'get', '/api/ventas/mis-pedidos', anterior.sesion).expect(200);

      expect((await resolverCorreccion(id)).body).toEqual({ id, estado: 'revinculado' });
      expect(await titular(caso.perfilId)).toBe(caso.reclamante.id);
      expect(await pedidosDe(caso.perfilId)).toEqual(antes);
      expect(
        await prisma.autorizacionPromociones.count({
          where: { clienteId: caso.perfilId, retiradaEn: null },
        }),
      ).toBe(0);
      await peticionCentral(app, 'get', '/api/ventas/mis-pedidos', anterior.sesion).expect(403);
      const visibles = await peticionCentral(
        app,
        'get',
        '/api/ventas/mis-pedidos',
        caso.reclamante.sesion,
      ).expect(200);
      expect((visibles.body as PaginaMisPedidos).pedidos).toHaveLength(1);
      expect(await correccion(id)).toEqual({
        id,
        bloqueoAvisos: null,
        operacion: 'revinculacion',
        reclamoId: caso.id,
        solicitudId: null,
        empresa: expect.any(String) as string,
        estado: 'revinculado',
        motivo: MOTIVO,
        evidencia: { tipo: 'codigo_correo_contacto', demostradaEn: expect.any(String) as string },
        confirmacion: null,
        requiereSegundaAprobacion: true,
        propuestaPor: 'Operador de soporte',
        propuestaEn: expect.any(String) as string,
        propia: false,
        impedimento: null,
        aprobacion: {
          decision: 'aprobada',
          motivo: MOTIVO,
          resueltaPor: 'Operador de soporte',
          resueltaEn: expect.any(String) as string,
        },
        avisos: [AVISO_PENDIENTE, { ...AVISO_PENDIENTE, tipo: 'perfil_recibido' }],
      });
      const { rows } = await poolPropietario().query<{
        separada: number;
        destino: number;
        distintas: boolean;
      }>(
        `SELECT c.cuenta_separada_id AS separada, c.cuenta_destino_id AS destino, c.propuesta_por <> a.resuelta_por AS distintas
         FROM correcciones_vinculo_operador c
         JOIN aprobaciones_correccion_operador a ON a.correccion_id = c.id WHERE c.id = $1`,
        [id],
      );
      expect(rows).toEqual([
        { separada: anterior.id, destino: caso.reclamante.id, distintas: true },
      ]);
    });

    it('rechazarla no cambia el vínculo, y la auditoría no se edita ni se borra', async function () {
      const caso = await casoConOtraCuenta(true);
      const { id } = (await proponer(caso.id)).body as { id: number };
      expect((await resolverCorreccion(id, 'rechazada')).body).toEqual({ id, estado: 'rechazada' });
      expect(await titular(caso.perfilId)).toBe(caso.anterior?.id);
      expect((await resolverCorreccion(id)).status).toBe(409);
      for (const sentencia of [
        'UPDATE correcciones_vinculo_operador SET motivo = motivo WHERE id = $1',
        'DELETE FROM correcciones_vinculo_operador WHERE id = $1',
        "UPDATE aprobaciones_correccion_operador SET decision = 'aprobada' WHERE correccion_id = $1",
        'DELETE FROM aprobaciones_correccion_operador WHERE correccion_id = $1',
      ]) {
        await expect(poolPropietario().query(sentencia, [id])).rejects.toMatchObject({
          code: CHECK_INCUMPLIDO,
        });
      }
      expect((await proponer(caso.id)).body).toMatchObject({ estado: 'por_aprobar' });
    });

    it('solo el soporte la propone, con su permiso, reautenticado y con la prueba vigente', async function () {
      const caso = await casoConOtraCuenta(false);
      const ruta = '/api/plataforma/correcciones-vinculo/revinculaciones';
      const evidenciaId = (await detalle(caso.id)).evidencia?.id as number;
      const cuerpo = { reclamoId: caso.id, evidenciaId, motivo: MOTIVO };
      const deEmpresas = await operador(['plataforma.empresas.ver', 'plataforma.empresas.crear']);
      for (const persona of [aprobadora, deEmpresas]) {
        await enviar(ruta, persona.sesion, cuerpo).expect(403);
      }
      await consultar('/api/plataforma/correcciones-vinculo', deEmpresas.sesion).expect(403);
      const sinFactor = await enviar(ruta, revisora.sesion, cuerpo).expect(403);
      expect(sinFactor.body).toMatchObject({ codigo: CODIGO_REAUTENTICACION_PENDIENTE });
      for (const cuenta of [caso.reclamante, caso.anterior as Cuenta]) {
        const respuesta = await request(app.getHttpServer())
          .post(ruta)
          .set('Host', HOST_PLATAFORMA_E2E)
          .set('Origin', ORIGEN_PLATAFORMA_E2E)
          .set('Cookie', cuenta.sesion.cookie)
          .set('X-Almacenity-Empresa', codigoA)
          .send(cuerpo);
        expect([401, 403]).toContain(respuesta.status);
      }
      await reautenticar(revisora);
      await enviar(ruta, revisora.sesion, { ...cuerpo, evidenciaId: evidenciaId + 1000 }).expect(
        409,
      );
      await enviar(ruta, revisora.sesion, { reclamoId: caso.id, motivo: MOTIVO }).expect(400);
      expect(await titular(caso.perfilId)).toBe(caso.anterior?.id);
    });

    it('la api de la empresa no puede separar, revincular ni marcar un perfil', async function () {
      const caso = await casoConOtraCuenta(true);
      const separado = await casoSeparado(false);
      const cliente = new pg.Client({ connectionString: process.env.DATABASE_URL });
      await cliente.connect();
      try {
        for (const [cambio, perfilId] of [
          ['usuario_id = NULL', caso.perfilId],
          [
            'usuario_id = NULL, correo_contacto_verificado_en = NULL, vinculo_separado_en = now()',
            caso.perfilId,
          ],
          [`usuario_id = ${caso.reclamante.id}`, caso.perfilId],
          ['vinculo_separado_en = now()', caso.perfilId],
          ['vinculo_separado_en = NULL', separado.perfilId],
          [
            `usuario_id = ${separado.reclamante.id}, correo_contacto_verificado_en = now()`,
            separado.perfilId,
          ],
        ] as const) {
          await cliente.query('BEGIN');
          await cliente.query("SELECT set_config('app.empresa_id', '1', true)");
          await expect(
            cliente.query(`UPDATE clientes SET ${cambio} WHERE id = $1`, [perfilId]),
          ).rejects.toMatchObject({ code: CHECK_INCUMPLIDO });
          await cliente.query('ROLLBACK');
        }
        await expect(
          cliente.query("SELECT * FROM proponer_revinculacion_operador('x', 1, 1, 'motivo')"),
        ).rejects.toMatchObject({ code: PRIVILEGIO_INSUFICIENTE });
      } finally {
        await cliente.end();
      }
    });

    it('una cuenta separada que vuelve a demostrar el contacto no se vincula sola: va al soporte', async function () {
      const caso = await casoSeparado(true);
      const anterior = caso.anterior as Cuenta;
      expect(await demostrarContacto(anterior, caso.correo)).toBe(false);
      expect(await titular(caso.perfilId)).toBeNull();
      expect(await detalle(await casoDe(anterior))).toMatchObject({
        estado: 'pendiente',
        perfilConPedidos: true,
        impedimento: 'perfil_separado',
      });
    });

    it('una revinculación se puede corregir con una prueba nueva, y la usada no sirve', async function () {
      const caso = await casoConOtraCuenta(false);
      const anterior = caso.anterior as Cuenta;
      expect((await proponer(caso.id)).body).toMatchObject({ estado: 'revinculado' });
      expect(await titular(caso.perfilId)).toBe(caso.reclamante.id);
      expect((await proponer(caso.id)).status).toBe(409);

      expect(await demostrarContacto(anterior, caso.correo)).toBe(false);
      expect((await proponer(await casoDe(anterior))).body).toMatchObject({
        estado: 'revinculado',
      });
      expect(await titular(caso.perfilId)).toBe(anterior.id);
      expect((await detalle(caso.id)).estado).toBe('vinculado');
      const { rows } = await poolPropietario().query<{ impedimento: string | null }>(
        `SELECT impedimento_revinculacion(c.reclamo_id, c.evidencia_id) AS impedimento
         FROM correcciones_vinculo_operador c WHERE c.reclamo_id = $1`,
        [caso.id],
      );
      expect(rows).toEqual([{ impedimento: 'prueba_usada' }]);

      expect(await demostrarContacto(caso.reclamante, caso.correo)).toBe(false);
      expect((await detalle(caso.id)).estado).toBe('pendiente');
    });

    it.each([
      [
        'el contacto cambió',
        'contacto_cambiado',
        function (caso: Caso): Promise<unknown> {
          return prisma.cliente.update({
            where: { id: caso.perfilId },
            data: { correoContacto: `otro.${caso.correo}` },
          });
        },
      ],
      [
        'otro perfil usa el mismo contacto',
        'contacto_repetido',
        function (caso: Caso): Promise<unknown> {
          return perfilNuevo(caso.correo);
        },
      ],
      [
        'el caso se cerró',
        'caso_cambiado',
        function (caso: Caso): Promise<unknown> {
          return revisar(caso.id, 'no_resuelto');
        },
      ],
    ])(
      'si %s después de proponerla, aprobar no revincula',
      async function (_caso, impedimento, cambiar) {
        const caso = await casoConOtraCuenta(true);
        const { id } = (await proponer(caso.id)).body as { id: number };
        await cambiar(caso);
        const respuesta = await resolverCorreccion(id);
        expect(respuesta.status).toBe(409);
        expect(respuesta.body).toMatchObject({ impedimento });
        expect(await titular(caso.perfilId)).toBe(caso.anterior?.id);
        expect((await correccion(id)).estado).toBe('por_aprobar');
      },
    );

    it('dos aprobaciones simultáneas revinculan una sola vez', async function () {
      const caso = await casoConOtraCuenta(true);
      const { id } = (await proponer(caso.id)).body as { id: number };
      const otra = await operador([VER, APROBAR]);
      await reautenticar(aprobadora);
      await reautenticar(otra);
      const respuestas = await Promise.all(
        [aprobadora, otra].map(function (persona) {
          return enviar(`/api/plataforma/correcciones-vinculo/${id}/aprobacion`, persona.sesion, {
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
      expect(await titular(caso.perfilId)).toBe(caso.reclamante.id);
    });

    it('un pedido en curso de la cuenta termina antes de revincular, y entonces exige la segunda aprobación', async function () {
      const caso = await casoConOtraCuenta(false);
      const compra = await poolPropietario().connect();
      try {
        await compra.query('BEGIN');
        await compra.query('SELECT id FROM clientes WHERE id = $1 FOR KEY SHARE', [caso.perfilId]);
        const propuesta = proponer(caso.id);
        const enCurso = propuesta.then(function (respuesta) {
          return respuesta.body as object;
        });
        let espero = false;
        for (let intento = 0; intento < 60 && !espero; intento += 1) {
          const { rows } = await poolPropietario().query<{ espera: boolean }>(
            'SELECT EXISTS (SELECT 1 FROM pg_locks WHERE NOT granted) AS espera',
          );
          espero = rows[0].espera;
          await new Promise(function (resolver) {
            setTimeout(resolver, 50);
          });
        }
        expect(espero).toBe(true);
        await compra.query(
          `INSERT INTO pedidos (empresa_id, numero, cliente_id, creado_por, total, actualizado_en)
           SELECT 1, coalesce(max(numero), 0) + 1, $1, $2, 1000, now() FROM pedidos WHERE empresa_id = 1`,
          [caso.perfilId, caso.anterior?.id],
        );
        await compra.query('COMMIT');
        expect(await enCurso).toMatchObject({ estado: 'por_aprobar' });
      } finally {
        compra.release();
      }
      expect(await titular(caso.perfilId)).toBe(caso.anterior?.id);
    });

    it('lista y filtra correcciones sin datos de cuentas, perfiles ni pedidos', async function () {
      const caso = await casoConOtraCuenta(true);
      const { id } = (await proponer(caso.id)).body as { id: number };
      const lista = await consultar(
        `/api/plataforma/correcciones-vinculo?estado=por_aprobar&reclamoId=${caso.id}`,
        aprobadora.sesion,
      ).expect(200);
      expect(lista.headers['cache-control']).toBe('no-store');
      const { correcciones } = lista.body as PaginaCorreccionesVinculo;
      expect(
        correcciones.map(function (encontrada) {
          return encontrada.id;
        }),
      ).toEqual([id]);
      const texto = JSON.stringify(lista.body);
      for (const reservado of [
        caso.correo,
        caso.reclamante.correo,
        caso.anterior?.correo as string,
        NOMBRE_PERFIL,
        '987654',
      ]) {
        expect(texto).not.toContain(reservado);
      }
      expect(texto).not.toMatch(
        /"(usuarioId|clienteId|cuentaSeparadaId|cuentaDestinoId|telefono|pedidos?)":/,
      );
      await consultar('/api/plataforma/correcciones-vinculo/2147483647', aprobadora.sesion).expect(
        404,
      );
    });

    it('una cuenta y una prueba de otra empresa no sirven, y las correcciones quedan en su empresa', async function () {
      const caso = await casoConOtraCuenta(true);
      const { id } = (await proponer(caso.id)).body as { id: number };
      const correoB = `contacto.${randomBytes(5).toString('hex')}@${DOMINIO_CORREO}`;
      const perfilB = await prisma.cliente.create({
        data: {
          empresaId: semillaB.empresaId,
          nombre: NOMBRE_PERFIL,
          direccion: 'Calle B',
          correoContacto: correoB,
        },
      });
      const cuenta = await cuentaNueva();
      await peticionCentral(app, 'post', '/api/ventas/compra/reclamos/correo', cuenta.sesion)
        .send({ correo: correoB, confirmo: true })
        .expect(202);
      await tareas.esperar();
      expect(mensajesPara(buzon, correoB)).toHaveLength(0);
      await expect(
        poolPropietario().query(
          `INSERT INTO correcciones_vinculo_operador (empresa_id, operacion, reclamo_id, evidencia_id,
             cliente_id, cuenta_separada_id, cuenta_destino_id, motivo, requiere_segunda_aprobacion, propuesta_por)
           SELECT $1, operacion, reclamo_id, evidencia_id, cliente_id, cuenta_separada_id, cuenta_destino_id,
             motivo, true, propuesta_por
           FROM correcciones_vinculo_operador WHERE id = $2`,
          [semillaB.empresaId, id],
        ),
      ).rejects.toMatchObject({ code: '23503' });
      expect((await resolverCorreccion(id)).body).toMatchObject({ estado: 'revinculado' });
      const { usuarioId, vinculoSeparadoEn } = await prisma.cliente.findUniqueOrThrow({
        where: { id: perfilB.id },
      });
      expect({ usuarioId, vinculoSeparadoEn }).toEqual({
        usuarioId: null,
        vinculoSeparadoEn: null,
      });
      await prisma.cliente.delete({ where: { id: perfilB.id } });
    });
  });

  describe('separación solicitada por la cuenta vinculada (D177)', function () {
    it('sin reautenticarse o sin confirmarlo expresamente no queda ninguna solicitud', async function () {
      const { cuenta, perfilId } = await perfilVinculado(false);
      const antes = mensajesPara(buzon, cuenta.correo).length;
      for (const cuerpo of [
        { contrasena: 'otra-clave-e2e' },
        { contrasena: undefined },
        { confirmo: false },
      ]) {
        await pedirSeparacion(cuenta, cuerpo).expect(400);
      }
      await peticionCentral(app, 'post', '/api/ventas/compra/perfil/separacion')
        .send({ contrasena: CONTRASENA, confirmo: true })
        .expect(401);
      expect(
        await prisma.solicitudSeparacionPerfil.count({ where: { usuarioId: cuenta.id } }),
      ).toBe(0);
      expect(mensajesPara(buzon, cuenta.correo)).toHaveLength(antes);
      expect(await titular(perfilId)).toBe(cuenta.id);
      await pedirSeparacion(await cuentaNueva()).expect(409);
    });

    it('sin la confirmación el vínculo no cambia y la solicitud sigue pendiente', async function () {
      const { cuenta, perfilId, correo } = await perfilVinculado(false);
      const alContacto = mensajesPara(buzon, correo).length;
      await pedirSeparacion(cuenta).expect(202);
      expect(mensajesPara(buzon, correo)).toHaveLength(alContacto);
      const codigo = codigoRecibido(cuenta.correo);
      const equivocado = codigo === '000000' ? '111111' : '000000';
      await confirmarSeparacion(cuenta, equivocado).expect(400);
      const id = await solicitudDe(cuenta);

      const respuesta = await separar(id);
      expect(respuesta.status).toBe(409);
      expect(respuesta.body).toMatchObject({ impedimento: 'sin_confirmar' });
      expect(await titular(perfilId)).toBe(cuenta.id);
      expect(await solicitudSoporte(id)).toMatchObject({
        estado: 'sin_confirmar',
        confirmadaEn: null,
      });
      await expect(
        poolPropietario().query(
          'UPDATE solicitudes_separacion_perfil SET confirmada_en = now() WHERE id = $1',
          [id],
        ),
      ).rejects.toMatchObject({ code: CHECK_INCUMPLIDO });
    });

    it('confirmada y sin pedidos, el soporte separa: el perfil queda sin cuenta y nadie lo recibe', async function () {
      const { cuenta, perfilId } = await perfilVinculado(false);
      const id = await solicitudConfirmada(cuenta);
      expect(await titular(perfilId)).toBe(cuenta.id);
      await confirmarSeparacion(cuenta, codigoRecibido(cuenta.correo)).expect(400);
      await pedirSeparacion(cuenta).expect(409);
      const estado = await peticionCentral(
        app,
        'get',
        '/api/ventas/compra/perfil/separacion',
        cuenta.sesion,
      ).expect(200);
      expect(estado.body).toMatchObject({ conPerfil: true, estado: 'en_revision' });

      const respuesta = await separar(id);
      const correccionId = (respuesta.body as { id: number }).id;
      expect(respuesta.body).toEqual({ id: correccionId, estado: 'separado' });
      expect(await titular(perfilId)).toBeNull();
      expect((await solicitudSoporte(id)).estado).toBe('separado');
      expect((await separar(id)).status).toBe(409);
      expect(await correccion(correccionId)).toEqual({
        id: correccionId,
        bloqueoAvisos: null,
        operacion: 'separacion_solicitada',
        reclamoId: null,
        solicitudId: id,
        empresa: expect.any(String) as string,
        estado: 'separado',
        motivo: MOTIVO,
        evidencia: null,
        confirmacion: {
          solicitadaEn: expect.any(String) as string,
          reautenticadaEn: expect.any(String) as string,
          confirmadaEn: expect.any(String) as string,
        },
        requiereSegundaAprobacion: false,
        propuestaPor: 'Operador de soporte',
        propuestaEn: expect.any(String) as string,
        propia: false,
        impedimento: null,
        aprobacion: null,
        avisos: [AVISO_PENDIENTE],
      });
      const despues = await peticionCentral(
        app,
        'get',
        '/api/ventas/compra/perfil/separacion',
        cuenta.sesion,
      ).expect(200);
      expect(despues.body).toMatchObject({ conPerfil: false, estado: null });
    });

    it('con pedidos exige otra persona y los pedidos se quedan en el perfil', async function () {
      const { cuenta, perfilId } = await perfilVinculado(true);
      const antes = await pedidosDe(perfilId);
      const solicitudId = await solicitudConfirmada(cuenta);
      expect(await solicitudSoporte(solicitudId)).toMatchObject({
        estado: 'confirmada',
        conPedidos: true,
        impedimento: null,
      });
      const { id, estado } = (await separar(solicitudId)).body as { id: number; estado: string };
      expect(estado).toBe('por_aprobar');
      expect(await titular(perfilId)).toBe(cuenta.id);
      expect((await separar(solicitudId)).status).toBe(409);
      expect((await resolverCorreccion(id, 'aprobada', revisora)).status).toBe(403);
      expect(await titular(perfilId)).toBe(cuenta.id);

      expect((await resolverCorreccion(id, 'rechazada')).body).toEqual({ id, estado: 'rechazada' });
      expect(await titular(perfilId)).toBe(cuenta.id);
      expect((await solicitudSoporte(solicitudId)).estado).toBe('confirmada');

      const otra = (await separar(solicitudId)).body as { id: number };
      expect((await resolverCorreccion(otra.id)).body).toMatchObject({ estado: 'separado' });
      expect(await titular(perfilId)).toBeNull();
      expect(await pedidosDe(perfilId)).toEqual(antes);
      await peticionCentral(app, 'get', '/api/ventas/mis-pedidos', cuenta.sesion).expect(403);
    });

    it('una solicitud nueva deja sin efecto la anterior, y ninguna vale para un vínculo posterior', async function () {
      const caso = await casoConOtraCuenta(false);
      const anterior = caso.anterior as Cuenta;
      await pedirSeparacion(anterior).expect(202);
      const primera = await solicitudDe(anterior);
      const segunda = await solicitudConfirmada(anterior);
      expect((await solicitudSoporte(primera)).estado).toBe('sin_efecto');
      expect((await separar(primera)).status).toBe(409);

      expect((await proponer(caso.id)).body).toMatchObject({ estado: 'revinculado' });
      expect((await solicitudSoporte(segunda)).estado).toBe('sin_efecto');
      expect(await demostrarContacto(anterior, caso.correo)).toBe(false);
      expect((await proponer(await casoDe(anterior))).body).toMatchObject({
        estado: 'revinculado',
      });
      expect((await solicitudSoporte(segunda)).estado).toBe('sin_efecto');
      expect((await separar(segunda)).status).toBe(409);
      expect(await titular(caso.perfilId)).toBe(anterior.id);
    });

    it('exige permiso y reautenticación del operador, y no muestra datos de la cuenta', async function () {
      const { cuenta, correo } = await perfilVinculado(true);
      const solicitudId = await solicitudConfirmada(cuenta);
      const ruta = '/api/plataforma/correcciones-vinculo/separaciones';
      const cuerpo = { solicitudId, motivo: MOTIVO };
      await enviar(ruta, aprobadora.sesion, cuerpo).expect(403);
      const persona = await operador([VER, REVISAR]);
      const sinFactor = await enviar(ruta, persona.sesion, cuerpo).expect(403);
      expect(sinFactor.body).toMatchObject({ codigo: CODIGO_REAUTENTICACION_PENDIENTE });
      const lista = await consultar(
        '/api/plataforma/correcciones-vinculo/solicitudes?estado=confirmada',
        revisora.sesion,
      ).expect(200);
      expect(lista.headers['cache-control']).toBe('no-store');
      const { solicitudes } = lista.body as PaginaSolicitudesSeparacion;
      expect(Object.keys(solicitudes[0]).sort()).toEqual([
        'conFactor',
        'conPedidos',
        'confirmadaEn',
        'empresa',
        'estado',
        'id',
        'impedimento',
        'reautenticadaEn',
        'retiradaEn',
        'solicitadaEn',
      ]);
      const texto = JSON.stringify(lista.body);
      for (const reservado of [cuenta.correo, correo, NOMBRE_PERFIL, '987654']) {
        expect(texto).not.toContain(reservado);
      }
      await consultar(
        '/api/plataforma/correcciones-vinculo/solicitudes/2147483647',
        revisora.sesion,
      ).expect(404);
    });

    it('el historial no se edita ni se borra, y otra empresa no lo ve', async function () {
      const { cuenta } = await perfilVinculado(false);
      const id = await solicitudConfirmada(cuenta);
      for (const sentencia of [
        'UPDATE solicitudes_separacion_perfil SET confirmada_en = NULL WHERE id = $1',
        'UPDATE solicitudes_separacion_perfil SET reautenticada_en = now() WHERE id = $1',
        'DELETE FROM solicitudes_separacion_perfil WHERE id = $1',
      ]) {
        await expect(poolPropietario().query(sentencia, [id])).rejects.toMatchObject({
          code: CHECK_INCUMPLIDO,
        });
      }
      expect(await visiblesPorEmpresa('solicitudes_separacion_perfil', id)).toEqual([1, 0, 0]);
    });
  });

  async function olvidarIntentos(cuenta: Cuenta): Promise<void> {
    const limites = app.get(LimitesCuentasService);
    for (const operacion of ['verificacion_correo', 'reautenticacion'] as const) {
      await limites.registrarExito(intentoMfa(operacion, '', 1, cuenta.id));
    }
  }

  function retirarSeparacion(cuenta: Cuenta, cuerpo: object = {}) {
    return peticionCentral(
      app,
      'post',
      '/api/ventas/compra/perfil/separacion/retirar',
      cuenta.sesion,
    ).send({ contrasena: CONTRASENA, ...cuerpo });
  }

  async function estadoSeparacion(cuenta: Cuenta) {
    const respuesta = await peticionCentral(
      app,
      'get',
      '/api/ventas/compra/perfil/separacion',
      cuenta.sesion,
    ).expect(200);
    return respuesta.body as EstadoSeparacionPerfil;
  }

  describe('primer vínculo de un perfil con pedidos (D176)', function () {
    it('el código no lo vincula: lo revisa el soporte y lo aprueba otra persona, sin mover pedidos', async function () {
      const correo = `contacto.${randomBytes(5).toString('hex')}@${DOMINIO_CORREO}`;
      const perfilId = await perfilNuevo(correo);
      await pedidoDe(perfilId);
      const antes = await pedidosDe(perfilId);
      const cuenta = await cuentaNueva();
      expect(await demostrarContacto(cuenta, correo)).toBe(false);
      expect(await titular(perfilId)).toBeNull();
      const caso = await casoDe(cuenta);
      expect(await detalle(caso)).toMatchObject({
        motivo: 'conflicto',
        perfilConPedidos: true,
        impedimento: null,
        cambiosContacto: [],
      });

      expect((await revisar(caso)).body).toEqual({ id: caso, estado: 'por_aprobar' });
      expect((await aprobar(caso, 'aprobada', revisora)).status).toBe(403);
      expect(await titular(perfilId)).toBeNull();
      expect((await aprobar(caso)).body).toEqual({ id: caso, estado: 'vinculado' });
      expect(await titular(perfilId)).toBe(cuenta.id);
      expect(await pedidosDe(perfilId)).toEqual(antes);
    });

    it('la base no admite vincularlo con la decisión de una sola persona ni desde la api', async function () {
      const correo = `contacto.${randomBytes(5).toString('hex')}@${DOMINIO_CORREO}`;
      const perfilId = await perfilNuevo(correo);
      await pedidoDe(perfilId);
      const cuenta = await cuentaNueva();
      expect(await demostrarContacto(cuenta, correo)).toBe(false);
      await expect(
        poolPropietario().query(
          `INSERT INTO revisiones_reclamo_operador (empresa_id, reclamo_id, evidencia_id, cliente_id,
             decision, motivo, requiere_segunda_aprobacion, revisada_por)
           SELECT empresa_id, reclamo_id, id, cliente_id, 'vincular', $2, false, $3
           FROM evidencias_reclamo_perfil WHERE reclamo_id = $1`,
          [await casoDe(cuenta), MOTIVO, revisora.id],
        ),
      ).rejects.toMatchObject({ code: CHECK_INCUMPLIDO });
      const cliente = new pg.Client({ connectionString: process.env.DATABASE_URL });
      await cliente.connect();
      try {
        await cliente.query('BEGIN');
        await cliente.query("SELECT set_config('app.empresa_id', '1', true)");
        await expect(
          cliente.query(
            'UPDATE clientes SET usuario_id = $1, correo_contacto_verificado_en = now() WHERE id = $2',
            [cuenta.id, perfilId],
          ),
        ).rejects.toMatchObject({ code: CHECK_INCUMPLIDO });
        await cliente.query('ROLLBACK');
      } finally {
        await cliente.end();
      }
      expect(await titular(perfilId)).toBeNull();
    });

    it('un pedido que llega antes de la revisión también exige la segunda persona', async function () {
      const correo = `contacto.${randomBytes(5).toString('hex')}@${DOMINIO_CORREO}`;
      const perfilId = await perfilNuevo(`antes.${correo}`);
      await prisma.cliente.update({ where: { id: perfilId }, data: { correoContacto: correo } });
      const cuenta = await cuentaNueva();
      expect(await demostrarContacto(cuenta, correo)).toBe(false);
      const caso = await casoDe(cuenta);
      expect((await detalle(caso)).perfilConPedidos).toBe(false);
      await pedidoDe(perfilId);
      expect((await revisar(caso)).body).toEqual({ id: caso, estado: 'por_aprobar' });
      expect(await titular(perfilId)).toBeNull();
    });
  });

  describe('retiro de una solicitud de separación (D179)', function () {
    it('exige la sesión de esa cuenta y su contraseña, y registra quién y cuándo', async function () {
      const { cuenta, perfilId } = await perfilVinculado(false);
      const otra = await perfilVinculado(false);
      const id = await solicitudConfirmada(cuenta);
      await retirarSeparacion(cuenta, { contrasena: 'otra-clave' }).expect(400);
      await retirarSeparacion(cuenta, { contrasena: undefined }).expect(400);
      await retirarSeparacion(otra.cuenta).expect(409);
      expect((await solicitudSoporte(id)).estado).toBe('confirmada');

      await retirarSeparacion(cuenta).expect(200);
      expect(
        await prisma.solicitudSeparacionPerfil.findUniqueOrThrow({ where: { id } }),
      ).toMatchObject({ retiradaPorId: cuenta.id, retiradaEn: expect.any(Date) as Date });
      expect(await solicitudSoporte(id)).toMatchObject({
        estado: 'retirada',
        retiradaEn: expect.any(String) as string,
        impedimento: null,
      });
      expect(await estadoSeparacion(cuenta)).toMatchObject({ conPerfil: true, estado: null });
      expect((await separar(id)).status).toBe(409);
      expect(await titular(perfilId)).toBe(cuenta.id);
      await retirarSeparacion(cuenta).expect(409);
      for (const sentencia of [
        'UPDATE solicitudes_separacion_perfil SET retirada_en = NULL, retirada_por = NULL WHERE id = $1',
        'UPDATE solicitudes_separacion_perfil SET retirada_en = now() WHERE id = $1',
      ]) {
        await expect(poolPropietario().query(sentencia, [id])).rejects.toMatchObject({
          code: CHECK_INCUMPLIDO,
        });
      }
    });

    it('retirar no pide ni envía un código y solo cambia la solicitud (D183)', async function () {
      const { cuenta, perfilId } = await perfilVinculado(true);
      const id = await solicitudConfirmada(cuenta);
      async function foto() {
        const { rows } = await poolPropietario().query(
          `SELECT to_jsonb(c) AS perfil, to_jsonb(s) - 'retirada_en' - 'retirada_por' - 'actualizado_en' AS solicitud,
             (SELECT count(*)::int FROM correcciones_vinculo_operador v WHERE v.cliente_id = c.id) AS correcciones,
             (SELECT count(*)::int FROM codigos_verificacion_cuenta v WHERE v.usuario_id = s.usuario_id) AS codigos
           FROM clientes c JOIN solicitudes_separacion_perfil s ON s.cliente_id = c.id
           WHERE c.id = $1 AND s.id = $2`,
          [perfilId, id],
        );
        return { filas: rows, pedidos: await pedidosDe(perfilId) };
      }
      const antes = await foto();
      const mensajes = mensajesPara(buzon, cuenta.correo).length;
      await retirarSeparacion(cuenta).expect(200);
      expect(await foto()).toEqual(antes);
      expect(mensajesPara(buzon, cuenta.correo)).toHaveLength(mensajes);
      expect((await solicitudSoporte(id)).estado).toBe('retirada');
    });

    it('sin confirmar también se retira, su código deja de servir y se puede pedir otra', async function () {
      const { cuenta, perfilId } = await perfilVinculado(false);
      await pedirSeparacion(cuenta).expect(202);
      const codigo = codigoRecibido(cuenta.correo);
      const id = await solicitudDe(cuenta);
      await retirarSeparacion(cuenta).expect(200);
      await confirmarSeparacion(cuenta, codigo).expect(400);
      expect((await solicitudSoporte(id)).estado).toBe('retirada');
      await olvidarIntentos(cuenta);

      const nueva = await solicitudConfirmada(cuenta);
      expect(nueva).not.toBe(id);
      expect((await separar(nueva)).body).toMatchObject({ estado: 'separado' });
      expect(await titular(perfilId)).toBeNull();
      expect((await solicitudSoporte(id)).estado).toBe('retirada');
    });

    it('mientras espera la segunda aprobación también se retira, y ya no se puede aprobar', async function () {
      const { cuenta, perfilId } = await perfilVinculado(true);
      const { id } = (await separar(await solicitudConfirmada(cuenta))).body as { id: number };
      await retirarSeparacion(cuenta).expect(200);
      expect(await correccion(id)).toMatchObject({ estado: 'retirada', avisos: [] });
      for (const decision of ['aprobada', 'rechazada']) {
        expect((await resolverCorreccion(id, decision)).status).toBe(409);
      }
      expect(await titular(perfilId)).toBe(cuenta.id);
      expect((await separar(await solicitudConfirmada(cuenta))).body).toMatchObject({
        estado: 'por_aprobar',
      });
    });

    it('una separación ya completada no se retira ni se deshace', async function () {
      const { cuenta, perfilId } = await perfilVinculado(true);
      const solicitudId = await solicitudConfirmada(cuenta);
      const { id } = (await separar(solicitudId)).body as { id: number };
      expect((await resolverCorreccion(id)).body).toEqual({ id, estado: 'separado' });

      await retirarSeparacion(cuenta).expect(409);
      await expect(
        poolPropietario().query(
          `UPDATE solicitudes_separacion_perfil SET retirada_en = now(), retirada_por = usuario_id
           WHERE id = $1`,
          [solicitudId],
        ),
      ).rejects.toMatchObject({ code: CHECK_INCUMPLIDO });
      expect((await correccion(id)).estado).toBe('separado');
      expect(await titular(perfilId)).toBeNull();
    });

    it('si el retiro y la aprobación coinciden, solo una vale', async function () {
      const { cuenta, perfilId } = await perfilVinculado(true);
      const { id } = (await separar(await solicitudConfirmada(cuenta))).body as { id: number };
      await reautenticar(aprobadora);
      const [retiro, aprobacion] = await Promise.all([
        retirarSeparacion(cuenta),
        enviar(`/api/plataforma/correcciones-vinculo/${id}/aprobacion`, aprobadora.sesion, {
          decision: 'aprobada',
          motivo: MOTIVO,
        }),
      ]);
      expect([retiro.status, aprobacion.status].sort()).toEqual([200, 409]);
      const { estado } = await correccion(id);
      expect(estado).toBe(retiro.status === 200 ? 'retirada' : 'separado');
      expect(await titular(perfilId)).toBe(retiro.status === 200 ? cuenta.id : null);
    });
  });

  describe('reautenticación reforzada (D182)', function () {
    it('con un factor, la contraseña sola no basta ni para pedir ni para retirar', async function () {
      const { cuenta } = await perfilVinculado(false);
      expect((await estadoSeparacion(cuenta)).factores).toBeNull();
      const secreto = generarSecretoTotp();
      await poolPropietario().query(
        `INSERT INTO mfa_totp_cuenta (empresa_id, usuario_id, secreto_cifrado, confirmado_en, actualizado_en)
         VALUES (1, $1, $2, now(), now())`,
        [
          cuenta.id,
          cifrarConContexto(
            leerClaveMfa(process.env.CUENTAS_CLAVE_MFA) as Buffer,
            secreto,
            contextoCifradoTotp(1, cuenta.id),
          ),
        ],
      );
      expect((await estadoSeparacion(cuenta)).factores).toMatchObject({ totp: true, passkeys: [] });
      const paso = pasoDeTiempo(Date.now());
      function factor(numero: number) {
        return { reautenticacion: { tipo: 'totp', codigo: codigoTotp(secreto, numero) } };
      }

      await pedirSeparacion(cuenta).expect(400);
      await pedirSeparacion(cuenta, { contrasena: 'otra-clave', ...factor(paso) }).expect(400);
      await pedirSeparacion(cuenta, {
        reautenticacion: { tipo: 'recuperacion', codigo: 'no-existe' },
      }).expect(400);
      expect(
        await prisma.solicitudSeparacionPerfil.count({ where: { usuarioId: cuenta.id } }),
      ).toBe(0);
      await expect(
        poolPropietario().query(
          `INSERT INTO solicitudes_separacion_perfil (empresa_id, usuario_id, cliente_id, actualizado_en)
           SELECT 1, usuario_id, id, now() FROM clientes WHERE usuario_id = $1`,
          [cuenta.id],
        ),
      ).rejects.toMatchObject({ code: CHECK_INCUMPLIDO });

      await olvidarIntentos(cuenta);
      await pedirSeparacion(cuenta, factor(paso)).expect(202);
      await confirmarSeparacion(cuenta, codigoRecibido(cuenta.correo)).expect(200);
      const id = await solicitudDe(cuenta);
      expect(await solicitudSoporte(id)).toMatchObject({ estado: 'confirmada', conFactor: true });

      await retirarSeparacion(cuenta).expect(400);
      await retirarSeparacion(cuenta, factor(paso)).expect(400);
      expect((await solicitudSoporte(id)).estado).toBe('confirmada');
      await olvidarIntentos(cuenta);
      await retirarSeparacion(cuenta, factor(paso + 1)).expect(200);
      expect((await solicitudSoporte(id)).estado).toBe('retirada');
    });

    it('sin MFA bastan la contraseña y el código, y queda registrado que no hubo factor', async function () {
      const { cuenta } = await perfilVinculado(false);
      const id = await solicitudConfirmada(cuenta);
      expect(await solicitudSoporte(id)).toMatchObject({ estado: 'confirmada', conFactor: false });
    });
  });

  describe('avisos de correcciones (D180)', function () {
    function avisosA(cuenta: Cuenta) {
      return mensajesPara(buzon, cuenta.correo).filter(function (mensaje) {
        return mensaje.asunto.startsWith('Un perfil de cliente');
      });
    }

    async function vaciarCola(): Promise<void> {
      for (let vuelta = 0; vuelta < 20; vuelta += 1) {
        const { rows } = await poolPropietario().query(
          `SELECT 1 FROM avisos_correccion_vinculo
           WHERE estado = 'pendiente' AND proximo_intento_en <= now() AND revision_desde IS NULL LIMIT 1`,
        );
        if (rows.length === 0) {
          return;
        }
        await avisos.procesar();
      }
    }

    async function vencerEspera(
      id: number,
      origen: 'correccion_id' | 'reclamo_id' = 'correccion_id',
    ): Promise<void> {
      await poolPropietario().query(
        `UPDATE avisos_correccion_vinculo SET proximo_intento_en = now() - interval '1 second' WHERE ${origen} = $1`,
        [id],
      );
    }

    async function primerVinculoPorAprobar() {
      const correo = `contacto.${randomBytes(5).toString('hex')}@${DOMINIO_CORREO}`;
      const perfilId = await perfilNuevo(correo);
      await pedidoDe(perfilId);
      const cuenta = await cuentaNueva();
      expect(await demostrarContacto(cuenta, correo)).toBe(false);
      const caso = await casoDe(cuenta);
      expect((await revisar(caso)).body).toEqual({ id: caso, estado: 'por_aprobar' });
      return { caso, correo, cuenta, perfilId };
    }

    async function perfilYPedidos(perfilId: number) {
      const { rows } = await poolPropietario().query(
        'SELECT to_jsonb(c) AS perfil FROM clientes c WHERE id = $1',
        [perfilId],
      );
      return { perfil: rows, pedidos: await pedidosDe(perfilId) };
    }

    async function separacionCompleta() {
      const vinculo = await perfilVinculado(false);
      const { id } = (await separar(await solicitudConfirmada(vinculo.cuenta))).body as {
        id: number;
      };
      return { ...vinculo, id };
    }

    beforeEach(vaciarCola);

    it('el primer vínculo con pedidos avisa solo a la cuenta que recibe el perfil, después de la segunda aprobación (D184)', async function () {
      const { caso, correo, cuenta, perfilId } = await primerVinculoPorAprobar();
      expect((await detalle(caso)).avisos).toEqual([]);
      expect((await aprobar(caso, 'aprobada', revisora)).status).toBe(403);
      expect((await detalle(caso)).avisos).toEqual([]);

      expect((await aprobar(caso)).body).toEqual({ id: caso, estado: 'vinculado' });
      expect((await detalle(caso)).avisos).toEqual([
        { ...AVISO_PENDIENTE, tipo: 'perfil_recibido' },
      ]);
      expect(avisosA(cuenta)).toHaveLength(0);
      const antes = await perfilYPedidos(perfilId);
      await vaciarCola();

      const [enviado, ...otros] = avisosA(cuenta);
      expect(otros).toEqual([]);
      const aviso = await prisma.avisoCorreccionVinculo.findUniqueOrThrow({
        where: { reclamoId: caso },
      });
      expect(aviso.usuarioId).toBe(cuenta.id);
      expect(enviado.claveIdempotencia).toBe(`${aviso.identificador}:1`);
      expect(
        mensajesPara(buzon, correo).filter(function (mensaje) {
          return mensaje.asunto.startsWith('Un perfil de cliente');
        }),
      ).toEqual([]);
      for (const reservado of [cuenta.correo, correo, NOMBRE_PERFIL, 'pedido', 'http']) {
        expect(enviado.texto).not.toContain(reservado);
      }
      expect((await detalle(caso)).avisos).toEqual([
        {
          ...AVISO_PENDIENTE,
          proximoIntentoEn: null,
          tipo: 'perfil_recibido',
          estado: 'enviado',
          intentos: 1,
          fallo: null,
          resueltoEn: expect.any(String) as string,
          ultimoIntento: intentoDe('aceptado'),
        },
      ]);
      expect(await perfilYPedidos(perfilId)).toEqual(antes);
    });

    it('rechazar la segunda aprobación, o vincular un perfil sin pedidos, no avisa', async function () {
      const { caso } = await primerVinculoPorAprobar();
      expect((await aprobar(caso, 'rechazada')).status).toBe(200);
      expect((await detalle(caso)).avisos).toEqual([]);

      const correo = `contacto.${randomBytes(5).toString('hex')}@${DOMINIO_CORREO}`;
      const perfilId = await perfilNuevo(`previo.${correo}`);
      await prisma.cliente.update({ where: { id: perfilId }, data: { correoContacto: correo } });
      const cuenta = await cuentaNueva();
      expect(await demostrarContacto(cuenta, correo)).toBe(false);
      const sinPedidos = await casoDe(cuenta);
      expect((await revisar(sinPedidos)).body).toEqual({ id: sinPedidos, estado: 'vinculado' });
      expect((await detalle(sinPedidos)).avisos).toEqual([]);
    });

    it('sin correo verificado o con el envío fallido el primer vínculo se conserva', async function () {
      const sinCorreo = await primerVinculoPorAprobar();
      await aprobar(sinCorreo.caso);
      await prisma.usuario.update({
        where: { id: sinCorreo.cuenta.id },
        data: { correoVerificadoEn: null },
      });
      await vaciarCola();
      expect(avisosA(sinCorreo.cuenta)).toHaveLength(0);
      expect(await detalle(sinCorreo.caso)).toMatchObject({
        estado: 'vinculado',
        avisos: [{ estado: 'pendiente', intentos: 0, fallo: null, destinatarioVerificado: false }],
      });
      expect(await titular(sinCorreo.perfilId)).toBe(sinCorreo.cuenta.id);

      const conFallo = await primerVinculoPorAprobar();
      await aprobar(conFallo.caso);
      const envio = jest
        .spyOn(buzon, 'enviar')
        .mockRejectedValue(new ErrorCorreoTransaccional('sin canal'));
      try {
        await avisos.procesar();
        expect(await detalle(conFallo.caso)).toMatchObject({
          estado: 'vinculado',
          avisos: [{ estado: 'pendiente', intentos: 1, fallo: 'envio_fallido' }],
        });
      } finally {
        envio.mockRestore();
      }
      await vencerEspera(conFallo.caso, 'reclamo_id');
      await avisos.procesar();
      expect(avisosA(conFallo.cuenta)).toHaveLength(1);
      expect(await titular(conFallo.perfilId)).toBe(conFallo.cuenta.id);
    });

    it.each([
      ['se registra la incertidumbre', false],
      ['el proceso cae antes de registrarla', true],
    ])(
      'un corte entre la respuesta del proveedor y su registro deja el resultado incierto, sin otro envío: %s (D201)',
      async function (_caso, caida) {
        const { caso, cuenta, perfilId } = await primerVinculoPorAprobar();
        await aprobar(caso);
        const antes = await perfilYPedidos(perfilId);
        const decisionesAntes = await detalle(caso);
        const repositorio = app.get(AvisosVinculoRepository);
        const marcar = jest.spyOn(repositorio, 'enviado').mockRejectedValue(new Error('corte'));
        const incierto = jest.spyOn(repositorio, 'incierto');
        if (caida) {
          incierto.mockRejectedValue(new Error('corte'));
        }
        try {
          await avisos.procesar();
        } finally {
          marcar.mockRestore();
          incierto.mockRestore();
        }
        expect(avisosA(cuenta)).toHaveLength(1);
        if (caida) {
          expect((await detalle(caso)).avisos).toMatchObject([
            { motivoRevision: null, ultimoIntento: { estado: 'en_curso' } },
          ]);
          await avisos.procesar();
          expect((await detalle(caso)).avisos[0].motivoRevision).toBeNull();
        }
        for (let vuelta = 0; vuelta < 3; vuelta += 1) {
          await vencerEspera(caso, 'reclamo_id');
          await avisos.procesar();
        }
        expect(avisosA(cuenta)).toHaveLength(1);
        expect((await detalle(caso)).avisos).toEqual([
          {
            ...AVISO_PENDIENTE,
            tipo: 'perfil_recibido',
            proximoIntentoEn: null,
            intentos: 1,
            fallo: 'resultado_incierto',
            motivoRevision: 'resultado_incierto',
            ultimoIntento: intentoDe('incierto'),
          },
        ]);
        expect(await perfilYPedidos(perfilId)).toEqual(antes);
        expect(await detalle(caso)).toMatchObject({
          estado: 'vinculado',
          revisiones: decisionesAntes.revisiones,
        });
        expect(await prisma.avisoCorreccionVinculo.count({ where: { reclamoId: caso } })).toBe(1);
      },
    );

    it('un aviso anterior a los intentos registrados que agotó el calendario se cierra sin enviar de nuevo', async function () {
      const { caso, cuenta } = await primerVinculoPorAprobar();
      await aprobar(caso);
      for (let intento = 0; intento < MAXIMO_INTENTOS_AVISO; intento += 1) {
        await poolPropietario().query(
          `UPDATE avisos_correccion_vinculo SET intentos = intentos + 1 WHERE reclamo_id = $1`,
          [caso],
        );
      }
      await avisos.procesar();
      expect(avisosA(cuenta)).toHaveLength(0);
      expect(await detalle(caso)).toMatchObject({
        estado: 'vinculado',
        avisos: [
          { estado: 'no_entregado', intentos: MAXIMO_INTENTOS_AVISO, fallo: 'envio_fallido' },
        ],
      });
    });

    it('cada espera sigue el calendario aprobado, con una variación que solo la alarga (D187)', async function () {
      const { id } = await separacionCompleta();
      const envio = jest
        .spyOn(buzon, 'enviar')
        .mockRejectedValue(new ErrorCorreoTransaccional('sin canal'));
      const esperas: number[] = [];
      try {
        for (let intento = 1; intento < MAXIMO_INTENTOS_AVISO; intento += 1) {
          await avisos.procesar();
          const { rows } = await poolPropietario().query<{ segundos: number }>(
            `SELECT round(extract(epoch FROM proximo_intento_en - now()))::int AS segundos
             FROM avisos_correccion_vinculo WHERE correccion_id = $1`,
            [id],
          );
          esperas.push(rows[0].segundos);
          await vencerEspera(id);
        }
      } finally {
        envio.mockRestore();
      }
      expect(esperas).toHaveLength(5);
      for (const [indice, esperada] of [60, 300, 900, 3600, 21600].entries()) {
        expect(esperas[indice]).toBeGreaterThanOrEqual(esperada - 5);
        expect(esperas[indice]).toBeLessThanOrEqual(esperada * 1.2 + 1);
      }
    });

    it('la base no admite avisos de un reclamo ajeno, sin completar o con el identificador cambiado', async function () {
      const pendiente = await primerVinculoPorAprobar();
      const completo = await primerVinculoPorAprobar();
      await aprobar(completo.caso);
      const alta = `INSERT INTO avisos_correccion_vinculo (empresa_id, reclamo_id, usuario_id, tipo)
        VALUES (1, $1, $2, 'perfil_recibido')`;
      for (const [sentencia, valores, codigo] of [
        [alta, [pendiente.caso, pendiente.cuenta.id], CHECK_INCUMPLIDO],
        [alta, [completo.caso, completo.cuenta.id], '23505'],
        [
          'UPDATE avisos_correccion_vinculo SET identificador = gen_random_uuid() WHERE reclamo_id = $1',
          [completo.caso],
          CHECK_INCUMPLIDO,
        ],
      ] as const) {
        await expect(poolPropietario().query(sentencia, [...valores])).rejects.toMatchObject({
          code: codigo,
        });
      }
      const aviso = await prisma.avisoCorreccionVinculo.findUniqueOrThrow({
        where: { reclamoId: completo.caso },
      });
      expect(await visiblesPorEmpresa('avisos_correccion_vinculo', aviso.id)).toEqual([1, 0, 0]);
    });

    it('al revincular avisa una vez a cada cuenta, sin nombres, correos ajenos ni pedidos', async function () {
      const caso = await casoConOtraCuenta(true);
      const anterior = caso.anterior as Cuenta;
      const { id } = (await proponer(caso.id)).body as { id: number };
      await avisos.procesar();
      expect((await correccion(id)).avisos).toEqual([]);
      expect(avisosA(anterior)).toHaveLength(0);

      expect((await resolverCorreccion(id)).status).toBe(200);
      expect(avisosA(anterior)).toHaveLength(0);
      await Promise.all([avisos.procesar(), avisos.procesar()]);
      await vaciarCola();

      const enviados = [...avisosA(anterior), ...avisosA(caso.reclamante)];
      expect(
        enviados.map(function (mensaje) {
          return mensaje.asunto;
        }),
      ).toEqual([
        'Un perfil de cliente se separó de tu cuenta de Almacenity',
        'Un perfil de cliente se vinculó a tu cuenta de Almacenity',
      ]);
      const texto = enviados
        .map(function (mensaje) {
          return mensaje.texto;
        })
        .join('\n');
      for (const reservado of [anterior.correo, caso.correo, NOMBRE_PERFIL, 'pedido', 'http']) {
        expect(texto).not.toContain(reservado);
      }
      const enviado = {
        ...AVISO_PENDIENTE,
        proximoIntentoEn: null,
        estado: 'enviado',
        intentos: 1,
        fallo: null,
        resueltoEn: expect.any(String) as string,
        ultimoIntento: intentoDe('aceptado'),
      };
      expect((await correccion(id)).avisos).toEqual([
        { ...enviado, tipo: 'perfil_separado' },
        { ...enviado, tipo: 'perfil_recibido' },
      ]);
      const { rows } = await poolPropietario().query<{ fila: string }>(
        'SELECT a::text AS fila FROM avisos_correccion_vinculo a WHERE correccion_id = $1',
        [id],
      );
      expect(JSON.stringify(rows)).not.toContain('@');
    });

    it('al separar solo avisa a la cuenta que lo pidió; una propuesta rechazada no avisa', async function () {
      const { cuenta, id } = await separacionCompleta();
      const caso = await casoConOtraCuenta(true);
      const propuesta = (await proponer(caso.id)).body as { id: number };
      await resolverCorreccion(propuesta.id, 'rechazada');
      await vaciarCola();
      expect(avisosA(cuenta)).toHaveLength(1);
      expect((await correccion(id)).avisos).toHaveLength(1);
      expect((await correccion(propuesta.id)).avisos).toEqual([]);
    });

    it('un fallo se reintenta después de la espera y no duplica ni deshace la corrección', async function () {
      const { cuenta, perfilId, id } = await separacionCompleta();
      const envio = jest
        .spyOn(buzon, 'enviar')
        .mockRejectedValue(new ErrorCorreoTransaccional('sin canal'));
      try {
        await avisos.procesar();
        expect((await correccion(id)).avisos).toEqual([
          {
            ...AVISO_PENDIENTE,
            intentos: 1,
            fallo: 'envio_fallido',
            ultimoIntento: intentoDe('rechazado'),
          },
        ]);
        await avisos.procesar();
        expect(envio).toHaveBeenCalledTimes(1);
      } finally {
        envio.mockRestore();
      }
      await vencerEspera(id);
      await avisos.procesar();
      expect(avisosA(cuenta)).toHaveLength(1);
      expect((await correccion(id)).avisos).toEqual([
        expect.objectContaining({ estado: 'enviado', intentos: 2, fallo: null }),
      ]);
      await avisos.procesar();
      expect(avisosA(cuenta)).toHaveLength(1);
      expect(await correccion(id)).toMatchObject({ estado: 'separado' });
      expect(await titular(perfilId)).toBeNull();
    });

    it('después del último intento queda registrado como no entregado y el resultado se conserva', async function () {
      const { perfilId, id } = await separacionCompleta();
      const envio = jest
        .spyOn(buzon, 'enviar')
        .mockRejectedValue(new ErrorCorreoTransaccional('sin canal'));
      try {
        for (let intento = 0; intento <= MAXIMO_INTENTOS_AVISO; intento += 1) {
          await avisos.procesar();
          await vencerEspera(id).catch(function (error: { code: string }) {
            expect(error.code).toBe(CHECK_INCUMPLIDO);
          });
        }
        expect(envio).toHaveBeenCalledTimes(MAXIMO_INTENTOS_AVISO);
      } finally {
        envio.mockRestore();
      }
      expect(await correccion(id)).toMatchObject({
        estado: 'separado',
        avisos: [
          { estado: 'no_entregado', intentos: MAXIMO_INTENTOS_AVISO, fallo: 'envio_fallido' },
        ],
      });
      expect(await titular(perfilId)).toBeNull();
    });

    it('sin correo verificado espera sin gastar intentos, y se envía solo cuando hay uno (D192)', async function () {
      const { cuenta, perfilId, id } = await separacionCompleta();
      await prisma.usuario.update({
        where: { id: cuenta.id },
        data: { correoVerificadoEn: null },
      });
      await vaciarCola();
      expect(avisosA(cuenta)).toHaveLength(0);
      expect(await correccion(id)).toMatchObject({
        estado: 'separado',
        avisos: [{ estado: 'pendiente', intentos: 0, fallo: null, destinatarioVerificado: false }],
      });
      expect(await titular(perfilId)).toBeNull();
      await prisma.usuario.update({
        where: { id: cuenta.id },
        data: { correoVerificadoEn: new Date() },
      });
      await vaciarCola();
      expect(avisosA(cuenta)).toHaveLength(1);
      expect((await correccion(id)).avisos).toMatchObject([{ estado: 'enviado', intentos: 1 }]);
    });

    it('la cola queda en su empresa, no admite avisos inventados y no se borra', async function () {
      const { cuenta, id } = await separacionCompleta();
      const aviso = await prisma.avisoCorreccionVinculo.findFirstOrThrow({
        where: { correccionId: id },
      });
      expect(await visiblesPorEmpresa('avisos_correccion_vinculo', aviso.id)).toEqual([1, 0, 0]);
      for (const [sentencia, valores] of [
        [
          `INSERT INTO avisos_correccion_vinculo (empresa_id, correccion_id, usuario_id, tipo)
           VALUES (1, $1, $2, 'perfil_recibido')`,
          [id, cuenta.id],
        ],
        ['UPDATE avisos_correccion_vinculo SET usuario_id = 1 WHERE id = $1', [aviso.id]],
        ['DELETE FROM avisos_correccion_vinculo WHERE id = $1', [aviso.id]],
      ] as const) {
        await expect(poolPropietario().query(sentencia, [...valores])).rejects.toMatchObject({
          code: CHECK_INCUMPLIDO,
        });
      }
    });
  });

  describe('reenvío manual y reintentos de avisos (D186 a D193)', function () {
    const AMBITO = ambitoDePlazo({ tipo: 'instancia', identificador: 'buzon_local' });
    const ACEPTA_DUPLICADO = { aceptaDuplicado: true };
    const MOTIVO_REENVIO = 'El canal de correo volvió a funcionar';

    async function filaAviso(caso: number) {
      return prisma.avisoCorreccionVinculo.findUniqueOrThrow({ where: { reclamoId: caso } });
    }

    async function primerCasoPendiente() {
      const correo = `contacto.${randomBytes(5).toString('hex')}@${DOMINIO_CORREO}`;
      await pedidoDe(await perfilNuevo(correo));
      const cuenta = await cuentaNueva();
      expect(await demostrarContacto(cuenta, correo)).toBe(false);
      return { caso: await casoDe(cuenta) };
    }

    async function vinculoAvisado() {
      const correo = `contacto.${randomBytes(5).toString('hex')}@${DOMINIO_CORREO}`;
      const perfilId = await perfilNuevo(correo);
      await pedidoDe(perfilId);
      const cuenta = await cuentaNueva();
      expect(await demostrarContacto(cuenta, correo)).toBe(false);
      const caso = await casoDe(cuenta);
      await revisar(caso);
      expect((await aprobar(caso)).body).toEqual({ id: caso, estado: 'vinculado' });
      return { caso, cuenta, perfilId, avisoId: (await filaAviso(caso)).id };
    }

    async function vencer(avisoId: number): Promise<void> {
      await poolPropietario().query(
        `UPDATE avisos_correccion_vinculo SET proximo_intento_en = now() - interval '1 second'
         WHERE id = $1 AND estado = 'pendiente'`,
        [avisoId],
      );
    }

    async function tomarYPerder(avisoId: number) {
      const tomado = await app.get(AvisosVinculoRepository).tomar(1, [60_000], AMBITO, 1000);
      if (tomado?.id !== avisoId) {
        throw new Error('No se tomó el aviso');
      }
      await vencer(avisoId);
      await avisos.procesar();
      return tomado;
    }

    async function agotar(avisoId: number): Promise<(string | undefined)[]> {
      const envio = jest
        .spyOn(buzon, 'enviar')
        .mockRejectedValue(new ErrorCorreoTransaccional('sin canal'));
      try {
        for (let intento = 0; intento < MAXIMO_INTENTOS_AVISO; intento += 1) {
          await vencer(avisoId);
          await avisos.procesar();
        }
        return envio.mock.calls.map(function ([mensaje]) {
          return mensaje.claveIdempotencia;
        });
      } finally {
        envio.mockRestore();
      }
    }

    function pedirReenvio(
      avisoId: number,
      generacion: number,
      persona = reenviadora,
      adicional: object = {},
    ) {
      return enviar(`/api/plataforma/avisos-vinculo/${avisoId}/reenvio`, persona.sesion, {
        generacion,
        motivo: MOTIVO_REENVIO,
        ...adicional,
      });
    }

    async function reenviar(
      avisoId: number,
      generacion: number,
      persona = reenviadora,
      adicional: object = {},
    ) {
      await reautenticar(persona);
      return pedirReenvio(avisoId, generacion, persona, adicional);
    }

    async function fotoDelNegocio(caso: number, perfilId: number, cuentaId: number) {
      const { rows } = await poolPropietario().query(
        `SELECT (SELECT to_jsonb(c) FROM clientes c WHERE id = $2) AS perfil,
           (SELECT to_jsonb(u) FROM usuarios u WHERE id = $3) AS cuenta,
           (SELECT jsonb_agg(to_jsonb(p) ORDER BY p.id) FROM pedidos p WHERE cliente_id = $2) AS pedidos,
           (SELECT jsonb_agg(to_jsonb(r) ORDER BY r.id) FROM revisiones_reclamo_operador r
            WHERE reclamo_id = $1) AS revisiones,
           (SELECT jsonb_agg(to_jsonb(a) ORDER BY a.id) FROM aprobaciones_reclamo_operador a
            JOIN revisiones_reclamo_operador r ON r.id = a.revision_id
            WHERE r.reclamo_id = $1) AS aprobaciones,
           (SELECT count(*) FROM correcciones_vinculo_operador WHERE cliente_id = $2) AS correcciones`,
        [caso, perfilId, cuentaId],
      );
      return rows[0] as Record<string, unknown>;
    }

    async function envejecer(avisoId: number, intervalo: string): Promise<void> {
      const cliente = await poolPropietario().connect();
      try {
        await cliente.query('BEGIN');
        await cliente.query('ALTER TABLE reenvios_aviso_vinculo DISABLE TRIGGER USER');
        await cliente.query(
          `UPDATE reenvios_aviso_vinculo SET solicitado_en = solicitado_en - $2::interval
           WHERE aviso_id = $1`,
          [avisoId, intervalo],
        );
        await cliente.query('ALTER TABLE reenvios_aviso_vinculo ENABLE TRIGGER USER');
        await cliente.query('COMMIT');
      } catch (error) {
        await cliente.query('ROLLBACK');
        throw error;
      } finally {
        cliente.release();
      }
    }

    async function verificarCorreo(cuenta: Cuenta, verificado: boolean): Promise<void> {
      await prisma.usuario.update({
        where: { id: cuenta.id },
        data: { correoVerificadoEn: verificado ? new Date() : null },
      });
    }

    beforeEach(async function () {
      await poolPropietario().query(
        `UPDATE avisos_correccion_vinculo SET proximo_intento_en = now() + interval '1 day'
         WHERE estado = 'pendiente'`,
      );
    });

    it('agotar los reintentos conserva el aviso y el reenvío abre otra generación, auditada y sin repetir el vínculo', async function () {
      const { caso, cuenta, perfilId, avisoId } = await vinculoAvisado();
      const antes = await fotoDelNegocio(caso, perfilId, cuenta.id);
      const { identificador } = await filaAviso(caso);
      expect(await agotar(avisoId)).toEqual(
        Array(MAXIMO_INTENTOS_AVISO).fill(`${identificador}:1`),
      );
      const agotado = (await detalle(caso)).avisos[0];
      expect(agotado).toMatchObject({
        id: avisoId,
        generacion: 1,
        estado: 'no_entregado',
        intentos: MAXIMO_INTENTOS_AVISO,
        fallo: 'envio_fallido',
        proximoIntentoEn: null,
        reenvios: [],
      });

      const respuesta = await reenviar(avisoId, 1);
      expect(respuesta.status).toBe(200);
      expect(respuesta.body).toEqual({ id: avisoId, generacion: 2 });
      const reenvio = {
        generacion: 2,
        motivo: MOTIVO_REENVIO,
        solicitadoPor: 'Operador de soporte',
        solicitadoEn: expect.any(String) as string,
        aceptoDuplicado: false,
        anterior: {
          intentos: MAXIMO_INTENTOS_AVISO,
          fallo: 'envio_fallido',
          resueltoEn: agotado.resueltoEn,
        },
      };
      expect((await detalle(caso)).avisos).toEqual([
        {
          ...AVISO_PENDIENTE,
          id: avisoId,
          tipo: 'perfil_recibido',
          generacion: 2,
          reenvios: [reenvio],
          ultimoIntento: intentoDe('rechazado'),
          reenvioDisponibleEn: expect.any(String) as string,
        },
      ]);
      const { solicitadoPorId } = await prisma.reenvioAvisoVinculo.findFirstOrThrow({
        where: { avisoId },
      });
      expect(solicitadoPorId).toBe(reenviadora.id);

      const marcar = jest
        .spyOn(app.get(AvisosVinculoRepository), 'enviado')
        .mockRejectedValueOnce(new Error('corte'));
      try {
        await avisos.procesar();
        await vencer(avisoId);
        await avisos.procesar();
        expect(marcar).toHaveBeenCalledTimes(2);
      } finally {
        marcar.mockRestore();
      }
      const recibidos = mensajesPara(buzon, cuenta.correo).filter(function (mensaje) {
        return mensaje.asunto.startsWith('Un perfil de cliente');
      });
      expect(recibidos).toHaveLength(1);
      expect(recibidos[0].claveIdempotencia).toBe(`${identificador}:2`);
      for (const reservado of [cuenta.correo, NOMBRE_PERFIL, MOTIVO_REENVIO, 'pedido', 'http']) {
        expect(recibidos[0].texto).not.toContain(reservado);
      }
      expect((await detalle(caso)).avisos[0]).toMatchObject({
        generacion: 2,
        estado: 'enviado',
        intentos: 1,
        reenvios: [reenvio],
      });
      expect((await filaAviso(caso)).identificador).toBe(identificador);
      expect(await fotoDelNegocio(caso, perfilId, cuenta.id)).toEqual(antes);
      expect((await reenviar(avisoId, 2)).status).toBe(409);
    });

    it('un reenvío agotado se puede volver a pedir y conserva el resultado de cada generación', async function () {
      const { caso, avisoId } = await vinculoAvisado();
      const { identificador } = await filaAviso(caso);
      await agotar(avisoId);
      await reenviar(avisoId, 1);
      expect(new Set(await agotar(avisoId))).toEqual(new Set([`${identificador}:2`]));
      await envejecer(avisoId, '16 minutes');
      expect((await reenviar(avisoId, 2)).body).toEqual({ id: avisoId, generacion: 3 });
      const [aviso] = (await detalle(caso)).avisos;
      expect(
        aviso.reenvios.map(function (reenvio) {
          return [reenvio.generacion, reenvio.anterior.intentos, reenvio.anterior.fallo];
        }),
      ).toEqual([
        [2, MAXIMO_INTENTOS_AVISO, 'envio_fallido'],
        [3, MAXIMO_INTENTOS_AVISO, 'envio_fallido'],
      ]);
    });

    it('reenviar exige permiso, reautenticación, motivo y la generación vigente', async function () {
      const { caso, avisoId } = await vinculoAvisado();
      expect((await reenviar(avisoId, 1)).status).toBe(409);
      await agotar(avisoId);
      expect((await reenviar(avisoId, 1, aprobadora)).status).toBe(403);
      expect((await reenviar(avisoId, 1, revisora)).status).toBe(403);
      await poolPropietario().query(
        'UPDATE sesiones_operador SET reautenticada_en = NULL WHERE operador_id = $1',
        [reenviadora.id],
      );
      const sinFactor = await pedirReenvio(avisoId, 1);
      expect(sinFactor.status).toBe(403);
      expect(sinFactor.body).toMatchObject({ codigo: CODIGO_REAUTENTICACION_PENDIENTE });
      expect((await reenviar(avisoId, 2)).status).toBe(409);
      expect((await reenviar(2_000_000_000, 1)).status).toBe(404);
      for (const cuerpo of [
        { generacion: 1, motivo: 'corto' },
        { generacion: 0, motivo: MOTIVO_REENVIO },
        { motivo: MOTIVO_REENVIO },
        { generacion: 1, motivo: MOTIVO_REENVIO, correo: 'otra@ejemplo.test' },
      ]) {
        await enviar(
          `/api/plataforma/avisos-vinculo/${avisoId}/reenvio`,
          reenviadora.sesion,
          cuerpo,
        ).expect(400);
      }
      expect(await filaAviso(caso)).toMatchObject({ estado: 'no_entregado', generacion: 1 });
      expect(await prisma.reenvioAvisoVinculo.count({ where: { avisoId } })).toBe(0);
    });

    it('dos reenvíos simultáneos abren una sola generación', async function () {
      const { avisoId } = await vinculoAvisado();
      await agotar(avisoId);
      const otra = await operador([VER, REENVIAR]);
      await reautenticar(reenviadora);
      await reautenticar(otra);
      const respuestas = await Promise.all([
        pedirReenvio(avisoId, 1),
        pedirReenvio(avisoId, 1, otra),
      ]);
      expect(
        respuestas
          .map(function (respuesta) {
            return respuesta.status;
          })
          .sort(),
      ).toEqual([200, 409]);
      expect(await prisma.reenvioAvisoVinculo.count({ where: { avisoId } })).toBe(1);
    });

    it('entre dos reenvíos pasan al menos 15 minutos (D191)', async function () {
      const { caso, avisoId } = await vinculoAvisado();
      await agotar(avisoId);
      expect((await reenviar(avisoId, 1)).status).toBe(200);
      await agotar(avisoId);
      await envejecer(avisoId, '14 minutes');
      const temprano = await reenviar(avisoId, 2);
      expect(temprano.status).toBe(429);
      const [aviso] = (await detalle(caso)).avisos;
      expect(aviso).toMatchObject({ estado: 'no_entregado', generacion: 2 });
      const { solicitadoEn } = await prisma.reenvioAvisoVinculo.findFirstOrThrow({
        where: { avisoId },
      });
      expect(new Date(aviso.reenvioDisponibleEn as string).getTime()).toBe(
        solicitadoEn.getTime() + 15 * 60_000,
      );
      await envejecer(avisoId, '2 minutes');
      expect((await detalle(caso)).avisos[0].reenvioDisponibleEn).toBeNull();
      expect((await reenviar(avisoId, 2)).body).toEqual({ id: avisoId, generacion: 3 });
    });

    it('tres reenvíos en 24 horas, también con dos operadores a la vez, y la ventana es móvil (D191)', async function () {
      const { caso, cuenta, perfilId, avisoId } = await vinculoAvisado();
      const antes = await fotoDelNegocio(caso, perfilId, cuenta.id);
      const otra = await operador([VER, REENVIAR]);
      for (const generacion of [1, 2]) {
        await agotar(avisoId);
        expect((await reenviar(avisoId, generacion)).status).toBe(200);
        await envejecer(avisoId, '1 hour');
      }
      await agotar(avisoId);
      await reautenticar(reenviadora);
      await reautenticar(otra);
      const respuestas = await Promise.all([
        pedirReenvio(avisoId, 3),
        pedirReenvio(avisoId, 3, otra),
      ]);
      expect(
        respuestas
          .map(function (respuesta) {
            return respuesta.status;
          })
          .sort(),
      ).toEqual([200, 409]);
      await agotar(avisoId);
      await envejecer(avisoId, '1 hour');

      await reautenticar(reenviadora);
      await reautenticar(otra);
      const excedidas = await Promise.all([
        pedirReenvio(avisoId, 4),
        pedirReenvio(avisoId, 4, otra),
      ]);
      for (const respuesta of excedidas) {
        expect(respuesta.status).toBe(429);
      }
      expect(await prisma.reenvioAvisoVinculo.count({ where: { avisoId } })).toBe(3);
      const primero = await prisma.reenvioAvisoVinculo.findFirstOrThrow({
        where: { avisoId },
        orderBy: { id: 'asc' },
      });
      expect(
        new Date((await detalle(caso)).avisos[0].reenvioDisponibleEn as string).getTime(),
      ).toBe(primero.solicitadoEn.getTime() + 24 * 3_600_000);

      await envejecer(avisoId, '21 hours 1 minute');
      expect((await reenviar(avisoId, 4)).body).toEqual({ id: avisoId, generacion: 5 });
      await agotar(avisoId);
      await envejecer(avisoId, '30 minutes');
      expect((await reenviar(avisoId, 5)).status).toBe(429);
      expect(await fotoDelNegocio(caso, perfilId, cuenta.id)).toEqual(antes);
    }, 30_000);

    it('sin correo verificado no se reenvía ni se gasta un reenvío, hasta que exista uno (D192)', async function () {
      const { caso, cuenta, perfilId, avisoId } = await vinculoAvisado();
      await agotar(avisoId);
      await verificarCorreo(cuenta, false);
      const rechazado = await reenviar(avisoId, 1);
      expect(rechazado.status).toBe(409);
      expect(rechazado.body).toMatchObject({ impedimento: 'sin_correo_verificado' });
      expect((await detalle(caso)).avisos).toMatchObject([
        { estado: 'no_entregado', generacion: 1, destinatarioVerificado: false, reenvios: [] },
      ]);
      await verificarCorreo(cuenta, true);
      expect((await reenviar(avisoId, 1)).status).toBe(200);

      await verificarCorreo(cuenta, false);
      await avisos.procesar();
      expect(await filaAviso(caso)).toMatchObject({ estado: 'pendiente', intentos: 0 });
      await verificarCorreo(cuenta, true);
      await avisos.procesar();
      expect(await filaAviso(caso)).toMatchObject({ estado: 'enviado', intentos: 1 });
      expect(await titular(perfilId)).toBe(cuenta.id);
    });

    it('el permiso de reenviar no revisa casos ni se combina con el de empresas (D190)', async function () {
      const { caso } = await primerCasoPendiente();
      expect((await revisar(caso, 'vincular', reenviadora)).status).toBe(403);
      await expect(crearOperador([REENVIAR, 'plataforma.empresas.ver'])).rejects.toMatchObject({
        code: CHECK_INCUMPLIDO,
      });
    });

    it('un intento tardío de la generación anterior no cambia la nueva', async function () {
      const { caso, avisoId } = await vinculoAvisado();
      const tardio = await tomarYPerder(avisoId);
      expect(tardio).toMatchObject({ id: avisoId, generacion: 1, intentos: 1 });
      expect((await reenviar(avisoId, 1, reenviadora, ACEPTA_DUPLICADO)).status).toBe(200);
      const repositorio = app.get(AvisosVinculoRepository);
      await repositorio.enviado(tardio);
      await repositorio.rechazado(tardio, null, null, AMBITO);
      await repositorio.incierto(tardio, true);
      expect(await filaAviso(caso)).toMatchObject({
        estado: 'pendiente',
        generacion: 2,
        intentos: 0,
        ultimoFallo: null,
        resultadoIncierto: false,
      });
      expect(
        await prisma.intentoAvisoVinculo.findMany({
          where: { avisoId },
          select: { generacion: true, estado: true },
        }),
      ).toEqual([{ generacion: 1, estado: 'aceptado' }]);
    });

    it('respeta el Retry-After del proveedor cuando es mayor que la espera', async function () {
      const { avisoId } = await vinculoAvisado();
      const envio = jest
        .spyOn(buzon, 'enviar')
        .mockRejectedValue(new ErrorCorreoTransaccional('ocupado', 7200));
      try {
        await avisos.procesar();
      } finally {
        envio.mockRestore();
      }
      const { rows } = await poolPropietario().query<{ segundos: number }>(
        `SELECT extract(epoch FROM proximo_intento_en - now())::float8 AS segundos
         FROM avisos_correccion_vinculo WHERE id = $1`,
        [avisoId],
      );
      expect(rows[0].segundos).toBeGreaterThan(7190);
      expect(rows[0].segundos).toBeLessThanOrEqual(7200);
    });

    it('los fallos de verificación de D80 y los reintentos del correo no se cuentan juntos (D186)', async function () {
      const { caso, cuenta, avisoId } = await vinculoAvisado();
      const limites = app.get(LimitesCuentasService);
      const intento = intentoMfa('reautenticacion', '', 1, cuenta.id);
      await agotar(avisoId);
      await expect(limites.exigir(intento)).resolves.toBeUndefined();

      for (let fallo = 0; fallo < 5; fallo += 1) {
        await limites.registrarFallo(intento);
      }
      await expect(limites.exigir(intento)).rejects.toMatchObject({ status: 429 });
      expect(await filaAviso(caso)).toMatchObject({ intentos: MAXIMO_INTENTOS_AVISO });
      await reenviar(avisoId, 1);
      await avisos.procesar();
      expect(await filaAviso(caso)).toMatchObject({ estado: 'enviado', intentos: 1 });
      await expect(limites.exigir(intento)).rejects.toMatchObject({ status: 429 });
      await limites.registrarExito(intento);
    });

    it('sin calendario o sin canal los avisos siguen pendientes, y el panel muestra el bloqueo del canal', async function () {
      const { caso, avisoId } = await vinculoAvisado();
      const envioCuentas = app.get(EnvioEnlacesService);
      const sinCalendario = new AvisosVinculoService(
        app.get(AvisosVinculoRepository),
        envioCuentas,
        {
          get: function () {
            return undefined;
          },
        } as unknown as ConfigService,
      );
      await sinCalendario.procesar();
      expect((await detalle(caso)).bloqueoAvisos).toBeNull();
      const canal = jest.spyOn(EnvioEnlacesService.prototype, 'disponible').mockReturnValue(false);
      try {
        await avisos.procesar();
        const visto = await detalle(caso);
        expect(visto.bloqueoAvisos).toBe('sin_canal');
        expect(visto.avisos).toEqual([
          { ...AVISO_PENDIENTE, id: avisoId, tipo: 'perfil_recibido' },
        ]);
      } finally {
        canal.mockRestore();
      }
    });

    it('la base solo reabre un aviso con su reenvío, que es inmutable y no es visible para la api', async function () {
      const { avisoId } = await vinculoAvisado();
      await agotar(avisoId);
      const reabrir = `UPDATE avisos_correccion_vinculo SET estado = 'pendiente', intentos = 0,
        ultimo_fallo = NULL, resuelto_en = NULL, generacion = generacion + 1 WHERE id = $1`;
      const rechazada = { code: CHECK_INCUMPLIDO };
      await expect(poolPropietario().query(reabrir, [avisoId])).rejects.toMatchObject(rechazada);
      await reenviar(avisoId, 1);
      for (const sentencia of [
        'UPDATE avisos_correccion_vinculo SET generacion = 3 WHERE id = $1',
        "UPDATE reenvios_aviso_vinculo SET motivo = 'Otro motivo cualquiera' WHERE aviso_id = $1",
        'DELETE FROM reenvios_aviso_vinculo WHERE aviso_id = $1',
      ]) {
        await expect(poolPropietario().query(sentencia, [avisoId])).rejects.toMatchObject(
          rechazada,
        );
      }
      const cliente = new pg.Client({ connectionString: process.env.DATABASE_URL });
      await cliente.connect();
      try {
        await expect(cliente.query('SELECT 1 FROM reenvios_aviso_vinculo')).rejects.toMatchObject({
          code: PRIVILEGIO_INSUFICIENTE,
        });
      } finally {
        await cliente.end();
      }
    });

    describe('plazo del proveedor y rechazos auditados (D197, D198)', function () {
      const DIA_S = 86_400;

      async function fallarCon(valor: string | undefined, servicio = avisos): Promise<number> {
        const envio = jest
          .spyOn(buzon, 'enviar')
          .mockRejectedValue(new ErrorCorreoTransaccional('ocupado', segundosDeRetryAfter(valor)));
        try {
          await servicio.procesar();
          return envio.mock.calls.length;
        } finally {
          envio.mockRestore();
        }
      }

      async function agotarCon(avisoId: number, valor: string): Promise<void> {
        for (let intento = 1; intento < MAXIMO_INTENTOS_AVISO; intento += 1) {
          await vencer(avisoId);
          expect(await fallarCon(undefined)).toBe(1);
        }
        await vencer(avisoId);
        expect(await fallarCon(valor)).toBe(1);
      }

      async function tiempos(avisoId: number) {
        const { rows } = await poolPropietario().query<{
          plazo: number | null;
          proximo: number;
          revision: boolean;
          estado: string;
          generacion: number;
          intentos: number;
        }>(
          `SELECT extract(epoch FROM no_reintentar_antes_de - now())::float8 AS plazo,
             extract(epoch FROM proximo_intento_en - now())::float8 AS proximo,
             revision_desde IS NOT NULL AS revision, estado::text, generacion, intentos
           FROM avisos_correccion_vinculo WHERE id = $1`,
          [avisoId],
        );
        return rows[0];
      }

      function cerca(valor: number | null, segundos: number): void {
        expect(valor).toBeGreaterThan(segundos - 30);
        expect(valor).toBeLessThanOrEqual(segundos + 1);
      }

      async function pasarPlazo(avisoId: number): Promise<void> {
        const cliente = await poolPropietario().connect();
        try {
          await cliente.query('BEGIN');
          await cliente.query('ALTER TABLE avisos_correccion_vinculo DISABLE TRIGGER USER');
          await cliente.query(
            `UPDATE avisos_correccion_vinculo
             SET no_reintentar_antes_de = now() - interval '1 second' WHERE id = $1`,
            [avisoId],
          );
          await cliente.query('ALTER TABLE avisos_correccion_vinculo ENABLE TRIGGER USER');
          await cliente.query(SIN_TRIGGER_PLAZOS);
          await cliente.query(VENCER_PLAZOS);
          await cliente.query(CON_TRIGGER_PLAZOS);
          await cliente.query('COMMIT');
        } catch (error) {
          await cliente.query('ROLLBACK');
          throw error;
        } finally {
          cliente.release();
        }
      }

      async function rechazosDe(persona: Operador) {
        const { rows } = await poolPropietario().query<Record<string, unknown>>(
          'SELECT * FROM rechazos_reenvio_aviso WHERE operador_id = $1 ORDER BY id',
          [persona.id],
        );
        return rows;
      }

      async function suprimidos() {
        const { rows } = await poolPropietario().query(
          `SELECT motivo::text, tope::text, total::int FROM rechazos_reenvio_suprimidos
           ORDER BY motivo::text, tope::text`,
        );
        return rows as unknown[];
      }

      async function motivosDe(persona: Operador) {
        return (await rechazosDe(persona)).map(function (fila) {
          return [fila.aviso_id, fila.motivo];
        });
      }

      function fechaHttp(segundos: number): string {
        return new Date(Date.now() + segundos * 1000).toUTCString();
      }

      it.each([
        ['segundos', String],
        ['fecha HTTP', fechaHttp],
      ])('guarda el plazo en %s y no reintenta antes', async function (_formato, escribir) {
        const { caso, avisoId } = await vinculoAvisado();
        expect(await fallarCon(escribir(7200))).toBe(1);
        const guardado = await tiempos(avisoId);
        expect(guardado).toMatchObject({ estado: 'pendiente', revision: false, intentos: 1 });
        cerca(guardado.plazo, 7200);
        expect(guardado.proximo).toBe(guardado.plazo);
        await vencer(avisoId);
        expect(await fallarCon(undefined)).toBe(0);
        expect(await tiempos(avisoId)).toMatchObject({ intentos: 1 });
        await expect(
          poolPropietario().query(
            'UPDATE avisos_correccion_vinculo SET intentos = intentos + 1 WHERE id = $1',
            [avisoId],
          ),
        ).rejects.toMatchObject({ code: CHECK_INCUMPLIDO });
        await pasarPlazo(avisoId);
        await avisos.procesar();
        expect(await filaAviso(caso)).toMatchObject({ estado: 'enviado', intentos: 2 });
      });

      it.each(['pronto', '-5', '1.5', 'Tue, 31 Feb 2099 12:00:00 GMT', fechaHttp(-3600), '0'])(
        'un Retry-After sin espera válida (%s) deja el calendario local',
        async function (valor) {
          const { avisoId } = await vinculoAvisado();
          expect(await fallarCon(valor)).toBe(1);
          const guardado = await tiempos(avisoId);
          expect(guardado).toMatchObject({ plazo: null, revision: false });
          expect(guardado.proximo).toBeGreaterThan(50);
          expect(guardado.proximo).toBeLessThanOrEqual(72);
        },
      );

      it('24 horas exactas se programan; un segundo más pasa a revisión', async function () {
        const exacto = await vinculoAvisado();
        expect(await fallarCon(String(DIA_S))).toBe(1);
        const programado = await tiempos(exacto.avisoId);
        expect(programado).toMatchObject({ estado: 'pendiente', revision: false });
        cerca(programado.proximo, DIA_S);
        await vaciarPlazosYContador();

        const largo = await vinculoAvisado();
        expect(await fallarCon(String(DIA_S + 1))).toBe(1);
        const revisado = await tiempos(largo.avisoId);
        expect(revisado).toMatchObject({ estado: 'pendiente', revision: true, intentos: 1 });
        cerca(revisado.plazo, DIA_S + 1);
      });

      it.each([
        ['más de un año', '31536001', 31_536_001],
        ['un valor extremo', '9'.repeat(400), RETRY_AFTER_REPRESENTABLE_S],
      ])(
        'con %s guarda el plazo sin desbordarse y lo deja en revisión',
        async function (_caso, valor, segundos) {
          const { caso, avisoId } = await vinculoAvisado();
          expect(await fallarCon(valor)).toBe(1);
          const guardado = await tiempos(avisoId);
          expect(guardado).toMatchObject({ estado: 'pendiente', revision: true });
          cerca(guardado.plazo, segundos);
          const [aviso] = (await detalle(caso)).avisos;
          expect(aviso).toMatchObject({
            motivoRevision: 'plazo_proveedor',
            proximoIntentoEn: null,
          });
          expect(new Date(aviso.plazoProveedorEn as string).getTime()).toBeGreaterThan(
            Date.now() + (segundos - 60) * 1000,
          );
          const respuesta = await reenviar(avisoId, 1);
          expect(respuesta.status).toBe(409);
          expect(respuesta.body).toMatchObject({ impedimento: 'plazo_proveedor' });
        },
      );

      it('en revisión no se envía solo ni al pasar el plazo: lo decide un reenvío, que no toca el negocio', async function () {
        const { caso, cuenta, perfilId, avisoId } = await vinculoAvisado();
        const antes = await fotoDelNegocio(caso, perfilId, cuenta.id);
        expect(await fallarCon(fechaHttp(2 * DIA_S))).toBe(1);
        expect((await reenviar(avisoId, 1)).status).toBe(409);
        expect(await prisma.reenvioAvisoVinculo.count({ where: { avisoId } })).toBe(0);

        await pasarPlazo(avisoId);
        await vencer(avisoId);
        expect(await fallarCon(undefined)).toBe(0);
        expect((await detalle(caso)).avisos[0]).toMatchObject({
          motivoRevision: 'plazo_proveedor',
          plazoProveedorEn: null,
          reenvioDisponibleEn: null,
        });

        await reautenticar(reenviadora);
        const otra = await operador([VER, REENVIAR]);
        await reautenticar(otra);
        const respuestas = await Promise.all([
          pedirReenvio(avisoId, 1),
          pedirReenvio(avisoId, 1, otra),
        ]);
        expect(
          respuestas
            .map(function (respuesta) {
              return respuesta.status;
            })
            .sort(),
        ).toEqual([200, 409]);
        expect(await tiempos(avisoId)).toMatchObject({
          estado: 'pendiente',
          revision: false,
          generacion: 2,
          intentos: 0,
        });
        expect((await detalle(caso)).avisos[0].reenvios).toMatchObject([
          { generacion: 2, anterior: { intentos: 1, fallo: 'envio_fallido' } },
        ]);
        await avisos.procesar();
        expect(await filaAviso(caso)).toMatchObject({ estado: 'enviado', generacion: 2 });
        expect(await fotoDelNegocio(caso, perfilId, cuenta.id)).toEqual(antes);
      });

      it('el plazo del último intento sobrevive a un reinicio y bloquea el reenvío hasta vencer', async function () {
        const { caso, avisoId } = await vinculoAvisado();
        await agotarCon(avisoId, '7200');
        const guardado = await tiempos(avisoId);
        expect(guardado).toMatchObject({ estado: 'no_entregado', revision: false });
        cerca(guardado.plazo, 7200);

        const reiniciado = new AvisosVinculoService(
          app.get(AvisosVinculoRepository),
          app.get(EnvioEnlacesService),
          app.get(ConfigService),
        );
        expect(await fallarCon(undefined, reiniciado)).toBe(0);
        expect((await detalle(caso)).avisos[0]).toMatchObject({
          motivoRevision: null,
          plazoProveedorEn: expect.any(String) as string,
        });
        const temprano = await reenviar(avisoId, 1);
        expect(temprano.status).toBe(409);
        expect(temprano.body).toMatchObject({ impedimento: 'plazo_proveedor' });

        await pasarPlazo(avisoId);
        expect((await reenviar(avisoId, 1)).body).toEqual({ id: avisoId, generacion: 2 });
      });

      it('más de 24 horas en el último intento también pasa a revisión', async function () {
        const { avisoId } = await vinculoAvisado();
        await agotarCon(avisoId, String(3 * DIA_S));
        expect(await tiempos(avisoId)).toMatchObject({
          estado: 'pendiente',
          revision: true,
          intentos: MAXIMO_INTENTOS_AVISO,
        });
        await pasarPlazo(avisoId);
        await vencer(avisoId);
        await avisos.procesar();
        expect(await tiempos(avisoId)).toMatchObject({ estado: 'pendiente', revision: true });
      });

      it('un reinicio en revisión conserva la espera, y el plazo no se acorta', async function () {
        const { avisoId } = await vinculoAvisado();
        const repositorio = app.get(AvisosVinculoRepository);
        const tomado = await repositorio.tomar(1, [60_000], AMBITO, 1000);
        if (tomado?.id !== avisoId) {
          throw new Error('No se tomó el aviso');
        }
        await repositorio.rechazado(tomado, 60_000, 7_200_000, AMBITO);
        await repositorio.rechazado(tomado, 60_000, 600_000, AMBITO);
        cerca((await tiempos(avisoId)).plazo, 7200);
        await repositorio.rechazado(tomado, 60_000, 10_800_000, AMBITO);
        const ampliado = await tiempos(avisoId);
        cerca(ampliado.plazo, 10_800);
        expect(ampliado.proximo).toBe(ampliado.plazo);
        await repositorio.rechazado(tomado, 60_000, 2 * DIA_S * 1000, AMBITO);
        expect(await tiempos(avisoId)).toMatchObject({ revision: true, intentos: 1 });
        await expect(
          poolPropietario().query(
            'UPDATE avisos_correccion_vinculo SET no_reintentar_antes_de = now() WHERE id = $1',
            [avisoId],
          ),
        ).rejects.toMatchObject({ code: CHECK_INCUMPLIDO });
        await repositorio.enviado(tomado);
        expect(await tiempos(avisoId)).toMatchObject({ estado: 'enviado' });
      });

      it('una respuesta tardía de otra generación también frena la nueva', async function () {
        const { avisoId } = await vinculoAvisado();
        const repositorio = app.get(AvisosVinculoRepository);
        const tardio = await tomarYPerder(avisoId);
        expect((await reenviar(avisoId, 1, reenviadora, ACEPTA_DUPLICADO)).status).toBe(200);
        await repositorio.rechazado(tardio, 60_000, 2 * DIA_S * 1000, AMBITO);
        expect(await tiempos(avisoId)).toMatchObject({
          estado: 'pendiente',
          revision: true,
          generacion: 2,
          intentos: 0,
        });
        await pasarPlazo(avisoId);
        await envejecer(avisoId, '16 minutes');
        expect((await reenviar(avisoId, 2)).body).toEqual({ id: avisoId, generacion: 3 });
      });

      it('cada rechazo queda con su código, solo con operador, aviso y fecha, y sin gastar reenvíos', async function () {
        const { cuenta, avisoId } = await vinculoAvisado();
        const persona = await operador([VER, REENVIAR]);
        const sinPermiso = await operador([VER]);
        expect((await pedirReenvio(avisoId, 1, sinPermiso)).status).toBe(403);
        expect((await pedirReenvio(avisoId, 1, persona)).status).toBe(403);
        expect((await reenviar(avisoId, 1, persona)).status).toBe(409);
        expect((await reenviar(2_000_000_001, 1, persona)).status).toBe(404);
        await enviar(`/api/plataforma/avisos-vinculo/${avisoId}/reenvio`, persona.sesion, {
          generacion: 1,
          motivo: 'corto',
        }).expect(400);
        await agotarCon(avisoId, '7200');
        await verificarCorreo(cuenta, false);
        expect((await reenviar(avisoId, 1, persona)).status).toBe(409);
        await verificarCorreo(cuenta, true);
        expect((await reenviar(avisoId, 1, persona)).status).toBe(409);
        await pasarPlazo(avisoId);
        expect(await prisma.reenvioAvisoVinculo.count({ where: { avisoId } })).toBe(0);
        expect((await reenviar(avisoId, 1, persona)).status).toBe(200);
        await agotar(avisoId);
        expect((await reenviar(avisoId, 2, persona)).status).toBe(429);

        expect(await motivosDe(sinPermiso)).toEqual([[avisoId, 'sin_permiso']]);
        expect(await motivosDe(persona)).toEqual([
          [avisoId, 'sin_reautenticacion'],
          [avisoId, 'estado_no_admitido'],
          [2_000_000_001, 'aviso_inexistente'],
          [avisoId, 'sin_correo_verificado'],
          [avisoId, 'plazo_proveedor'],
          [avisoId, 'limite_reenvios'],
        ]);
        const filas = await rechazosDe(persona);
        for (const fila of filas) {
          expect(Object.keys(fila).sort()).toEqual([
            'aviso_id',
            'id',
            'motivo',
            'operador_id',
            'rechazado_en',
          ]);
        }
        const guardado = JSON.stringify(filas);
        for (const reservado of [cuenta.correo, MOTIVO_REENVIO, persona.sesion, FRASE, '@']) {
          expect(guardado).not.toContain(reservado);
        }
        expect(await prisma.reenvioAvisoVinculo.count({ where: { avisoId } })).toBe(1);
      }, 30_000);

      it('los rechazos no gastan la cuota: siguen disponibles los tres reenvíos', async function () {
        const { avisoId } = await vinculoAvisado();
        for (const generacion of [1, 2, 3]) {
          expect((await reenviar(avisoId, generacion)).status).toBe(409);
          await agotar(avisoId);
          expect((await reenviar(avisoId, generacion + 5)).status).toBe(409);
          expect((await reenviar(avisoId, generacion)).status).toBe(200);
          await envejecer(avisoId, '20 minutes');
        }
        expect(await prisma.reenvioAvisoVinculo.count({ where: { avisoId } })).toBe(3);
      }, 30_000);

      it('los topes impiden saturar la auditoría, también a la vez, y un motivo no tapa a otro', async function () {
        const persona = await operador([VER, REENVIAR]);
        const repetidos = await Promise.all(
          Array.from({ length: 5 }, function () {
            return pedirReenvio(1_900_000_000, 1, persona);
          }),
        );
        for (const respuesta of repetidos) {
          expect(respuesta.status).toBe(403);
        }
        expect(await rechazosDe(persona)).toHaveLength(1);

        const distintos = await Promise.all(
          Array.from({ length: 25 }, function (_vacio, indice) {
            return pedirReenvio(1_900_000_001 + indice, 1, persona);
          }),
        );
        for (const respuesta of distintos) {
          expect(respuesta.status).toBe(403);
        }
        expect(await rechazosDe(persona)).toHaveLength(20);
        expect(await suprimidos()).toEqual([
          { motivo: 'sin_reautenticacion', tope: 'maximo', total: 6 },
          { motivo: 'sin_reautenticacion', tope: 'repetido', total: 4 },
        ]);
        expect((await reenviar(1_900_000_000, 1, persona)).status).toBe(404);
        expect((await motivosDe(persona)).at(-1)).toEqual([1_900_000_000, 'aviso_inexistente']);

        const cliente = await poolPropietario().connect();
        try {
          await cliente.query('BEGIN');
          await cliente.query('ALTER TABLE rechazos_reenvio_aviso DISABLE TRIGGER USER');
          await cliente.query(
            `UPDATE rechazos_reenvio_aviso SET rechazado_en = rechazado_en - interval '24 hours'
             WHERE operador_id = $1 AND motivo = 'sin_reautenticacion'`,
            [persona.id],
          );
          await cliente.query('ALTER TABLE rechazos_reenvio_aviso ENABLE TRIGGER USER');
          await cliente.query('COMMIT');
        } finally {
          cliente.release();
        }
        await poolPropietario().query(
          'UPDATE sesiones_operador SET reautenticada_en = NULL WHERE operador_id = $1',
          [persona.id],
        );
        expect((await pedirReenvio(1_900_000_000, 1, persona)).status).toBe(403);
        expect(await rechazosDe(persona)).toHaveLength(22);
      }, 30_000);

      it('la auditoría de rechazos es inmutable y la api de las empresas no la ve', async function () {
        const persona = await operador([VER]);
        expect((await pedirReenvio(1_900_000_000, 1, persona)).status).toBe(403);
        for (const sentencia of [
          "UPDATE rechazos_reenvio_aviso SET motivo = 'limite_reenvios' WHERE operador_id = $1",
          'DELETE FROM rechazos_reenvio_aviso WHERE operador_id = $1',
        ]) {
          await expect(poolPropietario().query(sentencia, [persona.id])).rejects.toMatchObject({
            code: CHECK_INCUMPLIDO,
          });
        }
        for (const url of [process.env.DATABASE_URL, process.env.DATABASE_URL_PLATAFORMA]) {
          const cliente = new pg.Client({ connectionString: url });
          await cliente.connect();
          try {
            for (const tabla of [
              'rechazos_reenvio_aviso',
              'rechazos_reenvio_suprimidos',
              'plazos_proveedor_correo',
              'cierres_aviso_vinculo',
              'reanudaciones_cola_correo',
              'rechazos_accion_soporte',
              'rechazos_accion_suprimidos',
            ]) {
              await expect(cliente.query(`SELECT 1 FROM ${tabla}`)).rejects.toMatchObject({
                code: PRIVILEGIO_INSUFICIENTE,
              });
            }
          } finally {
            await cliente.end();
          }
        }
      });
    });

    describe('plazo compartido del proveedor (D200)', function () {
      async function plazoDelAmbito(): Promise<number | null> {
        const { rows } = await poolPropietario().query<{ segundos: number }>(
          `SELECT extract(epoch FROM no_enviar_antes_de - now())::float8 AS segundos
           FROM plazos_proveedor_correo WHERE ambito_hash = $1`,
          [AMBITO.huella],
        );
        return rows[0]?.segundos ?? null;
      }

      async function enviosDe(causa: Error | null, servicio = avisos): Promise<number> {
        const envio = jest.spyOn(buzon, 'enviar');
        if (causa) {
          envio.mockRejectedValue(causa);
        }
        try {
          await servicio.procesar();
          return envio.mock.calls.length;
        } finally {
          envio.mockRestore();
        }
      }

      it('el plazo de un aviso frena a los demás, también tras un reinicio y al reenviar a mano', async function () {
        const agotado = await vinculoAvisado();
        await agotar(agotado.avisoId);
        const primero = await vinculoAvisado();
        const segundo = await vinculoAvisado();
        expect(await enviosDe(new ErrorCorreoTransaccional('ocupado', 7200))).toBe(1);
        const plazo = await plazoDelAmbito();
        expect(plazo).toBeGreaterThan(7170);
        expect(plazo).toBeLessThanOrEqual(7201);

        const reiniciado = new AvisosVinculoService(
          app.get(AvisosVinculoRepository),
          app.get(EnvioEnlacesService),
          app.get(ConfigService),
        );
        await vencer(primero.avisoId);
        await vencer(segundo.avisoId);
        expect(await enviosDe(null, reiniciado)).toBe(0);
        expect(await filaAviso(segundo.caso)).toMatchObject({
          estado: 'pendiente',
          intentos: 0,
          revisionDesde: null,
        });
        expect((await detalle(segundo.caso)).avisos[0].plazoProveedorEn).toEqual(
          expect.any(String),
        );
        const manual = await reenviar(agotado.avisoId, 1);
        expect(manual.status).toBe(409);
        expect(manual.body).toMatchObject({ impedimento: 'plazo_proveedor' });

        await vencerPlazos();
        expect(await enviosDe(null)).toBe(1);
        expect(await filaAviso(segundo.caso)).toMatchObject({ estado: 'enviado', intentos: 1 });
        expect((await reenviar(agotado.avisoId, 1)).status).toBe(200);
      }, 30_000);

      it('un plazo compartido de más de 24 horas deja en revisión a los avisos que ya tocaba enviar', async function () {
        const primero = await vinculoAvisado();
        const segundo = await vinculoAvisado();
        expect(await enviosDe(new ErrorCorreoTransaccional('ocupado', 2 * 86_400))).toBe(1);
        await avisos.procesar();
        for (const [{ caso }, intentos, fallo] of [
          [primero, 1, 'envio_fallido'],
          [segundo, 0, 'plazo_proveedor'],
        ] as const) {
          expect((await detalle(caso)).avisos[0]).toMatchObject({
            estado: 'pendiente',
            intentos,
            fallo,
            motivoRevision: 'plazo_proveedor',
          });
        }
        await vencerPlazos();
        expect(await enviosDe(null)).toBe(0);
      });

      it('respuestas concurrentes conservan el plazo mayor, desde cualquier empresa', async function () {
        const repositorio = app.get(AvisosVinculoRepository);
        const minutos = Array.from({ length: 20 }, function (_vacio, indice) {
          return ((indice * 7) % 20) + 1;
        });
        await Promise.all(
          minutos.map(function (minuto, indice) {
            return repositorio.aplazarAmbito(
              indice % 2 === 0 ? 1 : semillaB.empresaId,
              AMBITO,
              minuto * 60_000,
            );
          }),
        );
        const plazo = await plazoDelAmbito();
        expect(plazo).toBeGreaterThan(1170);
        expect(plazo).toBeLessThanOrEqual(1201);
        const { rows } = await poolPropietario().query(
          'SELECT tipo::text, ambito_hash FROM plazos_proveedor_correo',
        );
        expect(rows).toEqual([{ tipo: 'instancia', ambito_hash: AMBITO.huella }]);
        for (const sentencia of [
          'UPDATE plazos_proveedor_correo SET no_enviar_antes_de = now()',
          'DELETE FROM plazos_proveedor_correo',
        ]) {
          await expect(poolPropietario().query(sentencia)).rejects.toMatchObject({
            code: CHECK_INCUMPLIDO,
          });
        }
      });

      it('mientras otra respuesta amplía el plazo, el envío espera y lo respeta', async function () {
        const { caso } = await vinculoAvisado();
        const repositorio = app.get(AvisosVinculoRepository);
        await repositorio.aplazarAmbito(1, AMBITO, 1);
        const cliente = await poolPropietario().connect();
        const envio = jest.spyOn(buzon, 'enviar');
        try {
          await cliente.query('BEGIN');
          await cliente.query(`SELECT registrar_plazo_correo('instancia', $1, 600000)`, [
            AMBITO.huella,
          ]);
          const enCurso = avisos.procesar();
          await new Promise(function (listo) {
            setTimeout(listo, 300);
          });
          expect(envio).not.toHaveBeenCalled();
          await cliente.query('COMMIT');
          await enCurso;
          expect(envio).not.toHaveBeenCalled();
        } finally {
          await cliente.query('ROLLBACK');
          cliente.release();
          envio.mockRestore();
        }
        expect(await filaAviso(caso)).toMatchObject({ estado: 'pendiente', intentos: 0 });
      });

      it('otro ámbito no hereda el plazo, y la base no deja empezar un intento dentro de él', async function () {
        const { avisoId } = await vinculoAvisado();
        const repositorio = app.get(AvisosVinculoRepository);
        await repositorio.aplazarAmbito(1, AMBITO, 600_000);
        expect(await repositorio.tomar(1, [60_000], AMBITO, 1000)).toBeNull();
        const otro = ambitoDePlazo({ tipo: 'cuenta', identificador: 'cuenta-ficticia' });
        expect(await repositorio.tomar(1, [60_000], otro, 1000)).toMatchObject({ id: avisoId });
        await expect(
          poolPropietario().query(
            `INSERT INTO intentos_aviso_vinculo (empresa_id, aviso_id, generacion, intento, ambito_hash)
             VALUES (1, $1, 1, 2, $2)`,
            [avisoId, AMBITO.huella],
          ),
        ).rejects.toMatchObject({ code: CHECK_INCUMPLIDO });
      });
    });

    describe('resultado incierto (D201)', function () {
      const doble = function () {
        return buzon as CorreoTransaccional & { consultar?: jest.Mock };
      };

      afterEach(function () {
        delete doble().consultar;
      });

      function avisosRecibidos(cuenta: Cuenta): number {
        return mensajesPara(buzon, cuenta.correo).filter(function (mensaje) {
          return mensaje.asunto.startsWith('Un perfil de cliente');
        }).length;
      }

      async function dejarIncierto() {
        const vinculo = await vinculoAvisado();
        const envio = jest
          .spyOn(buzon, 'enviar')
          .mockRejectedValue(new Error('conexión cortada después de enviar'));
        try {
          await avisos.procesar();
        } finally {
          envio.mockRestore();
        }
        return vinculo;
      }

      async function vencerConsulta(avisoId: number): Promise<void> {
        await poolPropietario().query(
          `UPDATE intentos_aviso_vinculo SET proxima_consulta_en = now() - interval '1 second'
           WHERE aviso_id = $1 AND proxima_consulta_en IS NOT NULL`,
          [avisoId],
        );
      }

      it('el intento queda confirmado en la base antes de llamar al proveedor', async function () {
        const { avisoId } = await vinculoAvisado();
        const vistos: unknown[] = [];
        const envio = jest.spyOn(buzon, 'enviar').mockImplementation(async function () {
          const { rows } = await poolPropietario().query(
            'SELECT generacion, intento, estado::text FROM intentos_aviso_vinculo WHERE aviso_id = $1',
            [avisoId],
          );
          vistos.push(...(rows as unknown[]));
        });
        try {
          await avisos.procesar();
        } finally {
          envio.mockRestore();
        }
        expect(vistos).toEqual([{ generacion: 1, intento: 1, estado: 'en_curso' }]);
      });

      it('sin respuesta del proveedor queda en revisión y no se reintenta; reenviar exige aceptar el duplicado', async function () {
        const { caso, cuenta, perfilId, avisoId } = await dejarIncierto();
        const antes = await fotoDelNegocio(caso, perfilId, cuenta.id);
        for (let vuelta = 0; vuelta < 3; vuelta += 1) {
          await vencer(avisoId);
          await avisos.procesar();
        }
        expect(avisosRecibidos(cuenta)).toBe(0);
        expect((await detalle(caso)).avisos[0]).toMatchObject({
          estado: 'pendiente',
          intentos: 1,
          motivoRevision: 'resultado_incierto',
          ultimoIntento: { estado: 'incierto' },
        });
        for (const sentencia of [
          'UPDATE avisos_correccion_vinculo SET intentos = intentos + 1 WHERE id = $1',
          `UPDATE avisos_correccion_vinculo SET resultado_incierto = false, revision_desde = NULL,
             ultimo_fallo = NULL WHERE id = $1`,
          'DELETE FROM intentos_aviso_vinculo WHERE aviso_id = $1',
        ]) {
          await expect(poolPropietario().query(sentencia, [avisoId])).rejects.toMatchObject({
            code: CHECK_INCUMPLIDO,
          });
        }

        const persona = await operador([VER, REENVIAR]);
        for (const adicional of [{}, { aceptaDuplicado: false }]) {
          const negado = await reenviar(avisoId, 1, persona, adicional);
          expect(negado.status).toBe(409);
          expect(negado.body).toMatchObject({ impedimento: 'resultado_incierto' });
        }
        const { rows } = await poolPropietario().query(
          'SELECT aviso_id, motivo::text FROM rechazos_reenvio_aviso WHERE operador_id = $1',
          [persona.id],
        );
        expect(rows).toEqual([{ aviso_id: avisoId, motivo: 'resultado_incierto' }]);
        expect(await prisma.reenvioAvisoVinculo.count({ where: { avisoId } })).toBe(0);

        expect((await reenviar(avisoId, 1, persona, ACEPTA_DUPLICADO)).body).toEqual({
          id: avisoId,
          generacion: 2,
        });
        expect((await detalle(caso)).avisos[0].reenvios).toMatchObject([
          {
            generacion: 2,
            aceptoDuplicado: true,
            anterior: { intentos: 1, fallo: 'resultado_incierto' },
          },
        ]);
        await avisos.procesar();
        expect(avisosRecibidos(cuenta)).toBe(1);
        expect(await filaAviso(caso)).toMatchObject({ estado: 'enviado', generacion: 2 });
        expect(await fotoDelNegocio(caso, perfilId, cuenta.id)).toEqual(antes);
      });

      it('una respuesta tardía del mismo intento resuelve la incertidumbre', async function () {
        const aceptado = await vinculoAvisado();
        const repositorio = app.get(AvisosVinculoRepository);
        await repositorio.enviado(await tomarYPerder(aceptado.avisoId));
        expect((await detalle(aceptado.caso)).avisos[0]).toMatchObject({
          estado: 'enviado',
          motivoRevision: null,
          ultimoIntento: { estado: 'aceptado' },
        });

        const rechazado = await vinculoAvisado();
        const tardio = await tomarYPerder(rechazado.avisoId);
        await repositorio.rechazado(tardio, 60_000, null, AMBITO);
        expect((await detalle(rechazado.caso)).avisos[0]).toMatchObject({
          estado: 'pendiente',
          fallo: 'envio_fallido',
          motivoRevision: null,
          ultimoIntento: { estado: 'rechazado' },
        });
      });

      it('con un proveedor simulado que permite consultar, un envío aceptado se cierra sin otro correo', async function () {
        const consultar = jest.fn().mockResolvedValue('desconocido');
        doble().consultar = consultar;
        const { caso, cuenta, avisoId } = await dejarIncierto();
        const { identificador } = await filaAviso(caso);
        await avisos.procesar();
        expect(consultar).toHaveBeenCalledWith(`${identificador}:1`);
        expect((await detalle(caso)).avisos[0].motivoRevision).toBe('resultado_incierto');
        await avisos.procesar();
        expect(consultar).toHaveBeenCalledTimes(1);

        await vencerConsulta(avisoId);
        consultar.mockResolvedValue('aceptado');
        await avisos.procesar();
        expect(avisosRecibidos(cuenta)).toBe(0);
        expect((await detalle(caso)).avisos[0]).toMatchObject({
          estado: 'enviado',
          intentos: 1,
          motivoRevision: null,
        });
      });

      it('si la consulta confirma que no se envió, vuelve al calendario', async function () {
        doble().consultar = jest.fn().mockResolvedValue('no_enviado');
        const { caso, cuenta, avisoId } = await dejarIncierto();
        await avisos.procesar();
        expect((await detalle(caso)).avisos[0]).toMatchObject({
          estado: 'pendiente',
          fallo: 'envio_fallido',
          motivoRevision: null,
        });
        await vencer(avisoId);
        await avisos.procesar();
        expect(avisosRecibidos(cuenta)).toBe(1);
        expect(await filaAviso(caso)).toMatchObject({ estado: 'enviado', intentos: 2 });
      });

      it('las consultas se acaban, respetan el plazo compartido y nunca envían', async function () {
        const consultar = jest.fn().mockResolvedValue('desconocido');
        doble().consultar = consultar;
        const { caso, cuenta, avisoId } = await dejarIncierto();
        for (let vuelta = 0; vuelta < MAXIMO_INTENTOS_AVISO + 3; vuelta += 1) {
          await vencerConsulta(avisoId);
          await avisos.procesar();
        }
        expect(consultar).toHaveBeenCalledTimes(MAXIMO_INTENTOS_AVISO);

        const otro = await dejarIncierto();
        consultar.mockClear().mockRejectedValue(new ErrorCorreoTransaccional('ocupado', 900));
        await avisos.procesar();
        await vencerConsulta(otro.avisoId);
        await avisos.procesar();
        expect(consultar).toHaveBeenCalledTimes(1);
        for (const { id, persona } of [
          { id: caso, persona: cuenta },
          { id: otro.caso, persona: otro.cuenta },
        ]) {
          expect((await detalle(id)).avisos[0].motivoRevision).toBe('resultado_incierto');
          expect(avisosRecibidos(persona)).toBe(0);
        }
      });
    });

    describe('vista general de los avisos en revisión (D202)', function () {
      const RUTA = '/api/plataforma/avisos-vinculo/en-revision';

      async function listar(motivo?: string): Promise<PaginaAvisosEnRevision['avisos']> {
        const filtro = motivo ? `&motivo=${motivo}` : '';
        const encontrados: PaginaAvisosEnRevision['avisos'] = [];
        for (let pagina = 1; ; pagina += 1) {
          const respuesta = await consultar(
            `${RUTA}?pagina=${pagina}${filtro}`,
            revisora.sesion,
          ).expect(200);
          const cuerpo = respuesta.body as PaginaAvisosEnRevision;
          expect(cuerpo).toMatchObject({ pagina, porPagina: 20 });
          encontrados.push(...cuerpo.avisos);
          if (cuerpo.avisos.length === 0 || encontrados.length >= cuerpo.total) {
            return encontrados;
          }
        }
      }

      function ids(filas: PaginaAvisosEnRevision['avisos']): number[] {
        return filas.map(function (fila) {
          return fila.id;
        });
      }

      it('reúne los avisos por motivo, sin datos de contacto, y salen al reenviarlos', async function () {
        const incierto = await vinculoAvisado();
        await tomarYPerder(incierto.avisoId);
        const conPlazo = await vinculoAvisado();
        const envio = jest
          .spyOn(buzon, 'enviar')
          .mockRejectedValue(new ErrorCorreoTransaccional('ocupado', 2 * 86_400));
        try {
          await avisos.procesar();
        } finally {
          envio.mockRestore();
        }
        await vencerPlazos();
        const normal = await vinculoAvisado();
        await app.get(AvisosVinculoRepository).aplazarAmbito(1, AMBITO, 86_400_000);

        const todos = await listar();
        expect(ids(todos)).toEqual(expect.arrayContaining([incierto.avisoId, conPlazo.avisoId]));
        expect(ids(todos)).not.toContain(normal.avisoId);
        expect(new Set(ids(todos)).size).toBe(todos.length);
        const inciertos = await listar('resultado_incierto');
        const aplazados = await listar('plazo_proveedor');
        expect(ids(inciertos)).not.toContain(conPlazo.avisoId);
        expect(ids(aplazados)).not.toContain(incierto.avisoId);
        expect(inciertos.length + aplazados.length).toBe(todos.length);

        const { nombre } = await prisma.empresa.findUniqueOrThrow({ where: { id: 1 } });
        const fila = {
          empresa: nombre,
          tipo: 'perfil_recibido',
          correccionId: null,
          generacion: 1,
          intentos: 1,
          revisionDesde: expect.any(String) as string,
          plazoProveedorEn: expect.any(String) as string,
          destinatarioVerificado: true,
          reenvioDisponibleEn: null,
        };
        expect(
          inciertos.find(function (aviso) {
            return aviso.id === incierto.avisoId;
          }),
        ).toEqual({
          ...fila,
          id: incierto.avisoId,
          reclamoId: incierto.caso,
          motivoRevision: 'resultado_incierto',
          ultimoIntento: intentoDe('incierto'),
        });
        expect(
          aplazados.find(function (aviso) {
            return aviso.id === conPlazo.avisoId;
          }),
        ).toEqual({
          ...fila,
          id: conPlazo.avisoId,
          reclamoId: conPlazo.caso,
          motivoRevision: 'plazo_proveedor',
          ultimoIntento: intentoDe('rechazado'),
        });
        const texto = JSON.stringify(todos);
        const { identificador } = await filaAviso(incierto.caso);
        for (const reservado of [
          '@',
          incierto.cuenta.correo,
          NOMBRE_PERFIL,
          identificador,
          AMBITO.huella,
        ]) {
          expect(texto).not.toContain(reservado);
        }

        await vaciarPlazosYContador();
        await reenviar(incierto.avisoId, 1, reenviadora, ACEPTA_DUPLICADO);
        expect(ids(await listar())).not.toContain(incierto.avisoId);
      });

      it('exige el permiso de ver reclamos, MFA y el origen reservado', async function () {
        for (const permisos of [[REENVIAR], [RECHAZOS], ['plataforma.empresas.ver']]) {
          await consultar(RUTA, (await operador(permisos)).sesion).expect(403);
        }
        const sinMfa = await crearOperador([VER]);
        await consultar(RUTA, await entrar(sinMfa.correo)).expect(403);
        await request(app.getHttpServer()).get(RUTA).set('Host', HOST_PLATAFORMA_E2E).expect(401);
        const cuenta = await cuentaNueva();
        const ajena = await request(app.getHttpServer())
          .get(RUTA)
          .set('Host', hostDeEmpresa('principal'))
          .set('Cookie', cuenta.sesion.cookie)
          .set('X-Almacenity-Empresa', codigoA);
        expect([401, 403, 404]).toContain(ajena.status);
        for (const consulta of ['motivo=otro', 'pagina=0', 'pagina=x', 'correo=1']) {
          await consultar(`${RUTA}?${consulta}`, revisora.sesion).expect(400);
        }
        const directa = conPlataforma(function (cliente) {
          return cliente.query(
            'SELECT * FROM public.avisos_en_revision_operador($1, NULL, NULL, 0, 20)',
            [hashDeIdentificadorSesion('inventada')],
          );
        });
        await expect(directa).rejects.toMatchObject({ code: PRIVILEGIO_INSUFICIENTE });
      });
    });

    function exigirCerrado(avisoId: number, persona: Operador, cuerpo: object = {}) {
      return enviar(`/api/plataforma/avisos-vinculo/${avisoId}/cierre`, persona.sesion, {
        generacion: 1,
        resultado: 'entrega_no_confirmada',
        motivo: MOTIVO_CIERRE,
        ...cuerpo,
      });
    }

    const MOTIVO_CIERRE = 'El proveedor no puede decir si lo entregó';

    async function pausar(segundos: number): Promise<void> {
      const envio = jest
        .spyOn(buzon, 'enviar')
        .mockRejectedValue(new ErrorCorreoTransaccional('ocupado', segundos));
      try {
        await avisos.procesar();
      } finally {
        envio.mockRestore();
      }
    }

    async function sinPlazoPropio(ids: number[]): Promise<void> {
      const cliente = await poolPropietario().connect();
      try {
        await cliente.query('BEGIN');
        await cliente.query('ALTER TABLE avisos_correccion_vinculo DISABLE TRIGGER USER');
        await cliente.query(
          `UPDATE avisos_correccion_vinculo SET no_reintentar_antes_de = now() - interval '1 second'
           WHERE id = ANY ($1)`,
          [ids],
        );
        await cliente.query('ALTER TABLE avisos_correccion_vinculo ENABLE TRIGGER USER');
        await cliente.query('COMMIT');
      } catch (error) {
        await cliente.query('ROLLBACK');
        throw error;
      } finally {
        cliente.release();
      }
    }

    describe('cierre sin reenvío de un resultado incierto (D203)', function () {
      afterEach(function () {
        delete (buzon as CorreoTransaccional).consultar;
      });

      async function cerrar(avisoId: number, persona = cerradora, cuerpo: object = {}) {
        await reautenticar(persona);
        return exigirCerrado(avisoId, persona, cuerpo);
      }

      async function cierreGuardado(avisoId: number) {
        const { rows } = await poolPropietario().query<Record<string, unknown>>(
          'SELECT * FROM cierres_aviso_vinculo WHERE aviso_id = $1',
          [avisoId],
        );
        return rows;
      }

      it('sin evidencia queda cerrado con la entrega sin confirmar, sin enviar ni tocar el negocio', async function () {
        const { caso, cuenta, perfilId, avisoId } = await vinculoAvisado();
        const tomado = await tomarYPerder(avisoId);
        const antes = await fotoDelNegocio(caso, perfilId, cuenta.id);
        const envio = jest.spyOn(buzon, 'enviar');
        try {
          expect((await cerrar(avisoId)).body).toEqual({
            id: avisoId,
            resultado: 'entrega_no_confirmada',
          });
          await vencer(avisoId);
          await avisos.procesar();
          expect(envio).not.toHaveBeenCalled();
        } finally {
          envio.mockRestore();
        }
        const [aviso] = (await detalle(caso)).avisos;
        expect(aviso).toMatchObject({
          estado: 'cerrado',
          motivoRevision: null,
          proximoIntentoEn: null,
          plazoProveedorEn: null,
          ultimoIntento: { estado: 'incierto' },
          cierre: {
            resultado: 'entrega_no_confirmada',
            motivo: MOTIVO_CIERRE,
            cerradoPor: 'Operador de soporte',
            cerradoEn: expect.any(String) as string,
            evidencia: null,
            evidenciaEn: null,
          },
        });
        const [guardado, ...otros] = await cierreGuardado(avisoId);
        expect(otros).toEqual([]);
        expect(guardado).toMatchObject({ cerrado_por: cerradora.id, generacion: 1, intento: 1 });
        for (const reservado of ['@', cuenta.correo, NOMBRE_PERFIL, tomado.identificador]) {
          expect(JSON.stringify(guardado)).not.toContain(reservado);
        }
        expect(await fotoDelNegocio(caso, perfilId, cuenta.id)).toEqual(antes);

        await app.get(AvisosVinculoRepository).rechazado(tomado, 60_000, null, AMBITO);
        await app.get(AvisosVinculoRepository).enviado(tomado);
        expect(await filaAviso(caso)).toMatchObject({ estado: 'cerrado', generacion: 1 });
        expect((await cerrar(avisoId)).status).toBe(409);
        expect((await reenviar(avisoId, 1, reenviadora, ACEPTA_DUPLICADO)).status).toBe(409);
      });

      it('la entrega solo se confirma si el proveedor simulado responde que la entregó', async function () {
        const { caso, avisoId } = await vinculoAvisado();
        await tomarYPerder(avisoId);
        const { identificador } = await filaAviso(caso);
        const confirmar = { resultado: 'entrega_confirmada' };
        expect((await detalle(caso)).avisos[0].entregaConsultable).toBe(false);
        expect((await cerrar(avisoId, cerradora, confirmar)).body).toMatchObject({
          statusCode: 409,
          impedimento: 'sin_evidencia',
        });

        const consultar = jest.fn().mockResolvedValue('aceptado');
        (buzon as CorreoTransaccional).consultar = consultar;
        expect((await detalle(caso)).avisos[0].entregaConsultable).toBe(true);
        expect((await cerrar(avisoId, cerradora, confirmar)).status).toBe(409);
        expect(await cierreGuardado(avisoId)).toEqual([]);
        expect(await filaAviso(caso)).toMatchObject({ resultadoIncierto: true });

        consultar.mockResolvedValue('entregado');
        expect((await cerrar(avisoId, cerradora, confirmar)).status).toBe(200);
        expect(consultar).toHaveBeenLastCalledWith(`${identificador}:1`);
        expect((await detalle(caso)).avisos[0]).toMatchObject({
          estado: 'cerrado',
          ultimoIntento: { estado: 'aceptado' },
          cierre: {
            resultado: 'entrega_confirmada',
            evidencia: 'estado_proveedor',
            evidenciaEn: expect.any(String) as string,
          },
        });
      });

      it('exige permiso, segundo factor reciente y la generación vigente de un aviso incierto', async function () {
        const { caso, avisoId } = await vinculoAvisado();
        expect((await cerrar(avisoId)).status).toBe(409);
        await tomarYPerder(avisoId);
        for (const persona of [
          aprobadora,
          revisora,
          reenviadora,
          await operador([VER, REANUDAR]),
        ]) {
          expect((await cerrar(avisoId, persona)).status).toBe(403);
        }
        const { correo } = await crearOperador([VER, CERRAR]);
        const sinMfa = { ...cerradora, sesion: await entrar(correo) };
        expect((await exigirCerrado(avisoId, sinMfa)).body).toMatchObject({
          codigo: 'MFA_PENDIENTE',
        });
        const persona = await operador([VER, CERRAR]);
        expect((await exigirCerrado(avisoId, persona)).body).toMatchObject({
          codigo: CODIGO_REAUTENTICACION_PENDIENTE,
        });
        expect((await cerrar(avisoId, persona, { generacion: 2 })).status).toBe(409);
        expect((await cerrar(2_000_000_002, persona)).status).toBe(404);
        expect((await reenviar(avisoId, 1, persona, ACEPTA_DUPLICADO)).status).toBe(403);
        await expect(crearOperador([CERRAR, 'plataforma.empresas.ver'])).rejects.toMatchObject({
          code: CHECK_INCUMPLIDO,
          constraint: 'operadores_plataforma_cierre_separado_check',
        });
        expect(await cierreGuardado(avisoId)).toEqual([]);
        expect(await filaAviso(caso)).toMatchObject({ estado: 'pendiente' });
      });

      it('rechaza motivos cortos o con datos sensibles, y campos que no pide', async function () {
        const { avisoId } = await vinculoAvisado();
        await tomarYPerder(avisoId);
        await reautenticar(cerradora);
        for (const cuerpo of [
          { motivo: 'corto' },
          { motivo: 'Lo confirmó ana@ejemplo.test por correo' },
          { motivo: 'Llamó desde el 300 123 4567 y dijo que sí' },
          { motivo: 'Llamó desde el +573001234567 y dijo que sí' },
          { motivo: 'El código que recibió fue 482913' },
          { motivo: 'Ver https://proveedor.test/mensaje' },
          { motivo: `Identificador ${'a1B2'.repeat(10)}` },
          { resultado: 'entregado' },
          { evidencia: 'me lo dijeron' },
        ]) {
          expect((await exigirCerrado(avisoId, cerradora, cuerpo)).status).toBe(400);
        }
        expect(await cierreGuardado(avisoId)).toEqual([]);
        expect(
          (
            await exigirCerrado(avisoId, cerradora, {
              motivo: 'Revisado el 2026-12-16 a las 10:30',
            })
          ).status,
        ).toBe(200);
      });

      it('dos cierres a la vez registran uno, que no se puede cambiar ni simular desde la base', async function () {
        const { avisoId } = await vinculoAvisado();
        await tomarYPerder(avisoId);
        await expect(
          poolPropietario().query(
            `UPDATE avisos_correccion_vinculo SET estado = 'cerrado', resultado_incierto = false,
               revision_desde = NULL, resuelto_en = now() WHERE id = $1`,
            [avisoId],
          ),
        ).rejects.toMatchObject({ code: CHECK_INCUMPLIDO });
        const otra = await operador([VER, CERRAR]);
        await reautenticar(cerradora);
        await reautenticar(otra);
        const respuestas = await Promise.all([
          exigirCerrado(avisoId, cerradora),
          exigirCerrado(avisoId, otra),
        ]);
        expect(
          respuestas
            .map(function (respuesta) {
              return respuesta.status;
            })
            .sort(),
        ).toEqual([200, 409]);
        for (const sentencia of [
          "UPDATE cierres_aviso_vinculo SET resultado = 'entrega_confirmada' WHERE aviso_id = $1",
          'DELETE FROM cierres_aviso_vinculo WHERE aviso_id = $1',
          "UPDATE avisos_correccion_vinculo SET estado = 'enviado', ultimo_fallo = NULL WHERE id = $1",
        ]) {
          await expect(poolPropietario().query(sentencia, [avisoId])).rejects.toMatchObject({
            code: CHECK_INCUMPLIDO,
          });
        }
      });
    });

    describe('reanudación conjunta de una cola (D204)', function () {
      const MOTIVO_REANUDAR = 'El proveedor confirmó que volvió a funcionar';
      let reanudadora: Operador;

      beforeAll(async function () {
        reanudadora = await operador([VER, REANUDAR]);
      });

      beforeEach(async function () {
        await poolPropietario().query(`
          DO $$ BEGIN
            ALTER TABLE avisos_correccion_vinculo DISABLE TRIGGER USER;
            UPDATE avisos_correccion_vinculo SET revision_ambito = NULL WHERE revision_ambito IS NOT NULL;
            ALTER TABLE avisos_correccion_vinculo ENABLE TRIGGER USER;
          END $$`);
      });

      async function cola() {
        const respuesta = await consultar('/api/plataforma/cola-correo', reanudadora.sesion).expect(
          200,
        );
        const encontrada = (respuesta.body as ColasCorreo).colas.find(function (una) {
          return una.actual;
        });
        if (!encontrada) {
          throw new Error('No hay una cola del ámbito actual');
        }
        return encontrada;
      }

      function pedir(id: string, persona = reanudadora, motivo = MOTIVO_REANUDAR) {
        return enviar(`/api/plataforma/cola-correo/${id}/reanudacion`, persona.sesion, { motivo });
      }

      async function reanudar(id: string, persona = reanudadora, motivo = MOTIVO_REANUDAR) {
        await reautenticar(persona);
        return pedir(id, persona, motivo);
      }

      async function colaDetenida(cantidad: number) {
        const vinculos = [];
        for (let indice = 0; indice < cantidad; indice += 1) {
          vinculos.push(await vinculoAvisado());
        }
        await pausar(2 * 86_400);
        await avisos.procesar();
        return vinculos;
      }

      function ids(vinculos: { avisoId: number }[]): number[] {
        return vinculos.map(function (vinculo) {
          return vinculo.avisoId;
        });
      }

      async function vencerTodo(vinculos: { avisoId: number }[]): Promise<void> {
        await vencerPlazos();
        await sinPlazoPropio(ids(vinculos));
      }

      function trabajador(porMinuto: string): AvisosVinculoService {
        const real = app.get(ConfigService);
        return new AvisosVinculoService(
          app.get(AvisosVinculoRepository),
          app.get(EnvioEnlacesService),
          {
            get: function (variable: string) {
              return variable === 'AVISOS_VINCULO_POR_MINUTO'
                ? porMinuto
                : real.get<string>(variable);
            },
          } as unknown as ConfigService,
        );
      }

      async function pasarUnMinuto(): Promise<void> {
        await poolPropietario().query(`
          DO $$ BEGIN
            ALTER TABLE intentos_aviso_vinculo DISABLE TRIGGER USER;
            UPDATE intentos_aviso_vinculo SET iniciado_en = iniciado_en - interval '61 seconds';
            ALTER TABLE intentos_aviso_vinculo ENABLE TRIGGER USER;
          END $$`);
      }

      it('antes del Retry-After no reanuda ni envía; después devuelve toda la cola con un solo registro', async function () {
        const vinculos = await colaDetenida(3);
        await vencerPlazos();
        const incierto = await vinculoAvisado();
        await tomarYPerder(incierto.avisoId);
        await app.get(AvisosVinculoRepository).aplazarAmbito(1, AMBITO, 600_000);
        const detenida = await cola();
        expect(detenida).toMatchObject({
          tipo: 'instancia',
          actual: true,
          avisos: 3,
          reanudables: 0,
          plazoEn: expect.any(String) as string,
        });
        expect(JSON.stringify(detenida)).not.toContain(AMBITO.huella);
        const temprana = await reanudar(detenida.id);
        expect(temprana.status).toBe(409);
        expect(temprana.body).toMatchObject({ impedimento: 'plazo_proveedor' });
        expect(await prisma.reanudacionColaCorreo.count()).toBe(0);

        await vencerTodo(vinculos);
        const [primero] = vinculos;
        const antes = await fotoDelNegocio(primero.caso, primero.perfilId, primero.cuenta.id);
        await avisos.procesar();
        expect(await filaAviso(primero.caso)).toMatchObject({ estado: 'pendiente' });
        expect((await cola()).reanudables).toBe(3);
        expect((await reanudar(detenida.id)).body).toEqual({
          id: detenida.id,
          avisosAfectados: 3,
        });
        const { rows } = await poolPropietario().query<Record<string, unknown>>(
          'SELECT * FROM reanudaciones_cola_correo WHERE reanudada_por = $1',
          [reanudadora.id],
        );
        expect(rows).toHaveLength(1);
        expect(rows[0]).toMatchObject({
          ambito_hash: AMBITO.huella,
          motivo: MOTIVO_REANUDAR,
          avisos_afectados: 3,
          reanudada_en: expect.any(Date) as Date,
        });
        expect(Object.keys(rows[0])).toHaveLength(6);

        const envio = jest.spyOn(buzon, 'enviar');
        try {
          await avisos.procesar();
          expect(envio).toHaveBeenCalledTimes(3);
        } finally {
          envio.mockRestore();
        }
        for (const { caso } of vinculos) {
          expect((await detalle(caso)).avisos[0]).toMatchObject({
            estado: 'enviado',
            intentos: 1,
            reenvios: [],
            reanudadoEn: expect.any(String) as string,
          });
        }
        expect((await filaAviso(primero.caso)).generacion).toBe(2);
        expect((await filaAviso(vinculos[1].caso)).generacion).toBe(1);
        expect((await detalle(incierto.caso)).avisos[0].motivoRevision).toBe('resultado_incierto');
        expect(await fotoDelNegocio(primero.caso, primero.perfilId, primero.cuenta.id)).toEqual(
          antes,
        );
        for (const sentencia of [
          "UPDATE reanudaciones_cola_correo SET motivo = 'Otro motivo cualquiera'",
          'DELETE FROM reanudaciones_cola_correo',
        ]) {
          await expect(poolPropietario().query(sentencia)).rejects.toMatchObject({
            code: CHECK_INCUMPLIDO,
          });
        }
      }, 30_000);

      it('la cola sale poco a poco: el cupo por minuto vale entre procesos y tras un reinicio', async function () {
        const vinculos = await colaDetenida(5);
        await vencerTodo(vinculos);
        await pasarUnMinuto();
        await reanudar((await cola()).id);
        const envio = jest.spyOn(buzon, 'enviar');
        try {
          await Promise.all([trabajador('2').procesar(), trabajador('2').procesar()]);
          expect(envio).toHaveBeenCalledTimes(2);
          await trabajador('2').procesar();
          expect(envio).toHaveBeenCalledTimes(2);
          await pasarUnMinuto();
          await trabajador('2').procesar();
          expect(envio).toHaveBeenCalledTimes(4);
          await pasarUnMinuto();
          await trabajador('2').procesar();
          expect(envio).toHaveBeenCalledTimes(5);
          const destinos = envio.mock.calls.map(function ([mensaje]) {
            return mensaje.destinatario;
          });
          expect(new Set(destinos).size).toBe(5);
        } finally {
          envio.mockRestore();
        }
      }, 30_000);

      it('otro plazo largo después de reanudar vuelve a detener la cola sin perder la fecha', async function () {
        const vinculos = await colaDetenida(2);
        await vencerTodo(vinculos);
        const { id } = await cola();
        expect((await reanudar(id)).status).toBe(200);
        await pausar(3 * 86_400);
        await avisos.procesar();
        const detenida = await cola();
        expect(detenida).toMatchObject({
          id,
          avisos: 2,
          reanudables: 0,
          ultimaReanudacion: { avisosAfectados: 2, reanudadaPor: 'Operador de soporte' },
        });
        expect(new Date(detenida.plazoEn as string).getTime()).toBeGreaterThan(
          Date.now() + 2.9 * 86_400_000,
        );
        expect((await reanudar(id)).status).toBe(409);
      }, 30_000);

      it('un aviso que agotó sus intentos también sale con la reanudación', async function () {
        const vinculo = await vinculoAvisado();
        for (let intento = 1; intento < MAXIMO_INTENTOS_AVISO; intento += 1) {
          await vencer(vinculo.avisoId);
          const envio = jest
            .spyOn(buzon, 'enviar')
            .mockRejectedValue(new ErrorCorreoTransaccional('sin canal'));
          await avisos.procesar();
          envio.mockRestore();
        }
        await vencer(vinculo.avisoId);
        await pausar(2 * 86_400);
        expect(await filaAviso(vinculo.caso)).toMatchObject({ intentos: MAXIMO_INTENTOS_AVISO });
        await vencerTodo([vinculo]);
        await reanudar((await cola()).id);
        await avisos.procesar();
        expect(await filaAviso(vinculo.caso)).toMatchObject({ estado: 'enviado', generacion: 2 });
      });

      it('dos reanudaciones a la vez registran una, y otro ámbito no se toca', async function () {
        const vinculos = await colaDetenida(2);
        await vencerTodo(vinculos);
        const ajeno = ambitoDePlazo({ tipo: 'credencial', identificador: 'credencial-ficticia' });
        await app.get(AvisosVinculoRepository).aplazarAmbito(1, ajeno, 1);
        await poolPropietario().query(
          'UPDATE avisos_correccion_vinculo SET revision_ambito = $2 WHERE id = $1',
          [vinculos[1].avisoId, ajeno.huella],
        );
        const { id } = await cola();
        const otra = await operador([VER, REANUDAR]);
        await reautenticar(reanudadora);
        await reautenticar(otra);
        const respuestas = await Promise.all([pedir(id), pedir(id, otra)]);
        expect(
          respuestas
            .map(function (respuesta) {
              return [respuesta.status, (respuesta.body as { impedimento?: string }).impedimento];
            })
            .sort(),
        ).toEqual([
          [200, undefined],
          [409, 'sin_avisos'],
        ]);
        expect(await filaAviso(vinculos[0].caso)).toMatchObject({ revisionDesde: null });
        expect((await filaAviso(vinculos[1].caso)).revisionDesde).not.toBeNull();
      }, 30_000);

      it('exige su propio permiso, MFA y segundo factor reciente, y un motivo sin datos sensibles', async function () {
        const vinculos = await colaDetenida(1);
        await vencerTodo(vinculos);
        const { id } = await cola();
        for (const persona of [revisora, reenviadora]) {
          expect((await reanudar(id, persona)).status).toBe(403);
        }
        const { correo } = await crearOperador([VER, REANUDAR]);
        expect(
          (await pedir(id, { ...reanudadora, sesion: await entrar(correo) })).body,
        ).toMatchObject({ codigo: 'MFA_PENDIENTE' });
        const persona = await operador([VER, REANUDAR]);
        expect((await pedir(id, persona)).body).toMatchObject({
          codigo: CODIGO_REAUTENTICACION_PENDIENTE,
        });
        for (const motivo of ['corto', 'Lo confirmó soporte@proveedor.test hoy']) {
          expect((await reanudar(id, persona, motivo)).status).toBe(400);
        }
        expect((await reanudar('no-es-una-cola', persona)).status).toBe(400);
        expect((await reanudar('00000000-0000-4000-8000-000000000000', persona)).status).toBe(404);
        await consultar('/api/plataforma/cola-correo', reenviadora.sesion).expect(200);
        const soloReanudar = await operador([REANUDAR]);
        await consultar('/api/plataforma/cola-correo', soloReanudar.sesion).expect(403);
        await expect(crearOperador([REANUDAR, 'plataforma.empresas.ver'])).rejects.toMatchObject({
          code: CHECK_INCUMPLIDO,
          constraint: 'operadores_plataforma_cola_separada_check',
        });
        expect((await filaAviso(vinculos[0].caso)).revisionDesde).not.toBeNull();
      }, 30_000);

      it('la base no devuelve un aviso a la cola sin una reanudación de su ámbito en la misma transacción', async function () {
        const vinculos = await colaDetenida(2);
        await vencerTodo(vinculos);
        await poolPropietario().query(
          'UPDATE avisos_correccion_vinculo SET revision_ambito = NULL WHERE id = $1',
          [vinculos[1].avisoId],
        );
        expect((await reanudar((await cola()).id)).status).toBe(200);
        const { reanudacionId } = await filaAviso(vinculos[0].caso);
        await poolPropietario().query(
          'UPDATE avisos_correccion_vinculo SET revision_ambito = $2 WHERE id = $1',
          [vinculos[1].avisoId, AMBITO.huella],
        );
        await expect(
          poolPropietario().query(
            `UPDATE avisos_correccion_vinculo SET reanudacion_id = $2, revision_desde = NULL,
               intentos = 0, ultimo_fallo = NULL WHERE id = $1`,
            [vinculos[1].avisoId, reanudacionId],
          ),
        ).rejects.toMatchObject({ code: CHECK_INCUMPLIDO });
      }, 30_000);
    });

    describe('pausa compartida por todos los correos (D205)', function () {
      const CLAVE_DUENO = {
        telefono: process.env.SEMILLA_DUENO_TELEFONO,
        contrasena: process.env.SEMILLA_DUENO_CONTRASENA,
      };

      async function emitidos() {
        const { rows } = await poolPropietario().query(
          `SELECT (SELECT jsonb_agg(to_jsonb(e) ORDER BY e.id) FROM enlaces_cuenta e) AS enlaces,
             (SELECT jsonb_agg(to_jsonb(c) ORDER BY c.id) FROM codigos_verificacion_cuenta c) AS codigos,
             (SELECT count(*) FROM usuarios) AS usuarios,
             (SELECT count(*) FROM solicitudes_separacion_perfil) AS solicitudes`,
        );
        return rows as unknown[];
      }

      it('invitaciones, restablecimientos y códigos respetan la pausa de un aviso, sin crear ni vencer nada', async function () {
        const { cuenta, perfilId } = await perfilVinculado(false);
        const reclamante = await cuentaNueva();
        const correoLibre = `contacto.${randomBytes(5).toString('hex')}@${DOMINIO_CORREO}`;
        await perfilNuevo(correoLibre);
        const inicio = await request(app.getHttpServer())
          .post('/api/seguridad/iniciar-sesion')
          .set('Host', hostDeEmpresa('principal'))
          .send(CLAVE_DUENO)
          .expect(200);
        const { tokenAcceso } = inicio.body as RespuestaInicioSesion;
        const rol = await prisma.rolEmpresa.findFirstOrThrow({
          where: { empresaId: 1, rolOrigen: 'empleado' },
        });
        const administradora = await operador([
          'plataforma.empresas.ver',
          'plataforma.empresas.crear',
        ]);
        const nuevo = `nuevo.${randomBytes(5).toString('hex')}@${DOMINIO_CORREO}`;
        const pedidos: [string, number, () => request.Test][] = [
          [
            'restablecimiento',
            202,
            function () {
              return peticionCentral(app, 'post', '/api/seguridad/restablecimiento').send({
                codigoEmpresa: codigoA,
                correo: cuenta.correo,
              });
            },
          ],
          [
            'enlace de registro',
            202,
            function () {
              return peticionCentral(app, 'post', '/api/seguridad/registro-cliente').send({
                codigoEmpresa: codigoA,
                correo: nuevo,
              });
            },
          ],
          [
            'código de reclamo',
            202,
            function () {
              return peticionCentral(
                app,
                'post',
                '/api/ventas/compra/reclamos/correo',
                reclamante.sesion,
              ).send({ correo: correoLibre, confirmo: true });
            },
          ],
          [
            'código de separación',
            202,
            function () {
              return pedirSeparacion(cuenta);
            },
          ],
          [
            'invitación de empleado',
            202,
            function () {
              return request(app.getHttpServer())
                .post('/api/seguridad/usuarios/invitaciones')
                .set('Host', hostDeEmpresa('principal'))
                .set('Authorization', `Bearer ${tokenAcceso}`)
                .send({ nombre: 'Invitada ficticia', correo: `i.${nuevo}`, rolId: rol.id });
            },
          ],
        ];
        await vinculoAvisado();
        await pausar(7200);
        const antes = await emitidos();
        const envio = jest.spyOn(buzon, 'enviar');
        try {
          for (const [, , pedir] of pedidos) {
            const respuesta = await pedir();
            expect(respuesta.status).toBe(503);
            expect((respuesta.body as { message: string }).message).toContain('en pausa');
            expect(Number(respuesta.headers['retry-after'])).toBeGreaterThan(7100);
            expect(Number(respuesta.headers['retry-after'])).toBeLessThanOrEqual(7201);
          }
          expect(
            (
              await enviar(
                `/api/plataforma/empresas/${semillaB.empresaId}/invitaciones`,
                administradora.sesion,
                { nombre: 'Dueña ficticia', correo: `d.${nuevo}` },
              )
            ).status,
          ).toBe(503);
          await tareas.esperar();
          expect(envio).not.toHaveBeenCalled();
          expect(await emitidos()).toEqual(antes);

          await vencerPlazos();
          for (const [nombre, esperado, pedir] of pedidos) {
            const respuesta = await pedir();
            expect([nombre, respuesta.status]).toEqual([nombre, esperado]);
            await tareas.esperar();
          }
          expect(envio).toHaveBeenCalledTimes(pedidos.length);
        } finally {
          envio.mockRestore();
        }
        expect(await titular(perfilId)).toBe(cuenta.id);
      }, 30_000);

      it('el Retry-After de un restablecimiento detiene los avisos, también tras un reinicio', async function () {
        const cuenta = await cuentaNueva();
        const { caso } = await vinculoAvisado();
        const envio = jest
          .spyOn(buzon, 'enviar')
          .mockRejectedValue(new ErrorCorreoTransaccional('ocupado', 1800));
        try {
          await peticionCentral(app, 'post', '/api/seguridad/restablecimiento')
            .send({ codigoEmpresa: codigoA, correo: cuenta.correo })
            .expect(202);
          await tareas.esperar();
          expect(envio).toHaveBeenCalledTimes(1);
          await new AvisosVinculoService(
            app.get(AvisosVinculoRepository),
            app.get(EnvioEnlacesService),
            app.get(ConfigService),
          ).procesar();
          expect(envio).toHaveBeenCalledTimes(1);
        } finally {
          envio.mockRestore();
        }
        const { noEnviarAntesDe } = await prisma.plazoProveedorCorreo.findUniqueOrThrow({
          where: { ambitoHash: AMBITO.huella },
        });
        expect(noEnviarAntesDe.getTime()).toBeGreaterThan(Date.now() + 1_750_000);
        expect(await filaAviso(caso)).toMatchObject({ estado: 'pendiente', intentos: 0 });
      });

      it('nada vencido sale al terminar la pausa: el enlace conserva su plazo y se pide otro', async function () {
        const cuenta = await cuentaNueva();
        const envioCuentas = app.get(EnvioEnlacesService);
        const envio = jest.spyOn(buzon, 'enviar');
        const vencido = new Date(Date.now() - 1);
        try {
          const enlace = {
            destinatario: cuenta.correo,
            base: `${ORIGEN_CENTRAL_E2E}/`,
            token: 'ficticio',
          };
          for (const pedido of [
            envioCuentas.enviar({
              ...enlace,
              proposito: 'restablecimiento_contrasena',
              venceEn: vencido,
            }),
            envioCuentas.enviar({ ...enlace, proposito: 'invitacion_empleado', venceEn: vencido }),
            envioCuentas.enviar({ ...enlace, proposito: 'registro_cliente', venceEn: vencido }),
          ]) {
            await expect(pedido).rejects.toMatchObject({ status: 503 });
          }
          expect(envio).not.toHaveBeenCalled();
        } finally {
          envio.mockRestore();
        }
        const pedir = function () {
          return peticionCentral(app, 'post', '/api/seguridad/restablecimiento').send({
            codigoEmpresa: codigoA,
            correo: cuenta.correo,
          });
        };
        await pedir().expect(202);
        await tareas.esperar();
        const previo = await prisma.enlaceCuenta.findFirstOrThrow({
          where: { usuarioId: cuenta.id, proposito: 'restablecimiento_contrasena' },
        });
        await app.get(AvisosVinculoRepository).aplazarAmbito(1, AMBITO, 600_000);
        await pedir().expect(503);
        expect(await prisma.enlaceCuenta.findUniqueOrThrow({ where: { id: previo.id } })).toEqual(
          previo,
        );
        await vencerPlazos();
        await pedir().expect(202);
        await tareas.esperar();
        expect(
          await prisma.enlaceCuenta.findUniqueOrThrow({ where: { id: previo.id } }),
        ).toMatchObject({ venceEn: previo.venceEn, invalidadoEn: expect.any(Date) as Date });
      });
    });

    describe('cambio de correo durante la pausa (D208)', function () {
      async function cambioPedido() {
        const cuenta = await cuentaNueva();
        const correoNuevo = `cambio.${randomBytes(5).toString('hex')}@${DOMINIO_CORREO}`;
        await peticionCentral(app, 'post', '/api/seguridad/perfil/correo', cuenta.sesion)
          .send({ correoNuevo, contrasena: CONTRASENA })
          .expect(202);
        await tareas.esperar();
        const { token, codigoEmpresa } = enlaceRecibido(buzon, correoNuevo);
        return { cuenta, correoNuevo, cuerpo: { token, codigoEmpresa } };
      }

      function confirmar(cuerpo: object) {
        return peticionCentral(app, 'post', '/api/seguridad/correo-acceso/confirmar').send(cuerpo);
      }

      async function foto(cuenta: Cuenta) {
        const { rows } = await poolPropietario().query(
          `SELECT to_jsonb(u) AS cuenta, (SELECT jsonb_agg(to_jsonb(e) ORDER BY e.id)
             FROM enlaces_cuenta e WHERE e.usuario_id = u.id) AS enlaces
           FROM usuarios u WHERE u.id = $1`,
          [cuenta.id],
        );
        return rows as { cuenta: unknown; enlaces: { vence_en: string }[] }[];
      }

      it('no cambia la cuenta ni consume el enlace, y responde igual a un enlace ajeno', async function () {
        const { cuenta, correoNuevo, cuerpo } = await cambioPedido();
        const antes = await foto(cuenta);
        await app.get(AvisosVinculoRepository).aplazarAmbito(1, AMBITO, 600_000);
        const respuestas = [];
        for (const intento of [
          cuerpo,
          { ...cuerpo, token: 'A'.repeat(43) },
          { ...cuerpo, codigoEmpresa: 'empresa-inexistente' },
        ]) {
          respuestas.push(await confirmar(intento));
        }
        for (const respuesta of respuestas) {
          expect(respuesta.status).toBe(503);
          expect(respuesta.body).toEqual(respuestas[0].body);
          const espera = Number(respuesta.headers['retry-after']);
          expect(espera).toBeGreaterThan(570);
          expect(espera).toBeLessThanOrEqual(600);
        }
        expect(JSON.stringify(respuestas[0].body)).not.toContain('@');
        expect(await foto(cuenta)).toEqual(antes);

        await vencerPlazos();
        await confirmar(cuerpo).expect(200);
        expect((await prisma.usuario.findUniqueOrThrow({ where: { id: cuenta.id } })).correo).toBe(
          correoNuevo,
        );
        await tareas.esperar();
      });

      it('si el enlace vence durante la pausa no se prolonga: hay que pedir otro cambio', async function () {
        const { cuenta, correoNuevo, cuerpo } = await cambioPedido();
        const previo = await prisma.enlaceCuenta.findFirstOrThrow({
          where: { usuarioId: cuenta.id, proposito: 'cambio_correo' },
        });
        expect(previo.venceEn.getTime() - previo.creadoEn.getTime()).toBe(3_600_000);
        await app.get(AvisosVinculoRepository).aplazarAmbito(1, AMBITO, 600_000);
        await confirmar(cuerpo).expect(503);
        await poolPropietario().query(`
          DO $$ BEGIN
            ALTER TABLE enlaces_cuenta DISABLE TRIGGER USER;
            UPDATE enlaces_cuenta SET creado_en = creado_en - interval '1 hour 1 second',
              vence_en = vence_en - interval '1 hour 1 second' WHERE id = ${previo.id};
            ALTER TABLE enlaces_cuenta ENABLE TRIGGER USER;
          END $$`);
        await confirmar(cuerpo).expect(503);
        await vencerPlazos();
        await confirmar(cuerpo).expect(400);
        expect((await prisma.usuario.findUniqueOrThrow({ where: { id: cuenta.id } })).correo).toBe(
          cuenta.correo,
        );
        await peticionCentral(app, 'post', '/api/seguridad/perfil/correo', cuenta.sesion)
          .send({ correoNuevo, contrasena: CONTRASENA })
          .expect(202);
        await tareas.esperar();
        const { token } = enlaceRecibido(buzon, correoNuevo);
        await confirmar({ ...cuerpo, token }).expect(200);
        await tareas.esperar();
      });
    });

    describe('auditoría de cierres y reanudaciones rechazados (D209)', function () {
      const COLA_INEXISTENTE = '00000000-0000-4000-8000-00000000000';

      async function rechazosDeAccion(persona: Operador) {
        const { rows } = await poolPropietario().query<Record<string, unknown>>(
          'SELECT * FROM rechazos_accion_soporte WHERE operador_id = $1 ORDER BY id',
          [persona.id],
        );
        return rows;
      }

      async function contador() {
        const { rows } = await poolPropietario().query(
          `SELECT accion::text, codigo::text, tope::text, total::int FROM rechazos_accion_suprimidos
           ORDER BY accion::text, codigo::text, tope::text`,
        );
        return rows as unknown[];
      }

      function pedirCola(id: string, persona: Operador, motivo = MOTIVO_CIERRE) {
        return enviar(`/api/plataforma/cola-correo/${id}/reanudacion`, persona.sesion, { motivo });
      }

      it('registra cada rechazo con su código, y nada más que operador, acción, objeto y fecha', async function () {
        const { cuenta, avisoId } = await vinculoAvisado();
        const cola = `${COLA_INEXISTENTE}1`;
        const sinPermisos = await operador([VER, REENVIAR]);
        expect((await exigirCerrado(avisoId, sinPermisos)).status).toBe(403);
        expect((await pedirCola(cola, sinPermisos)).status).toBe(403);

        const persona = await operador([VER, CERRAR, REANUDAR]);
        expect((await exigirCerrado(avisoId, persona)).status).toBe(403);
        expect((await pedirCola(cola, persona)).status).toBe(403);
        await reautenticar(persona);
        expect((await exigirCerrado(avisoId, persona)).status).toBe(409);
        expect((await exigirCerrado(2_000_000_003, persona)).status).toBe(404);
        expect((await pedirCola(cola, persona)).status).toBe(404);
        const sensible = `Lo dijo ${cuenta.correo} desde el 3001234567`;
        expect((await exigirCerrado(avisoId, persona, { motivo: sensible })).status).toBe(400);
        await tomarYPerder(avisoId);
        expect(
          (await exigirCerrado(avisoId, persona, { resultado: 'entrega_confirmada' })).status,
        ).toBe(409);
        await app.get(AvisosVinculoRepository).aplazarAmbito(1, AMBITO, 600_000);
        const { identificador: actual } = await prisma.plazoProveedorCorreo.findUniqueOrThrow({
          where: { ambitoHash: AMBITO.huella },
        });
        expect((await pedirCola(actual, persona)).status).toBe(409);
        expect((await exigirCerrado(avisoId, persona)).status).toBe(200);

        function resumen(filas: Record<string, unknown>[]) {
          return filas.map(function (fila) {
            return [fila.accion, fila.aviso_id ?? fila.cola_id, fila.codigo];
          });
        }
        expect(resumen(await rechazosDeAccion(sinPermisos))).toEqual([
          ['cierre_aviso', avisoId, 'sin_permiso'],
          ['reanudacion_cola', cola, 'sin_permiso'],
        ]);
        const filas = await rechazosDeAccion(persona);
        expect(resumen(filas)).toEqual([
          ['cierre_aviso', avisoId, 'sin_reautenticacion'],
          ['reanudacion_cola', cola, 'sin_reautenticacion'],
          ['cierre_aviso', avisoId, 'estado_no_admitido'],
          ['cierre_aviso', 2_000_000_003, 'objeto_inexistente'],
          ['reanudacion_cola', cola, 'objeto_inexistente'],
          ['cierre_aviso', avisoId, 'motivo_no_admitido'],
          ['cierre_aviso', avisoId, 'sin_evidencia'],
          ['reanudacion_cola', actual, 'plazo_proveedor'],
        ]);
        for (const fila of filas) {
          expect(Object.keys(fila).sort()).toEqual([
            'accion',
            'aviso_id',
            'codigo',
            'cola_id',
            'id',
            'operador_id',
            'rechazado_en',
          ]);
        }
        const guardado = JSON.stringify(filas);
        for (const reservado of ['@', cuenta.correo, '3001234567', MOTIVO_CIERRE, persona.sesion]) {
          expect(guardado).not.toContain(reservado);
        }
        for (const sentencia of [
          "UPDATE rechazos_accion_soporte SET codigo = 'sin_permiso' WHERE operador_id = $1",
          'DELETE FROM rechazos_accion_soporte WHERE operador_id = $1',
        ]) {
          await expect(poolPropietario().query(sentencia, [persona.id])).rejects.toMatchObject({
            code: CHECK_INCUMPLIDO,
          });
        }
        const { rows } = await poolPropietario().query(
          'SELECT 1 FROM rechazos_reenvio_aviso WHERE operador_id = ANY ($1)',
          [[persona.id, sinPermisos.id]],
        );
        expect(rows).toEqual([]);
      }, 30_000);

      it('los topes valen con solicitudes simultáneas, cada acción tiene el suyo y lo suprimido solo se cuenta', async function () {
        const persona = await operador([VER]);
        const iguales = await Promise.all(
          Array.from({ length: 5 }, function () {
            return exigirCerrado(1_800_000_000, persona);
          }),
        );
        const cierres = await Promise.all(
          Array.from({ length: 42 }, function (_vacio, indice) {
            return exigirCerrado(1_800_000_001 + indice, persona);
          }),
        );
        const colas = await Promise.all(
          Array.from({ length: 26 }, function (_vacio, indice) {
            return pedirCola(
              `00000000-0000-4000-8000-${String(indice).padStart(12, '0')}`,
              persona,
            );
          }),
        );
        for (const respuesta of [...iguales, ...cierres, ...colas]) {
          expect(respuesta.status).toBe(403);
        }
        const filas = await rechazosDeAccion(persona);
        expect(
          filas.filter(function (fila) {
            return fila.accion === 'cierre_aviso';
          }),
        ).toHaveLength(40);
        expect(filas).toHaveLength(64);
        expect(await contador()).toEqual([
          { accion: 'cierre_aviso', codigo: 'sin_permiso', tope: 'maximo', total: 3 },
          { accion: 'cierre_aviso', codigo: 'sin_permiso', tope: 'repetido', total: 4 },
          { accion: 'reanudacion_cola', codigo: 'sin_permiso', tope: 'maximo', total: 2 },
        ]);
        for (const sentencia of [
          'UPDATE rechazos_accion_suprimidos SET total = total + 2',
          'DELETE FROM rechazos_accion_suprimidos',
        ]) {
          await expect(poolPropietario().query(sentencia)).rejects.toMatchObject({
            code: CHECK_INCUMPLIDO,
          });
        }
      }, 30_000);

      it('la base no acepta topes que desactiven el límite ni un código que no corresponde al permiso', async function () {
        const persona = await operador([VER]);
        const hash = hashDeIdentificadorSesion(persona.sesion);
        function registrar(codigo: string, repeticion: number, maximo: number, sesion = hash) {
          return conPlataforma(function (cliente) {
            return cliente.query(
              `SELECT public.registrar_rechazo_accion_operador($1, 'cierre_aviso', '21', $2, $3, $4)`,
              [sesion, codigo, repeticion, maximo],
            );
          });
        }
        for (const [repeticion, maximo] of [
          [0, 40],
          [1441, 40],
          [5, 0],
          [5, 1001],
        ]) {
          await expect(registrar('sin_permiso', repeticion, maximo)).rejects.toMatchObject({
            code: '22023',
          });
        }
        await expect(registrar('texto libre', 5, 40)).rejects.toMatchObject({ code: '22P02' });
        await registrar('sin_evidencia', 5, 40);
        await registrar('sin_permiso', 5, 40, hashDeIdentificadorSesion('inventada'));
        expect(await rechazosDeAccion(persona)).toEqual([]);
        await registrar('sin_permiso', 5, 40);
        expect(await rechazosDeAccion(persona)).toHaveLength(1);
      });

      it('las métricas suman aceptados, rechazados y suprimidos, sin decir quién ni sobre qué (D212)', async function () {
        const persona = await operador([VER, CERRAR]);
        async function metricas() {
          const respuesta = await consultar(
            '/api/plataforma/metricas-auditoria?dias=2',
            persona.sesion,
          ).expect(200);
          return respuesta.body as MetricasAuditoriaSoporte;
        }
        function total(cuerpo: MetricasAuditoriaSoporte, resultado: string, codigo: string | null) {
          return cuerpo.eventos
            .filter(function (evento) {
              return (
                evento.accion === 'cierre_aviso' &&
                evento.resultado === resultado &&
                evento.codigo === codigo
              );
            })
            .reduce(function (suma, evento) {
              return suma + evento.total;
            }, 0);
        }
        const { avisoId } = await vinculoAvisado();
        await tomarYPerder(avisoId);
        const antes = await metricas();
        for (let vez = 0; vez < 3; vez += 1) {
          await reautenticar(persona);
          expect((await exigirCerrado(1_700_000_000, persona)).status).toBe(404);
        }
        expect((await exigirCerrado(avisoId, persona)).status).toBe(200);
        const despues = await metricas();
        expect([
          total(despues, 'aceptado', null) - total(antes, 'aceptado', null),
          total(despues, 'rechazado', 'objeto_inexistente') -
            total(antes, 'rechazado', 'objeto_inexistente'),
          total(despues, 'suprimido', 'objeto_inexistente') -
            total(antes, 'suprimido', 'objeto_inexistente'),
        ]).toEqual([1, 1, 2]);
        for (const evento of despues.eventos) {
          expect(Object.keys(evento).sort()).toEqual([
            'accion',
            'codigo',
            'dia',
            'resultado',
            'tope',
            'total',
          ]);
        }
        expect(JSON.stringify(despues)).not.toContain('1700000000');
        await poolPropietario().query(
          `SELECT sumar_deteccion_acceso('bloqueo_cuenta', 'inicio_sesion')`,
        );
        const { detecciones } = await metricas();
        expect(detecciones.length).toBeGreaterThan(0);
        for (const deteccion of detecciones) {
          expect(Object.keys(deteccion).sort()).toEqual(['dia', 'operacion', 'tipo', 'total']);
        }
        for (const dias of ['0', '32', 'x']) {
          await consultar(`/api/plataforma/metricas-auditoria?dias=${dias}`, persona.sesion).expect(
            400,
          );
        }
        const sinVer = await operador([CERRAR]);
        await consultar('/api/plataforma/metricas-auditoria', sinVer.sesion).expect(403);
      }, 30_000);

      it('si PostgreSQL cae después de decidir el rechazo, la respuesta no cambia y solo queda una alerta (D211)', async function () {
        const persona = await operador([VER, CERRAR]);
        await reautenticar(persona);
        const caida = new ConexionPlataformaService({
          get: function (variable: string) {
            return variable === 'DATABASE_URL_PLATAFORMA'
              ? 'postgresql://nadie:clave-ficticia@127.0.0.1:1/almacenity_e2e'
              : undefined;
          },
        } as unknown as ConfigService);
        const registrar = jest
          .spyOn(app.get(RechazosSoporteRepository), 'registrar')
          .mockImplementation(function (hash, rechazo) {
            return new RechazosSoporteRepository(caida).registrar(hash, rechazo);
          });
        const lineas: string[] = [];
        const alerta = jest.spyOn(Logger.prototype, 'error').mockImplementation(function (linea) {
          lineas.push(String(linea));
        });
        try {
          expect((await exigirCerrado(1_600_000_000, persona)).status).toBe(404);
        } finally {
          registrar.mockRestore();
          alerta.mockRestore();
          await caida.onModuleDestroy();
        }
        expect(await rechazosDeAccion(persona)).toEqual([]);
        expect(
          lineas.map(function (linea) {
            return JSON.parse(linea) as unknown;
          }),
        ).toEqual([
          {
            alerta: 'auditoria_no_registrada',
            registro: 'rechazos_accion_soporte',
            accion: 'cierre_aviso',
            codigo: 'objeto_inexistente',
            fecha: expect.any(String) as string,
          },
        ]);
      });
    });
  });

  describe('contacto cambiado antes del reclamo (D181)', function () {
    it('el código no vincula aunque el perfil no tenga pedidos: lo decide el soporte, que ve el cambio enmascarado', async function () {
      const correo = `contacto.${randomBytes(5).toString('hex')}@${DOMINIO_CORREO}`;
      const perfilId = await perfilNuevo(`previo.${correo}`);
      await prisma.cliente.update({ where: { id: perfilId }, data: { correoContacto: correo } });
      const cuenta = await cuentaNueva();
      expect(await demostrarContacto(cuenta, correo)).toBe(false);
      expect(await titular(perfilId)).toBeNull();
      const caso = await casoDe(cuenta);
      const visto = await detalle(caso);
      expect(visto).toMatchObject({
        motivo: 'conflicto',
        impedimento: null,
        perfilConPedidos: false,
        cambiosContacto: [
          {
            autor: 'desconocido',
            anterior: `p***@${DOMINIO_CORREO}`,
            nuevo: `c***@${DOMINIO_CORREO}`,
            duranteReclamo: false,
          },
        ],
      });
      expect(JSON.stringify(visto)).not.toContain(correo);
      expect((await revisar(caso)).body).toEqual({ id: caso, estado: 'vinculado' });
      expect(await titular(perfilId)).toBe(cuenta.id);
    });

    it('volver al correo original no borra el cambio: sigue exigiendo revisión', async function () {
      const correo = `contacto.${randomBytes(5).toString('hex')}@${DOMINIO_CORREO}`;
      const perfilId = await perfilNuevo(correo);
      for (const correoContacto of [`otro.${correo}`, correo]) {
        await prisma.cliente.update({ where: { id: perfilId }, data: { correoContacto } });
      }
      const cuenta = await cuentaNueva();
      expect(await demostrarContacto(cuenta, correo)).toBe(false);
      expect(await titular(perfilId)).toBeNull();
      expect((await detalle(await casoDe(cuenta))).estado).toBe('pendiente');
    });
  });

  async function visiblesPorEmpresa(tabla: string, id: number): Promise<number[]> {
    const cliente = new pg.Client({ connectionString: process.env.DATABASE_URL });
    await cliente.connect();
    const totales: number[] = [];
    try {
      for (const empresa of ['1', String(semillaB.empresaId), '']) {
        await cliente.query('BEGIN');
        await cliente.query("SELECT set_config('app.empresa_id', $1, true)", [empresa]);
        totales.push(
          (await cliente.query(`SELECT 1 FROM ${tabla} WHERE id = $1`, [id])).rows.length,
        );
        await cliente.query('ROLLBACK');
      }
    } finally {
      await cliente.end();
    }
    return totales;
  }

  describe('cambios del correo de contacto (D178)', function () {
    let tokenDueno: string;
    let duenoId: number;

    async function cambiosDe(perfilId: number) {
      return prisma.cambioCorreoContacto.findMany({
        where: { clienteId: perfilId },
        orderBy: { id: 'asc' },
      });
    }

    function cambiarDesdePanel(perfilId: number, correoContacto: string | null) {
      return request(app.getHttpServer())
        .patch(`/api/ventas/clientes/${perfilId}`)
        .set('Host', hostDeEmpresa('principal'))
        .set('Authorization', `Bearer ${tokenDueno}`)
        .send({ correoContacto });
    }

    async function pedirCodigo(cuenta: Cuenta, correo: string): Promise<void> {
      await peticionCentral(app, 'post', '/api/ventas/compra/reclamos/correo', cuenta.sesion)
        .send({ correo, confirmo: true })
        .expect(202);
      await tareas.esperar();
    }

    beforeAll(async function () {
      const inicio = await request(app.getHttpServer())
        .post('/api/seguridad/iniciar-sesion')
        .set('Host', hostDeEmpresa('principal'))
        .send({
          telefono: process.env.SEMILLA_DUENO_TELEFONO,
          contrasena: process.env.SEMILLA_DUENO_CONTRASENA,
        })
        .expect(200);
      const cuerpo = inicio.body as RespuestaInicioSesion;
      tokenDueno = cuerpo.tokenAcceso;
      duenoId = cuerpo.usuario.id;
    });

    it('cambiarlo durante un reclamo invalida el código, deja el conflicto y después solo vincula el soporte', async function () {
      const correo = `contacto.${randomBytes(5).toString('hex')}@${DOMINIO_CORREO}`;
      const nuevo = `nuevo.${randomBytes(5).toString('hex')}@${DOMINIO_CORREO}`;
      const perfilId = await perfilNuevo(correo);
      await pedidoDe(perfilId);
      const cuenta = await cuentaNueva();
      await pedirCodigo(cuenta, correo);
      await cambiarDesdePanel(perfilId, nuevo).expect(200);

      await peticionCentral(
        app,
        'post',
        '/api/ventas/compra/reclamos/correo/confirmar',
        cuenta.sesion,
      )
        .send({ correo, codigo: codigoRecibido(correo) })
        .expect(400);
      expect(await titular(perfilId)).toBeNull();
      const codigos = await prisma.codigoVerificacionCuenta.findMany({
        where: { clienteId: perfilId },
      });
      expect(codigos).toHaveLength(1);
      expect(codigos[0].invalidadoEn).not.toBeNull();
      expect(codigos[0].usadoEn).toBeNull();
      const conflicto = await detalle(await casoDe(cuenta));
      expect(conflicto).toMatchObject({
        motivo: 'conflicto',
        estado: 'pendiente',
        evidencia: null,
        contactoVigente: false,
        impedimento: 'sin_evidencia',
      });
      expect(conflicto.cambiosContacto).toEqual([
        {
          id: expect.any(Number) as number,
          autor: 'personal',
          anterior: `c***@${DOMINIO_CORREO}`,
          nuevo: `n***@${DOMINIO_CORREO}`,
          duranteReclamo: true,
          cambiadoEn: expect.any(String) as string,
        },
      ]);
      expect(JSON.stringify(conflicto)).not.toContain(nuevo);
      expect(JSON.stringify(conflicto)).not.toContain(correo);

      const otra = await cuentaNueva();
      expect(await demostrarContacto(otra, nuevo)).toBe(false);
      expect(await titular(perfilId)).toBeNull();
      const caso = await casoDe(otra);
      expect(await detalle(caso)).toMatchObject({ estado: 'pendiente', impedimento: null });
      const directa = new pg.Client({ connectionString: process.env.DATABASE_URL });
      await directa.connect();
      try {
        await directa.query('BEGIN');
        await directa.query("SELECT set_config('app.empresa_id', '1', true)");
        await expect(
          directa.query(
            'UPDATE clientes SET usuario_id = $1, correo_contacto_verificado_en = now() WHERE id = $2',
            [otra.id, perfilId],
          ),
        ).rejects.toMatchObject({ code: CHECK_INCUMPLIDO });
        await directa.query('ROLLBACK');
      } finally {
        await directa.end();
      }
      expect((await proponer(caso)).body).toMatchObject({ impedimento: 'sin_vinculo_previo' });
      expect((await revisar(caso)).body).toEqual({ id: caso, estado: 'por_aprobar' });
      expect(await titular(perfilId)).toBeNull();
      expect((await aprobar(caso, 'aprobada', revisora)).status).toBe(403);
      expect((await aprobar(caso)).body).toEqual({ id: caso, estado: 'vinculado' });
      expect(await titular(perfilId)).toBe(otra.id);
      expect((await detalle(caso)).revisiones).toEqual([
        expect.objectContaining({ decision: 'vincular', requiereSegundaAprobacion: true }),
      ]);
    });

    it('con un caso pendiente en el soporte, la prueba anterior al cambio deja de servir', async function () {
      const caso = await casoConOtraCuenta(true);
      const { id } = (await proponer(caso.id)).body as { id: number };
      for (const correo of [`otro.${caso.correo}`, caso.correo]) {
        await cambiarDesdePanel(caso.perfilId, correo).expect(200);
      }
      const respuesta = await resolverCorreccion(id);
      expect(respuesta.status).toBe(409);
      expect(respuesta.body).toMatchObject({ impedimento: 'contacto_cambiado' });
      expect(await titular(caso.perfilId)).toBe(caso.anterior?.id);
      expect((await detalle(caso.id)).cambiosContacto).toHaveLength(2);

      expect((await resolverCorreccion(id, 'rechazada')).status).toBe(200);
      expect(await demostrarContacto(caso.reclamante, caso.correo)).toBe(false);
      expect((await proponer(caso.id)).body).toMatchObject({ estado: 'por_aprobar' });
    });

    it('registra quién y cuándo, sin el correo completo y sin marcar cambios fuera de un reclamo', async function () {
      const { cuenta, perfilId, correo } = await perfilVinculado(false);
      const nuevo = `propio.${correo}`;
      await peticionCentral(app, 'put', '/api/ventas/compra/perfil', cuenta.sesion)
        .send({ nombre: NOMBRE_PERFIL, direccion: 'Calle 3', correoContacto: nuevo })
        .expect(200);
      await cambiarDesdePanel(perfilId, nuevo).expect(200);
      await cambiarDesdePanel(perfilId, null).expect(200);
      await poolPropietario().query('UPDATE clientes SET correo_contacto = $1 WHERE id = $2', [
        correo,
        perfilId,
      ]);
      const cambios = await cambiosDe(perfilId);
      expect(
        cambios.map(function ({ autor, cambiadoPorId, duranteReclamo, nuevoEnmascarado }) {
          return { autor, cambiadoPorId, duranteReclamo, nuevoEnmascarado };
        }),
      ).toEqual([
        {
          autor: 'titular',
          cambiadoPorId: cuenta.id,
          duranteReclamo: false,
          nuevoEnmascarado: `p***@${DOMINIO_CORREO}`,
        },
        {
          autor: 'personal',
          cambiadoPorId: duenoId,
          duranteReclamo: false,
          nuevoEnmascarado: null,
        },
        {
          autor: 'desconocido',
          cambiadoPorId: null,
          duranteReclamo: false,
          nuevoEnmascarado: `c***@${DOMINIO_CORREO}`,
        },
      ]);
      const { rows } = await poolPropietario().query<{ fila: string }>(
        'SELECT h::text AS fila FROM cambios_correo_contacto h WHERE cliente_id = $1',
        [perfilId],
      );
      expect(JSON.stringify(rows)).not.toContain(correo);
    });

    it('el historial no se edita ni se borra, y otra empresa no lo ve', async function () {
      const perfilId = await perfilNuevo(`a.${randomBytes(5).toString('hex')}@${DOMINIO_CORREO}`);
      await cambiarDesdePanel(perfilId, null).expect(200);
      const [{ id }] = await cambiosDe(perfilId);
      for (const sentencia of [
        'UPDATE cambios_correo_contacto SET durante_reclamo = true WHERE id = $1',
        'DELETE FROM cambios_correo_contacto WHERE id = $1',
      ]) {
        await expect(poolPropietario().query(sentencia, [id])).rejects.toMatchObject({
          code: CHECK_INCUMPLIDO,
        });
      }
      expect(await visiblesPorEmpresa('cambios_correo_contacto', id)).toEqual([1, 0, 0]);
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
        for (const tabla of TABLAS_AUDITORIA) {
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
