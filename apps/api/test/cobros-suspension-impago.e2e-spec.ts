import 'dotenv/config';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ConfigService } from '@nestjs/config';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { hash } from 'bcryptjs';
import pg, { type DatabaseError } from 'pg';
import sharp from 'sharp';
import request from 'supertest';
import type {
  EmpresaPlataforma,
  PeriodoPorCobrar,
  ProductoDetalle,
  EstadoCorreoCobros,
  ResultadoCobroSuscripcion,
  RespuestaInicioSesion,
  SuscripcionHistorial,
} from '@almacenity/tipos';
import { hashearContrasena } from './../prisma/aprovisionamiento-operadores';
import type { RolDeSemilla } from './../prisma/roles-predeterminados';
import { AppModule } from './../src/app.module';
import {
  AMBITO_BUZON_LOCAL,
  type BuzonLocalCorreo,
} from './../src/comun/correo/buzon-local-correo';
import { ambitoDePlazo, CORREO_TRANSACCIONAL } from './../src/comun/correo/correo-transaccional';
import { configurarAplicacion } from './../src/comun/configurar-aplicacion';
import { CODIGO_LIMITE_PLAN, MENSAJES_LIMITE_PLAN } from './../src/comun/prisma/limite-plan';
import { NOMBRE_COOKIE_SEGURA } from './../src/plataforma/autenticacion/cookie-sesion';
import {
  MENSAJE_CODIGO_PRUEBA,
  MENSAJE_CORREO_SIN_PROBAR,
} from './../src/plataforma/correo-cobros/correo-cobros.service';
import {
  MENSAJE_REACTIVACION_IMPAGO,
  MENSAJE_SUSPENSION_NO_AUTOMATICA,
} from './../src/plataforma/empresas/empresas-plataforma.service';
import { codigoTotp, pasoDeTiempo } from './../src/plataforma/mfa/totp';
import {
  MENSAJE_COBRO_CLAVE_EN_USO,
  MENSAJE_COBRO_PARCIAL,
  MENSAJE_COBRO_PERIODO,
  MENSAJE_EN_TERMINACION,
  MENSAJE_PRECIO_CAMBIADO,
  MENSAJE_SALDO_ABIERTA,
  MENSAJE_SALDO_ANULADO,
  MENSAJE_SIN_TERMINACION,
  MENSAJE_SUSCRIPCION_CAMBIADA,
} from './../src/plataforma/suscripciones/suscripciones-plataforma.service';
import { SuscripcionesPlataformaRepository } from './../src/plataforma/suscripciones/suscripciones-plataforma.repository';
import { CierreTerminacionesService } from './../src/plataforma/suscripciones/cierre-terminaciones.service';
import { ESPERA_PRIMERA_REVISION_MS } from './../src/plataforma/suscripciones/revision-periodica';
import {
  SUSPENSION_IMPAGO_DESACTIVADA,
  SuspensionImpagoService,
  VARIABLE_SUSPENSION_IMPAGO,
} from './../src/plataforma/suscripciones/suspension-impago.service';
import { AvisosSuscripcionRepository } from './../src/seguridad/avisos-suscripcion/avisos-suscripcion.repository';
import { AvisosSuscripcionService } from './../src/seguridad/avisos-suscripcion/avisos-suscripcion.service';
import { medirFotos } from './../prisma/medicion-fotos';
import { borrarEmpresasDePrueba } from './borrar-empresa-de-prueba';
import {
  hostDeEmpresa,
  HOST_PLATAFORMA_E2E,
  ORIGEN_PLATAFORMA_E2E,
  registrarSubdominioDePrueba,
} from './dominio-e2e';
import { asignacionDeRol, clientePropietario, poolPropietario } from './propietario';
import { borrarPruebasCorreoE2e, confirmarPruebaCorreoE2e } from './prueba-correo-e2e';

const FRASE = 'frase de acceso de cobros e2e';
const CHEQUEO = '23514';
const MARCA = `Cobros ${randomBytes(4).toString('hex')}`;
const PRECIO = 1000.5;
const CONTRASENA = 'clave-cobros-e2e';
const SUSCRIPCION = 'plataforma.empresas.suscripcion';

interface Evento {
  accion: string;
  origen: string;
  causa: string | null;
  operador: number | null;
  suscripcion: number | null;
  cobro: number | null;
  motivo: string;
}

async function codigoDeError(promesa: Promise<unknown>): Promise<string | undefined> {
  try {
    await promesa;
    return undefined;
  } catch (error) {
    return (error as DatabaseError).code ?? (error as Error).message;
  }
}

describe('Cobros manuales, suspensión por impago y límites del plan (e2e)', function () {
  let app: NestExpressApplication;
  let hashFrase: string;
  let administrador: { id: number; sesion: string };
  let planes: number[];
  let directorio: string;
  const creadas: number[] = [];

  function plataforma(
    metodo: 'get' | 'post',
    ruta: string,
    cuerpo?: object,
    sesion = administrador.sesion,
  ) {
    const peticion = request(app.getHttpServer())
      [metodo](`/api/plataforma/${ruta}`)
      .set('Host', HOST_PLATAFORMA_E2E)
      .set('Origin', ORIGEN_PLATAFORMA_E2E)
      .set('Cookie', `${NOMBRE_COOKIE_SEGURA}=${sesion}`);
    return cuerpo ? peticion.send(cuerpo) : peticion;
  }

  function cookieDe(respuesta: request.Response): string {
    const cabecera = respuesta.headers['set-cookie'] as unknown as string[];
    const linea = cabecera.find(function (texto) {
      return texto.startsWith(`${NOMBRE_COOKIE_SEGURA}=`);
    }) as string;
    return linea.slice(NOMBRE_COOKIE_SEGURA.length + 1).split(';')[0];
  }

  async function operador(permisos: string[]): Promise<{ id: number; sesion: string }> {
    const correo = `cobros.${randomBytes(6).toString('hex')}@prueba.co`;
    const { rows } = await poolPropietario().query<{ id: number }>(
      `INSERT INTO operadores_plataforma (nombre, correo, contrasena_hash, correo_verificado_en, permisos, actualizado_en)
       VALUES ('Operador cobros', $1, $2, now(), $3::text[], now()) RETURNING id`,
      [correo, hashFrase, permisos],
    );
    const inicio = await plataforma('post', 'sesion/iniciar', { correo, contrasena: FRASE }, 'no');
    const previa = cookieDe(inicio);
    const totp = await plataforma('post', 'mfa/totp', undefined, previa).expect(200);
    const { secreto } = totp.body as { secreto: string };
    const confirmacion = await plataforma(
      'post',
      'mfa/totp/confirmar',
      { codigo: codigoTotp(secreto, pasoDeTiempo(Date.now())) },
      previa,
    ).expect(200);
    return { id: rows[0].id, sesion: cookieDe(confirmacion) };
  }

  async function dia(dias: number, meses = 0): Promise<string> {
    const { rows } = await poolPropietario().query<{ dia: string }>(
      `SELECT ((now() AT TIME ZONE 'America/Bogota')::date + $1::int
         + make_interval(months => $2::int))::date::text AS dia`,
      [dias, meses],
    );
    return rows[0].dia;
  }

  async function nuevaEmpresa(): Promise<number> {
    const subdominio = `cob-${randomBytes(4).toString('hex')}`;
    const { rows } = await poolPropietario().query<{ id: number }>(
      `INSERT INTO empresas (nombre, identificador, subdominio, activa, actualizado_en)
       VALUES ($1, $2, $2, true, now()) RETURNING id`,
      [`${MARCA} ${creadas.length}`, subdominio],
    );
    creadas.push(rows[0].id);
    registrarSubdominioDePrueba(rows[0].id, subdominio);
    return rows[0].id;
  }

  async function empresa(id: number): Promise<EmpresaPlataforma> {
    return (await plataforma('get', `empresas/${id}`).expect(200)).body as EmpresaPlataforma;
  }

  async function abierta(id: number) {
    const { suscripcion } = await empresa(id);
    if (!suscripcion) {
      throw new Error('La empresa no tiene suscripción');
    }
    return suscripcion;
  }

  async function fecharEvento(id: number, version: number, dias: number): Promise<void> {
    const cliente = await poolPropietario().connect();
    try {
      await cliente.query('BEGIN');
      await cliente.query('ALTER TABLE eventos_estado_empresa DISABLE TRIGGER USER');
      await cliente.query(
        `UPDATE eventos_estado_empresa SET creado_en = now() + make_interval(days => $3)
         WHERE empresa_id = $1 AND version = $2`,
        [id, version, dias],
      );
      await cliente.query('ALTER TABLE eventos_estado_empresa ENABLE TRIGGER USER');
      await cliente.query('COMMIT');
    } finally {
      cliente.release();
    }
  }

  async function contratar(contratadaEl: string, indice = 0): Promise<number> {
    const id = await nuevaEmpresa();
    await plataforma('post', `empresas/${id}/suscripcion`, {
      planId: planes[indice],
      contratadaEl,
      precioEsperado: PRECIO,
    }).expect(200);
    return id;
  }

  async function periodoDe(id: number, fechaPago: string): Promise<PeriodoPorCobrar> {
    return (
      await plataforma('get', `empresas/${id}/cobros/periodo?fechaPago=${fechaPago}`).expect(200)
    ).body as PeriodoPorCobrar;
  }

  async function datosDeCobro(id: number, cambios: object = {}, dias = 0) {
    const suscripcion = await abierta(id);
    const fechaPago = await dia(dias);
    return {
      suscripcionId: suscripcion.id,
      periodoDesde: (await periodoDe(id, fechaPago)).periodoDesde,
      montoCop: suscripcion.precioPactadoCop,
      fechaPago,
      referencia: 'Recibo ficticio',
      claveIdempotencia: randomUUID(),
      ...cambios,
    };
  }

  async function cobrar(id: number, dias = 0): Promise<ResultadoCobroSuscripcion> {
    const respuesta = await plataforma(
      'post',
      `empresas/${id}/cobros`,
      await datosDeCobro(id, {}, dias),
    ).expect(200);
    return respuesta.body as ResultadoCobroSuscripcion;
  }

  function anular(id: number, cobroId: number) {
    return plataforma('post', `empresas/${id}/cobros/${cobroId}/anulacion`, {
      motivo: 'Pago rechazado',
    }).expect(200);
  }

  function revisar(): Promise<number> {
    return app.get(SuspensionImpagoService).revisar();
  }

  function cerrarTerminaciones(): Promise<number> {
    return app.get(CierreTerminacionesService).revisar();
  }

  async function arrancarYEsperarPrimeraRevision(interruptor: string): Promise<void> {
    const real = app.get(ConfigService);
    const configuracion = {
      get: function (variable: string) {
        return variable === VARIABLE_SUSPENSION_IMPAGO ? interruptor : real.get<string>(variable);
      },
    } as unknown as ConfigService;
    const repositorio = app.get(SuscripcionesPlataformaRepository);
    const servicios = [
      new CierreTerminacionesService(repositorio, configuracion),
      new SuspensionImpagoService(repositorio, configuracion),
    ];
    const programadas: (() => void)[] = [];
    const temporizador = jest.spyOn(global, 'setTimeout');
    try {
      for (const servicio of servicios) {
        servicio.onApplicationBootstrap();
      }
      for (const [tarea, espera] of temporizador.mock.calls) {
        if (espera === ESPERA_PRIMERA_REVISION_MS) {
          programadas.push(tarea);
        }
      }
    } finally {
      temporizador.mockRestore();
    }
    for (const tarea of programadas) {
      tarea();
    }
    for (const servicio of servicios) {
      await servicio.onModuleDestroy();
    }
  }

  async function terminacionCumplida(): Promise<{ id: number; suscripcionId: number }> {
    const id = await contratar(await dia(-5, -1));
    await cobrar(id);
    const { id: suscripcionId } = await abierta(id);
    await pedirTerminacionSinCerrar(suscripcionId);
    return { id, suscripcionId };
  }

  async function pedirTerminacionSinCerrar(suscripcionId: number): Promise<void> {
    await poolPropietario().query(
      `INSERT INTO terminaciones_suscripcion (suscripcion_id, motivo, solicitada_por)
       VALUES ($1, 'Se retira', $2)`,
      [suscripcionId, administrador.id],
    );
  }

  async function historial(id: number): Promise<SuscripcionHistorial[]> {
    return (await plataforma('get', `empresas/${id}/suscripciones`).expect(200))
      .body as SuscripcionHistorial[];
  }

  async function eventos(id: number): Promise<Evento[]> {
    const { rows } = await poolPropietario().query<Evento>(
      `SELECT accion, origen, causa, operador_id AS operador, suscripcion_id AS suscripcion,
              cobro_id AS cobro, motivo
       FROM eventos_estado_empresa WHERE empresa_id = $1 ORDER BY version`,
      [id],
    );
    return rows;
  }

  function cambiarEstado(
    id: number,
    accion: 'suspender' | 'reactivar' | 'suspension-manual',
    versionEsperada: number,
  ) {
    return plataforma('post', `empresas/${id}/${accion}`, {
      motivo: 'Decisión del operador',
      versionEsperada,
      claveIdempotencia: randomUUID(),
    });
  }

  async function verificarCorreo(usuarioId: number): Promise<void> {
    await clientePropietario().usuario.update({
      where: { id: usuarioId },
      data: { correoVerificadoEn: new Date() },
    });
  }

  async function usuario(id: number, rol: RolDeSemilla, activo = true, correo?: string) {
    const telefono = `39${randomBytes(4).readUInt32BE().toString().padStart(10, '0')}`.slice(0, 12);
    const creado = await clientePropietario().usuario.create({
      data: {
        nombre: `Cobros ${rol}`,
        telefono,
        activo,
        correo,
        ...(await asignacionDeRol(rol, id)),
        contrasenaHash: await hash(CONTRASENA, 4),
      },
    });
    if (correo) {
      await verificarCorreo(creado.id);
    }
    return { id: creado.id, telefono };
  }

  async function entrar(id: number, telefono: string): Promise<string> {
    const { subdominio } = await empresa(id);
    const inicio = await request(app.getHttpServer())
      .post('/api/seguridad/iniciar-sesion')
      .set('Host', hostDeEmpresa(subdominio))
      .send({ telefono, contrasena: CONTRASENA })
      .expect(200);
    return (inicio.body as RespuestaInicioSesion).tokenAcceso;
  }

  async function comoEmpresa(id: number, token: string) {
    const host = hostDeEmpresa((await empresa(id)).subdominio);
    return function (metodo: 'get' | 'post' | 'patch' | 'delete', ruta: string) {
      return request(app.getHttpServer())
        [metodo](`/api${ruta}`)
        .set('Host', host)
        .set('Authorization', `Bearer ${token}`);
    };
  }

  beforeAll(async function () {
    directorio = mkdtempSync(join(tmpdir(), 'almacenity-cobros-'));
    process.env.ALMACENAMIENTO_DIRECTORIO = directorio;
    process.env.CORREO_CUENTAS_CANAL = 'buzon_local';
    hashFrase = await hashearContrasena(FRASE);
    const modulo = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = modulo.createNestApplication<NestExpressApplication>();
    configurarAplicacion(app);
    await app.init();
    administrador = await operador([
      'plataforma.empresas.ver',
      'plataforma.empresas.suspender',
      SUSCRIPCION,
    ]);
    await confirmarPruebaCorreoE2e(administrador.id);
    const { rows } = await poolPropietario().query<{ id: number }>(
      `INSERT INTO planes (nombre, precio_mensual_cop, limite_usuarios, limite_productos_activos,
                           limite_almacenamiento_bytes, actualizado_en)
       VALUES ($1, $3, 2, 1, 3000, now()), ($2, $3, 1, 1, 1, now()) RETURNING id`,
      [`${MARCA} ficticio A`, `${MARCA} ficticio B`, PRECIO],
    );
    planes = rows.map(function (fila) {
      return fila.id;
    });
  });

  afterAll(async function () {
    await app.close();
    const filtro = { empresaId: { in: creadas } };
    const prisma = clientePropietario();
    await prisma.productoFoto.deleteMany({ where: filtro });
    await prisma.precio.deleteMany({ where: filtro });
    await prisma.variante.deleteMany({ where: filtro });
    await prisma.producto.deleteMany({ where: filtro });
    await prisma.categoria.deleteMany({ where: filtro });
    await borrarEmpresasDePrueba(creadas);
    await poolPropietario().query('DELETE FROM planes WHERE id = ANY($1::int[])', [planes]);
    rmSync(directorio, { recursive: true, force: true });
  });

  describe('periodos y estado comercial', function () {
    it.each([
      ['2026-01-31', 2, '2026-02-28'],
      ['2026-01-31', 3, '2026-03-31'],
      ['2028-01-31', 2, '2028-02-29'],
      ['2026-12-15', 2, '2027-01-15'],
      ['2028-02-29', 13, '2029-02-28'],
    ])('el periodo de %s número %i empieza el %s', async function (contratada, periodo, inicio) {
      const { rows } = await poolPropietario().query(
        'SELECT inicio_periodo_suscripcion($1::date, $2)::text AS inicio',
        [contratada, periodo],
      );
      expect(rows).toEqual([{ inicio }]);
    });

    it.each([
      [0, 'al_dia'],
      [-1, 'en_gracia'],
      [-7, 'en_gracia'],
      [-8, 'vencida'],
    ])('contratada hace %i días y sin pagar, está %s', async function (dias, estadoComercial) {
      const contratadaEl = await dia(dias);
      const id = await contratar(contratadaEl);
      expect(await abierta(id)).toMatchObject({
        estadoComercial,
        contratadaEl,
        periodoPendienteDesde: contratadaEl,
        graciaHasta: await dia(dias + 7),
      });
      const filtrada = await plataforma(
        'get',
        `empresas?nombre=${encodeURIComponent(MARCA)}&suscripcion=${estadoComercial}`,
      ).expect(200);
      expect(
        (filtrada.body as EmpresaPlataforma[]).map(function (fila) {
          return fila.id;
        }),
      ).toContain(id);
    });

    it('el estado no se puede escribir: no hay columna ni campo que lo acepte', async function () {
      const id = await contratar(await dia(-8));
      await plataforma(
        'post',
        `empresas/${id}/cobros`,
        await datosDeCobro(id, { estadoComercial: 'al_dia' }),
      ).expect(400);
      const { rows } = await poolPropietario().query(
        `SELECT column_name FROM information_schema.columns
         WHERE table_name IN ('suscripciones', 'cobros_suscripcion') AND column_name LIKE '%estado%'`,
      );
      expect(rows).toEqual([]);
    });
  });

  describe('cobros', function () {
    it('registra periodo, monto, fecha, referencia y operador, y avanza al periodo siguiente', async function () {
      const contratadaEl = await dia(-3);
      const id = await contratar(contratadaEl);
      const antes = await abierta(id);
      const datos = await datosDeCobro(id, { referencia: '  Recibo 7 ' });
      const respuesta = await plataforma('post', `empresas/${id}/cobros`, datos).expect(200);
      const body = respuesta.body as ResultadoCobroSuscripcion;
      expect(body).toEqual({
        id: expect.any(Number) as number,
        repetido: false,
        empresaReactivada: false,
      });
      expect((await historial(id))[0].cobros).toEqual([
        {
          id: body.id,
          periodoDesde: contratadaEl,
          periodoHasta: antes.periodoPendienteHasta,
          montoCop: PRECIO,
          fechaPago: datos.fechaPago,
          referencia: 'Recibo 7',
          registradoPor: 'Operador cobros',
          registradoEn: expect.any(String) as string,
          anuladoPor: null,
          anuladoEn: null,
          motivoAnulacion: null,
        },
      ]);
      const despues = await abierta(id);
      expect(despues.estadoComercial).toBe('al_dia');
      expect(new Date(despues.periodoPendienteDesde).getTime()).toBe(
        new Date(antes.periodoPendienteHasta).getTime() + 86_400_000,
      );
      const repetida = await plataforma('post', `empresas/${id}/cobros`, datos).expect(200);
      expect(repetida.body).toMatchObject({ repetido: true });
      const otra = await plataforma('post', `empresas/${id}/cobros`, {
        ...datos,
        referencia: 'Otra',
      }).expect(409);
      expect(otra.body).toMatchObject({ message: MENSAJE_COBRO_CLAVE_EN_USO });
    });

    it('rechaza pagos parciales o mayores, periodos saltados y fechas futuras', async function () {
      const id = await contratar(await dia(-3));
      const ruta = `empresas/${id}/cobros`;
      for (const montoCop of [PRECIO - 0.01, PRECIO + 1, PRECIO * 2]) {
        const parcial = await plataforma('post', ruta, await datosDeCobro(id, { montoCop }));
        expect(parcial.status).toBe(400);
        expect(parcial.body).toMatchObject({ message: MENSAJE_COBRO_PARCIAL });
      }
      const saltado = await plataforma(
        'post',
        ruta,
        await datosDeCobro(id, { periodoDesde: await dia(-3, 1) }),
      ).expect(409);
      expect(saltado.body).toMatchObject({ message: MENSAJE_COBRO_PERIODO });
      await plataforma('post', ruta, await datosDeCobro(id, { fechaPago: await dia(1) })).expect(
        400,
      );
      for (const cambio of [
        { referencia: '  ' },
        { referencia: 'a'.repeat(121) },
        { montoCop: 0 },
        { montoCop: '1000.5' },
        { claveIdempotencia: 'corta' },
        { fechaPago: '2026-02-30' },
        { registradoPor: 1 },
      ]) {
        await plataforma('post', ruta, await datosDeCobro(id, cambio)).expect(400);
      }
      expect((await historial(id))[0].cobros).toEqual([]);
    });

    it('dos cobros simultáneos del mismo periodo dejan uno solo', async function () {
      const id = await contratar(await dia(-3));
      const respuestas = await Promise.all([
        plataforma('post', `empresas/${id}/cobros`, await datosDeCobro(id)),
        plataforma('post', `empresas/${id}/cobros`, await datosDeCobro(id)),
      ]);
      expect(
        respuestas
          .map(function (respuesta) {
            return respuesta.status;
          })
          .sort(),
      ).toEqual([200, 409]);
      expect((await historial(id))[0].cobros).toHaveLength(1);
    });

    it('la anulación queda con motivo y operador, reabre el periodo y conserva el cobro', async function () {
      const id = await contratar(await dia(-3));
      const inicial = await abierta(id);
      const cobro = await cobrar(id);
      const ruta = `empresas/${id}/cobros/${cobro.id}/anulacion`;
      await plataforma('post', ruta, { motivo: ' ' }).expect(400);
      await plataforma('post', `empresas/${await nuevaEmpresa()}/cobros/${cobro.id}/anulacion`, {
        motivo: 'De otra empresa',
      }).expect(404);
      expect(
        (await plataforma('post', ruta, { motivo: ' Mal digitado ' }).expect(200)).body,
      ).toEqual({ id: cobro.id, anulado: true, empresaSuspendida: false });
      expect((await plataforma('post', ruta, { motivo: 'Otra vez' }).expect(200)).body).toEqual({
        id: cobro.id,
        anulado: false,
        empresaSuspendida: false,
      });
      expect(await abierta(id)).toEqual(inicial);
      await cobrar(id);
      const { cobros } = (await historial(id))[0];
      expect(cobros).toHaveLength(2);
      expect(cobros[1]).toMatchObject({
        id: cobro.id,
        motivoAnulacion: 'Mal digitado',
        anuladoPor: 'Operador cobros',
      });
    });

    it('ni el propietario de la base cambia, borra o registra cobros parciales', async function () {
      const id = await contratar(await dia(-3));
      const cobro = await cobrar(id);
      const suscripcion = await abierta(id);
      for (const sentencia of [
        `UPDATE cobros_suscripcion SET monto_cop = 1 WHERE id = ${cobro.id}`,
        `UPDATE cobros_suscripcion SET anulado_en = now(), anulado_por = ${administrador.id},
           motivo_anulacion = 'x', referencia = 'otra' WHERE id = ${cobro.id}`,
        `DELETE FROM cobros_suscripcion WHERE id = ${cobro.id}`,
        'TRUNCATE cobros_suscripcion CASCADE',
        `INSERT INTO cobros_suscripcion (suscripcion_id, periodo, monto_cop, fecha_pago, referencia,
           clave_idempotencia, registrado_por)
         VALUES (${suscripcion.id}, 2, 1, '2026-01-01', 'Parcial', '${randomUUID()}', ${administrador.id})`,
        `UPDATE suscripciones SET precio_pactado_cop = 1 WHERE id = ${suscripcion.id}`,
        `UPDATE suscripciones SET cerrada_en = now() WHERE id = ${suscripcion.id}`,
        `DELETE FROM suscripciones WHERE id = ${suscripcion.id}`,
      ]) {
        expect(await codigoDeError(poolPropietario().query(sentencia))).toBe(CHEQUEO);
      }
    });
  });

  describe('precio pactado y reemplazo', function () {
    it('el precio pactado no cambia con el del plan, y contratar exige el precio vigente', async function () {
      const { rows } = await poolPropietario().query<{ id: number }>(
        `INSERT INTO planes (nombre, precio_mensual_cop, limite_usuarios, limite_productos_activos,
                             limite_almacenamiento_bytes, actualizado_en)
         VALUES ($1, 500, 2, 1, 3000, now()) RETURNING id`,
        [`${MARCA} cambiante`],
      );
      const planId = rows[0].id;
      planes.push(planId);
      const contratadaEl = await dia(0);
      const id = await nuevaEmpresa();
      const ruta = `empresas/${id}/suscripcion`;
      await plataforma('post', ruta, { planId, contratadaEl, precioEsperado: 500 }).expect(200);
      await poolPropietario().query('UPDATE planes SET precio_mensual_cop = 900 WHERE id = $1', [
        planId,
      ]);
      expect((await abierta(id)).precioPactadoCop).toBe(500);
      await cobrar(id);
      expect((await historial(id))[0].cobros[0].montoCop).toBe(500);
      const otra = await nuevaEmpresa();
      const respuesta = await plataforma('post', `empresas/${otra}/suscripcion`, {
        planId,
        contratadaEl,
        precioEsperado: 500,
      }).expect(409);
      expect(respuesta.body).toMatchObject({ message: MENSAJE_PRECIO_CAMBIADO });
    });

    it('reemplazar cierra la anterior con motivo y fecha, crea otra y conserva los cobros', async function () {
      const id = await contratar(await dia(-3));
      const cobro = await cobrar(id);
      const anterior = await abierta(id);
      const cambio = {
        suscripcionId: anterior.id,
        planId: planes[1],
        contratadaEl: await dia(0),
        precioEsperado: PRECIO,
        motivo: ' Cambio de plan ',
      };
      const ruta = `empresas/${id}/suscripcion/reemplazo`;
      await plataforma('post', ruta, { ...cambio, motivo: ' ' }).expect(400);
      await plataforma('post', ruta, { ...cambio, precioEsperado: 1 }).expect(409);
      await plataforma('post', ruta, { ...cambio, planId: 2147483647 }).expect(400);
      expect(await abierta(id)).toEqual(anterior);
      expect((await plataforma('post', ruta, cambio).expect(200)).body).toEqual({
        id,
        planId: planes[1],
      });
      const repetido = await plataforma('post', ruta, cambio).expect(409);
      expect(repetido.body).toMatchObject({ message: MENSAJE_SUSCRIPCION_CAMBIADA });
      const [nueva, cerrada, ...resto] = await historial(id);
      expect(resto).toEqual([]);
      expect(nueva).toMatchObject({ planId: planes[1], cerradaEn: null, cobros: [] });
      expect(cerrada).toMatchObject({
        id: anterior.id,
        motivoCierre: 'Cambio de plan',
        cerradaPor: 'Operador cobros',
        cerradaEn: expect.any(String) as string,
        cerradaEl: cambio.contratadaEl,
        tipoCierre: 'reemplazo',
        cobros: [expect.objectContaining({ id: cobro.id })],
      });
      const viejo = await plataforma(
        'post',
        `empresas/${id}/cobros`,
        await datosDeCobro(id, { suscripcionId: anterior.id }),
      ).expect(409);
      expect(viejo.body).toMatchObject({ message: MENSAJE_SUSCRIPCION_CAMBIADA });
      await plataforma('post', `empresas/${id}/cobros/${cobro.id}/anulacion`, {
        motivo: 'También en una cerrada',
      }).expect(200);
      expect(
        await codigoDeError(
          poolPropietario().query(
            `UPDATE suscripciones SET motivo_cierre = 'otro' WHERE id = ${anterior.id}`,
          ),
        ),
      ).toBe(CHEQUEO);
    });

    it('sin suscripción abierta no hay reemplazo ni cobro', async function () {
      const id = await nuevaEmpresa();
      await plataforma('post', `empresas/${id}/suscripcion/reemplazo`, {
        suscripcionId: 1,
        planId: planes[0],
        contratadaEl: await dia(0),
        precioEsperado: PRECIO,
        motivo: 'Nada que reemplazar',
      }).expect(409);
      expect(await historial(id)).toEqual([]);
      await plataforma('get', 'empresas/2147483647/suscripciones').expect(404);
    });

    it('solo el permiso de suscripciones abre el historial y las acciones', async function () {
      const id = await contratar(await dia(-3));
      const cobro = await datosDeCobro(id);
      const { sesion } = await operador([
        'plataforma.empresas.ver',
        'plataforma.empresas.crear',
        'plataforma.empresas.suspender',
      ]);
      await plataforma('get', `empresas/${id}/suscripciones`, undefined, sesion).expect(403);
      await plataforma('post', `empresas/${id}/cobros`, cobro, sesion).expect(403);
      await plataforma(
        'post',
        `empresas/${id}/cobros/1/anulacion`,
        { motivo: 'Sin permiso' },
        sesion,
      ).expect(403);
      await plataforma(
        'post',
        `empresas/${id}/suscripcion/reemplazo`,
        {
          suscripcionId: cobro.suscripcionId,
          planId: planes[0],
          contratadaEl: await dia(0),
          precioEsperado: PRECIO,
          motivo: 'Sin permiso',
        },
        sesion,
      ).expect(403);
      await plataforma(
        'get',
        `empresas/${id}/cobros/periodo?fechaPago=${cobro.fechaPago}`,
        undefined,
        sesion,
      ).expect(403);
      await plataforma(
        'post',
        `empresas/${id}/suscripcion/terminacion`,
        {
          suscripcionId: cobro.suscripcionId,
          motivo: 'Sin permiso',
        },
        sesion,
      ).expect(403);
      await plataforma(
        'post',
        `empresas/${id}/suscripcion/terminacion/anulacion`,
        { suscripcionId: cobro.suscripcionId, motivo: 'Sin permiso' },
        sesion,
      ).expect(403);
      await plataforma(
        'post',
        `empresas/${id}/saldos/1/liquidacion`,
        { motivo: 'Sin permiso' },
        sesion,
      ).expect(403);
      await plataforma('get', 'correo-cobros', undefined, sesion).expect(403);
      await plataforma('post', 'correo-cobros/prueba', undefined, sesion).expect(403);
      await plataforma(
        'post',
        'correo-cobros/prueba/confirmacion',
        { codigo: 'A1B2C3D4E5F6' },
        sesion,
      ).expect(403);
      await plataforma(
        'post',
        `empresas/${id}/suscripciones/${cobro.suscripcionId}/saldos`,
        saldo(),
        sesion,
      ).expect(403);
      await plataforma(
        'post',
        `empresas/${id}/saldos/1/anulacion`,
        { motivo: 'Sin permiso' },
        sesion,
      ).expect(403);
      expect((await historial(id))[0]).toMatchObject({ cerradaEn: null, cobros: [] });
    });
  });

  function terminar(id: number, cambios: object) {
    return plataforma('post', `empresas/${id}/suscripcion/terminacion`, {
      motivo: ' Se retira ',
      ...cambios,
    });
  }

  function anularTerminacion(id: number, cambios: object) {
    return plataforma('post', `empresas/${id}/suscripcion/terminacion/anulacion`, {
      motivo: ' Se queda ',
      ...cambios,
    });
  }

  function saldo(cambios: object = {}) {
    return {
      sentido: 'a_favor',
      montoCop: 250.5,
      motivo: 'Días pagados sin usar',
      claveIdempotencia: randomUUID(),
      ...cambios,
    };
  }

  describe('terminación y saldos', function () {
    it('el cierre lleva la fecha efectiva y los pagos no pasan a la suscripción nueva', async function () {
      const id = await contratar(await dia(-5));
      await cobrar(id);
      const efectiva = await dia(-2);
      await plataforma('post', `empresas/${id}/suscripcion/reemplazo`, {
        suscripcionId: (await abierta(id)).id,
        planId: planes[1],
        contratadaEl: efectiva,
        precioEsperado: PRECIO,
        motivo: 'Cambio de plan',
      }).expect(200);
      const [nueva, cerrada] = await historial(id);
      expect(cerrada).toMatchObject({ cerradaEl: efectiva, tipoCierre: 'reemplazo', saldos: [] });
      expect(cerrada.cobros).toHaveLength(1);
      expect(nueva).toMatchObject({ cobros: [], saldos: [], limiteUsuarios: 1 });
      expect(await abierta(id)).toMatchObject({
        periodoPendienteDesde: efectiva,
        estadoComercial: 'en_gracia',
      });
    });

    it('corregir con una fecha anterior cierra la primera el día en que empezó', async function () {
      const contratadaEl = await dia(-3);
      const id = await contratar(contratadaEl);
      await plataforma('post', `empresas/${id}/suscripcion/reemplazo`, {
        suscripcionId: (await abierta(id)).id,
        planId: planes[0],
        contratadaEl: await dia(-6),
        precioEsperado: PRECIO,
        motivo: 'Fecha mal digitada',
      }).expect(200);
      expect((await historial(id))[1]).toMatchObject({ contratadaEl, cerradaEl: contratadaEl });
    });

    it('terminar cierra al final del periodo pagado, sin fecha escrita, y conserva todo', async function () {
      const contratadaEl = await dia(-5);
      const id = await contratar(contratadaEl);
      const cobro = await cobrar(id);
      const { id: suscripcionId, periodoPendienteDesde } = await abierta(id);
      for (const cambios of [
        { suscripcionId, motivo: ' ' },
        { motivo: 'Sin suscripción' },
        { suscripcionId, fechaEfectiva: await dia(1) },
        { suscripcionId, fechaEfectiva: await dia(-1) },
      ]) {
        await terminar(id, cambios).expect(400);
      }
      await terminar(id, { suscripcionId: suscripcionId + 1000 }).expect(409);
      const otra = await contratar(contratadaEl);
      await terminar(otra, { suscripcionId }).expect(409);
      expect((await terminar(id, { suscripcionId }).expect(200)).body).toEqual({
        id,
        suscripcionId,
        cierraEl: periodoPendienteDesde,
        cerrada: false,
      });
      expect((await terminar(id, { suscripcionId }).expect(409)).body).toMatchObject({
        message: MENSAJE_EN_TERMINACION,
      });
      await cerrarTerminaciones();
      await revisar();
      expect(await empresa(id)).toMatchObject({
        estadoOperativo: 'activa',
        situacionSuscripcion: 'con_suscripcion',
        suscripcion: { id: suscripcionId, terminaEl: periodoPendienteDesde },
      });
      expect(await historial(id)).toEqual([
        expect.objectContaining({
          id: suscripcionId,
          cerradaEn: null,
          cobros: [expect.objectContaining({ id: cobro.id, anuladoEn: null })],
          terminaciones: [
            {
              id: expect.any(Number) as number,
              motivo: 'Se retira',
              solicitadaPor: 'Operador cobros',
              solicitadaEn: expect.any(String) as string,
              anuladaPor: null,
              anuladaEn: null,
              motivoAnulacion: null,
            },
          ],
        }),
      ]);
    });

    it('al acabar el periodo pagado la revisión cierra la suscripción sin suspender ni avisar', async function () {
      const id = await contratar(await dia(-5, -1));
      await cobrar(id);
      const suscripcion = await abierta(id);
      const cierraEl = suscripcion.periodoPendienteDesde;
      expect(suscripcion.estadoComercial).toBe('en_gracia');
      await usuario(id, 'dueno');
      await pedirTerminacionSinCerrar(suscripcion.id);
      await app.get(SuscripcionesPlataformaRepository).programarAvisos();
      await cerrarTerminaciones();
      expect(await empresa(id)).toMatchObject({
        estadoOperativo: 'activa',
        situacionSuscripcion: 'sin_suscripcion',
        suscripcion: null,
      });
      expect((await historial(id))[0]).toMatchObject({
        cerradaEl: cierraEl,
        tipoCierre: 'terminacion',
        motivoCierre: 'Se retira',
        cerradaPor: 'Operador cobros',
        avisos: [],
      });
      expect(await eventos(id)).toEqual([]);
      await anularTerminacion(id, { suscripcionId: suscripcion.id }).expect(409);
    });

    describe.each([
      ['desactivada', SUSPENSION_IMPAGO_DESACTIVADA],
      ['activa', ''],
    ])('con la suspensión por impago %s', function (_nombre, interruptor) {
      const suspende = interruptor === '';

      it('cierra las terminaciones cumplidas y la suspensión respeta el interruptor', async function () {
        const terminada = await terminacionCumplida();
        const vencida = await contratar(await dia(-8));
        const programada = await contratar(await dia(-5));
        await cobrar(programada);
        const { id: suscripcionId, periodoPendienteDesde } = await abierta(programada);
        await terminar(programada, { suscripcionId }).expect(200);

        await arrancarYEsperarPrimeraRevision(interruptor);

        expect(await empresa(terminada.id)).toMatchObject({
          estadoOperativo: 'activa',
          situacionSuscripcion: 'sin_suscripcion',
        });
        expect((await historial(terminada.id))[0]).toMatchObject({ tipoCierre: 'terminacion' });
        expect(await eventos(terminada.id)).toEqual([]);
        expect(await empresa(vencida)).toMatchObject({
          estadoOperativo: suspende ? 'suspendida' : 'activa',
          suspendidaPorImpago: suspende,
          suscripcion: { estadoComercial: 'vencida' },
        });
        expect((await abierta(programada)).terminaEl).toBe(periodoPendienteDesde);
      });

      it('una terminación anulada o movida por un pago no se cierra', async function () {
        const anulada = await contratar(await dia(-5));
        await cobrar(anulada);
        const { id: suscripcionId } = await abierta(anulada);
        await terminar(anulada, { suscripcionId }).expect(200);
        await anularTerminacion(anulada, { suscripcionId }).expect(200);
        const pagada = await terminacionCumplida();
        await cobrar(pagada.id);

        await arrancarYEsperarPrimeraRevision(interruptor);

        expect(await abierta(anulada)).toMatchObject({ id: suscripcionId, terminaEl: null });
        const suscripcion = await abierta(pagada.id);
        expect(suscripcion.id).toBe(pagada.suscripcionId);
        expect(suscripcion.terminaEl).toBe(suscripcion.periodoPendienteDesde);
      });

      it('cierra también la de una empresa suspendida a mano, sin reactivarla', async function () {
        const { id } = await terminacionCumplida();
        await cambiarEstado(id, 'suspender', 0).expect(200);
        await arrancarYEsperarPrimeraRevision(interruptor);
        expect(await empresa(id)).toMatchObject({
          estadoOperativo: 'suspendida',
          suspendidaPorImpago: false,
          situacionSuscripcion: 'sin_suscripcion',
        });
        await cambiarEstado(id, 'reactivar', 1).expect(200);
        await arrancarYEsperarPrimeraRevision(interruptor);
        expect((await empresa(id)).estadoOperativo).toBe('activa');
      });
    });

    it('la revisión de impago no cierra terminaciones de empresas sin vencer, y a una vencida la cierra sin suspenderla', async function () {
      const enGracia = await terminacionCumplida();
      const vencida = await contratar(await dia(-8));
      await pedirTerminacionSinCerrar((await abierta(vencida)).id);
      await revisar();
      expect((await abierta(enGracia.id)).id).toBe(enGracia.suscripcionId);
      expect(await empresa(vencida)).toMatchObject({
        estadoOperativo: 'activa',
        situacionSuscripcion: 'sin_suscripcion',
      });
      expect(await cerrarTerminaciones()).toBeGreaterThanOrEqual(1);
      expect((await empresa(enGracia.id)).situacionSuscripcion).toBe('sin_suscripcion');
    });

    it('las dos revisiones y una anulación tardía simultáneas solo cierran la suscripción', async function () {
      const { id, suscripcionId } = await terminacionCumplida();
      const [, , anulacion] = await Promise.all([
        cerrarTerminaciones(),
        revisar(),
        anularTerminacion(id, { suscripcionId }),
      ]);
      expect(anulacion.status).toBe(409);
      expect(await empresa(id)).toMatchObject({
        estadoOperativo: 'activa',
        situacionSuscripcion: 'sin_suscripcion',
      });
      expect((await historial(id))[0].terminaciones).toEqual([
        expect.objectContaining({ anuladaEn: null }),
      ]);
      expect(await eventos(id)).toEqual([]);
    });

    it('sin nada pagado por delante cierra en el acto, y se puede contratar de nuevo', async function () {
      const contratadaEl = await dia(-5);
      const id = await contratar(contratadaEl);
      const { id: suscripcionId } = await abierta(id);
      expect((await terminar(id, { suscripcionId }).expect(200)).body).toEqual({
        id,
        suscripcionId,
        cierraEl: contratadaEl,
        cerrada: true,
      });
      await terminar(id, { suscripcionId }).expect(409);
      expect((await empresa(id)).estadoOperativo).toBe('activa');
      await plataforma('get', `empresas/${id}/cobros/periodo?fechaPago=${contratadaEl}`).expect(
        409,
      );
      await plataforma('post', `empresas/${id}/suscripcion`, {
        planId: planes[0],
        contratadaEl: await dia(0),
        precioEsperado: PRECIO,
      }).expect(200);
      expect((await historial(id))[0].cobros).toEqual([]);
    });

    it('la terminación se anula con motivo y queda auditada; un pago nuevo mueve el cierre', async function () {
      const id = await contratar(await dia(0));
      await cobrar(id);
      const { id: suscripcionId } = await abierta(id);
      expect((await anularTerminacion(id, { suscripcionId }).expect(409)).body).toMatchObject({
        message: MENSAJE_SIN_TERMINACION,
      });
      await terminar(id, { suscripcionId }).expect(200);
      await anularTerminacion(id, { suscripcionId, motivo: ' ' }).expect(400);
      await cobrar(id);
      const suscripcion = await abierta(id);
      expect(suscripcion.terminaEl).toBe(suscripcion.periodoPendienteDesde);
      expect((await anularTerminacion(id, { suscripcionId }).expect(200)).body).toEqual({
        id,
        suscripcionId,
      });
      expect((await abierta(id)).terminaEl).toBeNull();
      expect((await historial(id))[0].terminaciones[0]).toMatchObject({
        anuladaPor: 'Operador cobros',
        motivoAnulacion: 'Se queda',
      });
      await terminar(id, { suscripcionId }).expect(200);
      expect((await historial(id))[0].terminaciones).toHaveLength(2);
      for (const sentencia of [
        `UPDATE terminaciones_suscripcion SET motivo = 'x' WHERE suscripcion_id = ${suscripcionId}`,
        `DELETE FROM terminaciones_suscripcion WHERE suscripcion_id = ${suscripcionId}`,
        'TRUNCATE terminaciones_suscripcion',
      ]) {
        expect(await codigoDeError(poolPropietario().query(sentencia))).toBe(CHEQUEO);
      }
    });

    it('anular el pago con una terminación pendiente la cierra en vez de suspender', async function () {
      const id = await contratar(await dia(-8));
      const cobro = await cobrar(id);
      const { id: suscripcionId } = await abierta(id);
      await terminar(id, { suscripcionId }).expect(200);
      expect((await anular(id, cobro.id)).body).toMatchObject({ empresaSuspendida: false });
      expect(await empresa(id)).toMatchObject({
        estadoOperativo: 'activa',
        situacionSuscripcion: 'sin_suscripcion',
      });
    });

    it('los saldos son explícitos, solo de suscripciones cerradas, y no cambian nada más', async function () {
      const id = await contratar(await dia(-5));
      const { id: suscripcionId } = await abierta(id);
      const ruta = `empresas/${id}/suscripciones/${suscripcionId}/saldos`;
      const sinCerrar = await plataforma('post', ruta, saldo()).expect(409);
      expect(sinCerrar.body).toMatchObject({ message: MENSAJE_SALDO_ABIERTA });
      await terminar(id, { suscripcionId }).expect(200);
      const antes = await empresa(id);
      for (const cambios of [
        { sentido: 'otro' },
        { montoCop: 0 },
        { montoCop: -1 },
        { montoCop: 1.001 },
        { motivo: ' ' },
        { claveIdempotencia: 'corta' },
        { aplicado: true },
      ]) {
        await plataforma('post', ruta, saldo(cambios)).expect(400);
      }
      const datos = saldo();
      const creado = (await plataforma('post', ruta, datos).expect(200)).body as { id: number };
      expect((await plataforma('post', ruta, datos).expect(200)).body).toEqual({
        id: creado.id,
        repetido: true,
      });
      await plataforma('post', ruta, { ...datos, montoCop: 1 }).expect(409);
      const ajena = await nuevaEmpresa();
      await plataforma(
        'post',
        `empresas/${ajena}/suscripciones/${suscripcionId}/saldos`,
        saldo(),
      ).expect(404);
      await plataforma('post', `empresas/${ajena}/saldos/${creado.id}/anulacion`, {
        motivo: 'Ajeno',
      }).expect(404);
      const liquidacion = `empresas/${id}/saldos/${creado.id}/liquidacion`;
      await plataforma('post', `empresas/${ajena}/saldos/${creado.id}/liquidacion`, {
        motivo: 'Ajeno',
      }).expect(404);
      await plataforma('post', liquidacion, { motivo: ' ' }).expect(400);
      expect(
        (await plataforma('post', liquidacion, { motivo: ' Devuelto ' }).expect(200)).body,
      ).toEqual({ id: creado.id, liquidado: true });
      expect((await plataforma('post', liquidacion, { motivo: 'Otra' }).expect(200)).body).toEqual({
        id: creado.id,
        liquidado: false,
      });
      const anulacion = `empresas/${id}/saldos/${creado.id}/anulacion`;
      expect((await plataforma('post', anulacion, { motivo: ' Error ' }).expect(200)).body).toEqual(
        { id: creado.id, anulado: true },
      );
      expect((await plataforma('post', anulacion, { motivo: 'Otra' }).expect(200)).body).toEqual({
        id: creado.id,
        anulado: false,
      });
      expect((await historial(id))[0].saldos).toEqual([
        {
          id: creado.id,
          sentido: 'a_favor',
          montoCop: 250.5,
          motivo: 'Días pagados sin usar',
          registradoPor: 'Operador cobros',
          registradoEn: expect.any(String) as string,
          anuladoPor: 'Operador cobros',
          anuladoEn: expect.any(String) as string,
          motivoAnulacion: 'Error',
          liquidadoPor: 'Operador cobros',
          liquidadoEn: expect.any(String) as string,
          motivoLiquidacion: 'Devuelto',
        },
      ]);
      expect((await historial(id))[0].cobros).toEqual([]);
      expect(await empresa(id)).toEqual(antes);
      const anulado = (await plataforma('post', ruta, saldo()).expect(200)).body as { id: number };
      await plataforma('post', `empresas/${id}/saldos/${anulado.id}/anulacion`, {
        motivo: 'Error',
      }).expect(200);
      expect(
        (
          await plataforma('post', `empresas/${id}/saldos/${anulado.id}/liquidacion`, {
            motivo: 'Tarde',
          }).expect(409)
        ).body,
      ).toMatchObject({ message: MENSAJE_SALDO_ANULADO });
      for (const sentencia of [
        `UPDATE saldos_suscripcion SET monto_cop = 1 WHERE id = ${creado.id}`,
        `UPDATE saldos_suscripcion SET liquidado_en = NULL, liquidado_por = NULL, motivo_liquidacion = NULL
         WHERE id = ${creado.id}`,
        `DELETE FROM saldos_suscripcion WHERE id = ${creado.id}`,
        'TRUNCATE saldos_suscripcion',
      ]) {
        expect(await codigoDeError(poolPropietario().query(sentencia))).toBe(CHEQUEO);
      }
    });
  });

  describe('suspensión por impago', function () {
    it('suspende solo las vencidas, con origen y causa, y el pago la reactiva', async function () {
      const vencida = await contratar(await dia(-8));
      const enGracia = await contratar(await dia(-7));
      const sinSuscripcion = await nuevaEmpresa();
      await revisar();
      expect(await empresa(vencida)).toMatchObject({
        estadoOperativo: 'suspendida',
        versionEstado: 1,
        suspendidaPorImpago: true,
      });
      for (const id of [enGracia, sinSuscripcion, 1]) {
        expect((await empresa(id)).estadoOperativo).toBe('activa');
      }
      const suscripcion = (await abierta(vencida)).id;
      const suspension = {
        accion: 'suspendida',
        origen: 'sistema',
        causa: 'impago',
        operador: null,
        suscripcion,
        cobro: null,
        motivo: 'Suspensión automática por impago',
      };
      expect(await eventos(vencida)).toEqual([suspension]);
      await revisar();
      expect(await eventos(vencida)).toHaveLength(1);
      const cobro = await cobrar(vencida);
      expect(cobro.empresaReactivada).toBe(true);
      expect(await empresa(vencida)).toMatchObject({
        estadoOperativo: 'activa',
        suspendidaPorImpago: false,
      });
      expect((await eventos(vencida))[1]).toEqual({
        accion: 'reactivada',
        origen: 'sistema',
        causa: 'pago',
        operador: null,
        suscripcion,
        cobro: cobro.id,
        motivo: 'Reactivación automática por pago',
      });
    });

    it('un pago nunca reactiva una suspensión manual, ni aunque estuviera vencida', async function () {
      const id = await contratar(await dia(-8));
      await cambiarEstado(id, 'suspender', 0).expect(200);
      await revisar();
      expect(await eventos(id)).toHaveLength(1);
      expect(await cobrar(id)).toMatchObject({ empresaReactivada: false });
      expect(await empresa(id)).toMatchObject({
        estadoOperativo: 'suspendida',
        suspendidaPorImpago: false,
      });
      expect((await eventos(id))[0]).toMatchObject({
        origen: 'operador',
        causa: null,
        operador: administrador.id,
      });
      await cambiarEstado(id, 'reactivar', 1).expect(200);
    });

    it('después de una suspensión por impago ya resuelta, la manual manda', async function () {
      const id = await contratar(await dia(-8));
      await revisar();
      await cobrar(id);
      await cambiarEstado(id, 'suspender', 2).expect(200);
      expect(await cobrar(id)).toMatchObject({ empresaReactivada: false });
      expect((await empresa(id)).estadoOperativo).toBe('suspendida');
    });

    it('con la empresa suspendida, un pago inicia un periodo nuevo hoy y no cobra lo anterior', async function () {
      const id = await contratar(await dia(-8, -2));
      await revisar();
      const hoy = await dia(0);
      expect(await periodoDe(id, hoy)).toMatchObject({ periodoDesde: hoy, cicloNuevo: true });
      const anterior = await abierta(id);
      await plataforma('post', `empresas/${id}/cobros`, {
        ...(await datosDeCobro(id)),
        periodoDesde: anterior.periodoPendienteDesde,
      }).expect(409);
      expect(await cobrar(id)).toMatchObject({ empresaReactivada: true });
      expect((await historial(id))[0].cobros).toEqual([
        expect.objectContaining({ periodoDesde: hoy }),
      ]);
      expect(await abierta(id)).toMatchObject({
        estadoComercial: 'al_dia',
        periodoPendienteDesde: await dia(0, 1),
      });
      await revisar();
      expect((await empresa(id)).estadoOperativo).toBe('activa');
    });

    it('un pago hecho antes de la suspensión cubre el periodo que se debía', async function () {
      const contratadaEl = await dia(-8);
      const id = await contratar(contratadaEl);
      await revisar();
      expect(await periodoDe(id, await dia(-2))).toMatchObject({
        periodoDesde: contratadaEl,
        cicloNuevo: false,
      });
      expect(await cobrar(id, -2)).toMatchObject({ empresaReactivada: true });
    });

    it('anular el pago que inició el periodo nuevo vuelve al ciclo anterior y suspende', async function () {
      const contratadaEl = await dia(-8);
      const id = await contratar(contratadaEl);
      await revisar();
      const cobro = await cobrar(id);
      expect((await anular(id, cobro.id)).body).toMatchObject({ empresaSuspendida: true });
      expect(await abierta(id)).toMatchObject({
        estadoComercial: 'vencida',
        periodoPendienteDesde: contratadaEl,
      });
      expect(await cobrar(id)).toMatchObject({ empresaReactivada: true });
    });

    it('tras una suspensión manual que pasó la gracia, el periodo nuevo empieza al reactivar', async function () {
      const id = await contratar(await dia(-25));
      await cambiarEstado(id, 'suspender', 0).expect(200);
      await cambiarEstado(id, 'reactivar', 1).expect(200);
      await fecharEvento(id, 1, -20);
      await fecharEvento(id, 2, -1);
      const reactivada = await dia(-1);
      expect(await periodoDe(id, await dia(0))).toMatchObject({
        periodoDesde: reactivada,
        cicloNuevo: true,
      });
      const { rows } = await poolPropietario().query<{ siguiente: string }>(
        "SELECT ($1::date + interval '1 month')::date::text AS siguiente",
        [reactivada],
      );
      await cobrar(id);
      expect(await abierta(id)).toMatchObject({
        estadoComercial: 'al_dia',
        periodoPendienteDesde: rows[0].siguiente,
      });
    });

    it('una suspensión manual que terminó dentro de la gracia no perdona el periodo', async function () {
      const contratadaEl = await dia(-9);
      const id = await contratar(contratadaEl);
      await cambiarEstado(id, 'suspender', 0).expect(200);
      await cambiarEstado(id, 'reactivar', 1).expect(200);
      await fecharEvento(id, 1, -8);
      await fecharEvento(id, 2, -5);
      expect(await periodoDe(id, await dia(0))).toMatchObject({
        periodoDesde: contratadaEl,
        cicloNuevo: false,
      });
    });

    it('al cambiar de plan suspendida por impago, solo el pago la reactiva', async function () {
      const id = await contratar(await dia(-8));
      await revisar();
      await plataforma('post', `empresas/${id}/suscripcion/reemplazo`, {
        suscripcionId: (await abierta(id)).id,
        planId: planes[1],
        contratadaEl: await dia(0),
        precioEsperado: PRECIO,
        motivo: 'Cambio de plan',
      }).expect(200);
      expect((await empresa(id)).estadoOperativo).toBe('suspendida');
      await cambiarEstado(id, 'reactivar', 1).expect(409);
      expect(await cobrar(id)).toMatchObject({ empresaReactivada: true });
    });

    it('pasar una suspensión por impago a manual exige motivo, queda auditada y ningún pago la reactiva', async function () {
      const id = await contratar(await dia(-8));
      expect((await cambiarEstado(id, 'suspension-manual', 0).expect(409)).body).toMatchObject({
        message: MENSAJE_SUSPENSION_NO_AUTOMATICA,
      });
      await revisar();
      const ruta = `empresas/${id}/suspension-manual`;
      const solicitud = {
        motivo: ' Se revisa el contrato ',
        versionEsperada: 1,
        claveIdempotencia: randomUUID(),
      };
      const { sesion } = await operador(['plataforma.empresas.ver', SUSCRIPCION]);
      await plataforma('post', ruta, solicitud, sesion).expect(403);
      await plataforma('post', ruta, { ...solicitud, motivo: ' ' }).expect(400);
      await cambiarEstado(id, 'suspension-manual', 0).expect(409);
      const respuesta = { id, estadoOperativo: 'suspendida', versionEstado: 2 };
      expect((await plataforma('post', ruta, solicitud).expect(200)).body).toEqual({
        ...respuesta,
        repetido: false,
      });
      expect((await plataforma('post', ruta, solicitud).expect(200)).body).toEqual({
        ...respuesta,
        repetido: true,
      });
      await plataforma('post', ruta, { ...solicitud, motivo: 'Otro' }).expect(409);
      await cambiarEstado(id, 'suspension-manual', 2).expect(409);
      expect((await eventos(id))[1]).toEqual({
        accion: 'convertida_manual',
        origen: 'operador',
        causa: null,
        operador: administrador.id,
        suscripcion: null,
        cobro: null,
        motivo: 'Se revisa el contrato',
      });
      expect(await empresa(id)).toMatchObject({ suspendidaPorImpago: false });
      expect(await cobrar(id)).toMatchObject({ empresaReactivada: false });
      await revisar();
      expect((await empresa(id)).estadoOperativo).toBe('suspendida');
      await cambiarEstado(id, 'reactivar', 2).expect(200);
      expect((await empresa(id)).estadoOperativo).toBe('activa');
    });

    it('una suspensión manual no pausa ni extiende el periodo ya pagado', async function () {
      const id = await contratar(await dia(-3));
      await cobrar(id);
      const antes = await abierta(id);
      await cambiarEstado(id, 'suspender', 0).expect(200);
      await fecharEvento(id, 1, -2);
      await cambiarEstado(id, 'reactivar', 1).expect(200);
      expect(await abierta(id)).toEqual(antes);
      expect(await periodoDe(id, await dia(0))).toMatchObject({
        periodoDesde: antes.periodoPendienteDesde,
        cicloNuevo: false,
      });
    });

    it('terminada la suscripción, una suspendida por impago se puede reactivar a mano', async function () {
      const id = await contratar(await dia(-8));
      await revisar();
      const { id: suscripcionId } = await abierta(id);
      await terminar(id, { suscripcionId }).expect(200);
      expect((await empresa(id)).estadoOperativo).toBe('suspendida');
      await cambiarEstado(id, 'reactivar', 1).expect(200);
      await revisar();
      expect((await empresa(id)).estadoOperativo).toBe('activa');
    });

    it('no se reactiva a mano mientras siga vencida', async function () {
      const id = await contratar(await dia(-8));
      await revisar();
      const respuesta = await cambiarEstado(id, 'reactivar', 1).expect(409);
      expect(respuesta.body).toMatchObject({ message: MENSAJE_REACTIVACION_IMPAGO });
      expect(await eventos(id)).toHaveLength(1);
    });

    it('la gracia cuenta desde el vencimiento real, no desde que se registró la suscripción', async function () {
      const id = await contratar(await dia(-60));
      const enGracia = await contratar(await dia(-7));
      await revisar();
      expect(await empresa(id)).toMatchObject({
        estadoOperativo: 'suspendida',
        suscripcion: { estadoComercial: 'vencida' },
      });
      expect((await empresa(enGracia)).estadoOperativo).toBe('activa');
    });

    it('anular el pago la suspende de inmediato si queda vencida, sin esperar la revisión', async function () {
      const id = await contratar(await dia(-8));
      const cobro = await cobrar(id);
      expect((await empresa(id)).estadoOperativo).toBe('activa');
      expect((await anular(id, cobro.id)).body).toEqual({
        id: cobro.id,
        anulado: true,
        empresaSuspendida: true,
      });
      expect(await empresa(id)).toMatchObject({
        suspendidaPorImpago: true,
        suscripcion: { estadoComercial: 'vencida' },
      });
      expect(await eventos(id)).toEqual([
        expect.objectContaining({ origen: 'sistema', causa: 'impago', operador: null }),
      ]);
      expect((await anular(id, cobro.id)).body).toMatchObject({ empresaSuspendida: false });
      expect(await eventos(id)).toHaveLength(1);
    });

    it('anular el pago no cambia una suspensión manual ni una empresa en gracia', async function () {
      const manual = await contratar(await dia(-8));
      const pagoManual = await cobrar(manual);
      await cambiarEstado(manual, 'suspender', 0).expect(200);
      expect((await anular(manual, pagoManual.id)).body).toMatchObject({
        empresaSuspendida: false,
      });
      expect(await empresa(manual)).toMatchObject({ suspendidaPorImpago: false, versionEstado: 1 });
      const enGracia = await contratar(await dia(-7));
      const pago = await cobrar(enGracia);
      expect((await anular(enGracia, pago.id)).body).toMatchObject({ empresaSuspendida: false });
      expect(await empresa(enGracia)).toMatchObject({
        estadoOperativo: 'activa',
        suscripcion: { estadoComercial: 'en_gracia' },
      });
    });

    it('dos revisiones y un cobro simultáneos dejan un solo resultado coherente', async function () {
      const id = await contratar(await dia(-8));
      const cobro = await datosDeCobro(id, {}, -1);
      const plataformaBase = new pg.Pool({
        connectionString: process.env.DATABASE_URL_PLATAFORMA,
      });
      try {
        await Promise.all([
          plataformaBase.query('SELECT suspender_empresas_por_impago()'),
          plataformaBase.query('SELECT suspender_empresas_por_impago()'),
          plataforma('post', `empresas/${id}/cobros`, cobro).expect(200),
        ]);
      } finally {
        await plataformaBase.end();
      }
      expect((await empresa(id)).estadoOperativo).toBe('activa');
      expect([0, 2]).toContain((await eventos(id)).length);
    });

    it('la base rechaza un evento del sistema sin causa, o de operador sin operador', async function () {
      const id = await contratar(await dia(0));
      for (const [origen, causa, quien] of [
        ['sistema', null, null],
        ['sistema', 'impago', administrador.id],
        ['operador', null, null],
        ['operador', 'impago', administrador.id],
        ['otro', null, administrador.id],
      ]) {
        expect(
          await codigoDeError(
            poolPropietario().query(
              `INSERT INTO eventos_estado_empresa (empresa_id, operador_id, origen, causa, suscripcion_id,
                 accion, motivo, estado_anterior, estado_nuevo, version, clave_idempotencia)
               VALUES ($1, $2, $3, $4, CASE WHEN $3 = 'sistema' THEN $5::int END, 'suspendida', 'x',
                 'activa', 'suspendida', 1, $6)`,
              [id, quien, origen, causa, (await abierta(id)).id, randomUUID()],
            ),
          ),
        ).toBe(CHEQUEO);
      }
    });
  });

  describe('avisos al Administrador', function () {
    function correoNuevo(): string {
      return `aviso.${randomBytes(6).toString('hex')}@prueba.test`;
    }

    function programar(): Promise<void> {
      return app.get(SuscripcionesPlataformaRepository).programarAvisos();
    }

    async function avisos(id: number): Promise<{ tipo: string; estado: string }[]> {
      return (await historial(id)).flatMap(function (suscripcion) {
        return suscripcion.avisos.map(function ({ tipo, estado }) {
          return { tipo, estado };
        });
      });
    }

    function recibidos(correo: string) {
      return app
        .get<BuzonLocalCorreo>(CORREO_TRANSACCIONAL)
        .mensajes()
        .filter(function (mensaje) {
          return mensaje.destinatario === correo;
        });
    }

    it.each([
      [0, 'vencimiento'],
      [-1, 'inicio_gracia'],
      [-7, 'fin_gracia'],
    ])('a los %i días deja un solo aviso de %s y lo envía', async function (dias, tipo) {
      const id = await contratar(await dia(dias));
      const correo = correoNuevo();
      await usuario(id, 'dueno', true, correo);
      await usuario(id, 'dueno', false, correoNuevo());
      await usuario(id, 'empleado', true, correoNuevo());
      await usuario(id, 'cliente', true, correoNuevo());
      await programar();
      await programar();
      expect(await avisos(id)).toEqual([{ tipo, estado: 'pendiente' }]);
      await app.get(AvisosSuscripcionService).procesar();
      expect(await avisos(id)).toEqual([{ tipo, estado: 'enviado' }]);
      await programar();
      await app.get(AvisosSuscripcionService).procesar();
      const mensajes = recibidos(correo);
      expect(mensajes).toHaveLength(1);
      expect(mensajes[0].texto).toContain(MARCA);
    });

    it('avisa la suspensión y la confirmación del pago, y descarta lo que dejó de ser cierto', async function () {
      const id = await contratar(await dia(-8));
      const correo = correoNuevo();
      await usuario(id, 'dueno', true, correo);
      await programar();
      expect(await avisos(id)).toEqual([]);
      await revisar();
      expect(await avisos(id)).toEqual([{ tipo: 'suspension', estado: 'pendiente' }]);
      const cobro = await cobrar(id);
      await app.get(AvisosSuscripcionService).procesar();
      expect(await avisos(id)).toEqual([
        { tipo: 'pago_confirmado', estado: 'enviado' },
        { tipo: 'suspension', estado: 'descartado' },
      ]);
      await anular(id, cobro.id);
      await app.get(AvisosSuscripcionService).procesar();
      expect((await avisos(id))[0]).toEqual({ tipo: 'suspension', estado: 'enviado' });
      expect(
        recibidos(correo).map(function (mensaje) {
          return mensaje.asunto;
        }),
      ).toEqual([
        expect.stringContaining('Se registró el pago'),
        expect.stringContaining('se suspendió por falta de pago'),
      ]);
    });

    it('sin correo verificado espera, y un intento sin respuesta queda incierto sin repetirse', async function () {
      const id = await contratar(await dia(0));
      const cuenta = await usuario(id, 'dueno');
      await programar();
      const repositorio = app.get(AvisosSuscripcionRepository);
      await app.get(AvisosSuscripcionService).procesar();
      expect(await avisos(id)).toEqual([{ tipo: 'vencimiento', estado: 'pendiente' }]);
      const correo = correoNuevo();
      await clientePropietario().usuario.update({
        where: { id: cuenta.id },
        data: { correo },
      });
      await verificarCorreo(cuenta.id);
      const tomados = await Promise.all([repositorio.tomar([60]), repositorio.tomar([60])]);
      expect(
        tomados
          .map(function (aviso) {
            return aviso?.correo;
          })
          .sort(),
      ).toEqual([correo, undefined]);
      expect(await avisos(id)).toEqual([{ tipo: 'vencimiento', estado: 'en_curso' }]);
      await poolPropietario().query(
        `UPDATE avisos_suscripcion SET proximo_intento_en = now() - interval '1 second' WHERE empresa_id = $1`,
        [id],
      );
      await app.get(AvisosSuscripcionService).procesar();
      expect(await avisos(id)).toEqual([{ tipo: 'vencimiento', estado: 'incierto' }]);
      expect(recibidos(correo)).toEqual([]);
      for (const sentencia of [
        `UPDATE avisos_suscripcion SET estado = 'pendiente', resuelto_en = NULL WHERE empresa_id = ${id}`,
        `DELETE FROM avisos_suscripcion WHERE empresa_id = ${id}`,
      ]) {
        expect(await codigoDeError(poolPropietario().query(sentencia))).toBe(CHEQUEO);
      }
    });

    it('la base rechaza un aviso para una cuenta de otra empresa', async function () {
      const id = await contratar(await dia(0));
      const ajena = await usuario(await nuevaEmpresa(), 'dueno');
      const suscripcion = await abierta(id);
      expect(
        await codigoDeError(
          poolPropietario().query(
            `INSERT INTO avisos_suscripcion (empresa_id, usuario_id, suscripcion_id, tipo, periodo_desde)
             VALUES ($1, $2, $3, 'vencimiento', '2026-12-01')`,
            [id, ajena.id, suscripcion.id],
          ),
        ),
      ).toBe('23503');
    });

    it('un rechazo vuelve a la cola después de su espera o queda sin entregar', async function () {
      const id = await contratar(await dia(0));
      await usuario(id, 'dueno', true, correoNuevo());
      await programar();
      const repositorio = app.get(AvisosSuscripcionRepository);
      const primero = await repositorio.tomar([60]);
      await repositorio.resolver(primero!, 'rechazado', 3600);
      expect(await avisos(id)).toEqual([{ tipo: 'vencimiento', estado: 'pendiente' }]);
      expect(await repositorio.tomar([60])).toBeNull();
      await poolPropietario().query(
        'UPDATE avisos_suscripcion SET proximo_intento_en = now() WHERE empresa_id = $1',
        [id],
      );
      const segundo = await repositorio.tomar([60]);
      expect(segundo).toMatchObject({ id: primero!.id, intento: 2 });
      await repositorio.resolver(primero!, 'enviado', null);
      expect(await avisos(id)).toEqual([{ tipo: 'vencimiento', estado: 'en_curso' }]);
      await repositorio.resolver(segundo!, 'rechazado', null);
      expect(await avisos(id)).toEqual([{ tipo: 'vencimiento', estado: 'no_entregado' }]);
    });
  });

  describe('aviso en el panel de la empresa', function () {
    async function panel(id: number, telefono: string, estado = 200): Promise<object> {
      const pedir = await comoEmpresa(id, await entrar(id, telefono));
      return (await pedir('get', '/seguridad/aviso-suscripcion').expect(estado)).body as object;
    }

    it.each([
      [0, 'vencimiento'],
      [-1, 'inicio_gracia'],
      [-7, 'fin_gracia'],
    ])('a los %i días del vencimiento muestra %s al Administrador', async function (dias, tipo) {
      const id = await contratar(await dia(dias));
      const dueno = await usuario(id, 'dueno');
      expect(await panel(id, dueno.telefono)).toEqual({
        aviso: { tipo, periodoDesde: await dia(dias), graciaHasta: await dia(dias + 7) },
      });
    });

    it('muestra la suspensión por impago, no la manual, y nada al día ni al terminar', async function () {
      const id = await contratar(await dia(-8));
      const dueno = await usuario(id, 'dueno');
      await revisar();
      const token = await entrar(id, dueno.telefono);
      const pedir = await comoEmpresa(id, token);
      async function aviso() {
        return (await pedir('get', '/seguridad/aviso-suscripcion').expect(200)).body as object;
      }
      expect(await aviso()).toMatchObject({ aviso: { tipo: 'suspension' } });
      await cambiarEstado(id, 'suspension-manual', 1).expect(200);
      expect(await aviso()).toEqual({ aviso: null });
      await cambiarEstado(id, 'reactivar', 2).expect(200);
      expect(await aviso()).toMatchObject({ aviso: { tipo: 'fin_gracia' } });
      await cobrar(id);
      expect(await aviso()).toEqual({ aviso: null });
    });

    it('solo el Administrador lo consulta, y nunca ve el de otra empresa', async function () {
      const id = await contratar(await dia(-1));
      const ajena = await nuevaEmpresa();
      const empleado = await usuario(id, 'empleado');
      const otro = await usuario(ajena, 'dueno');
      await panel(id, empleado.telefono, 403);
      expect(await panel(ajena, otro.telefono)).toEqual({ aviso: null });
    });
  });

  describe('prueba del correo', function () {
    it('sin una prueba confirmada no se contrata, se reemplaza ni se cobra', async function () {
      const id = await contratar(await dia(-3));
      const cobro = await datosDeCobro(id);
      const contrato = { planId: planes[0], contratadaEl: await dia(0), precioEsperado: PRECIO };
      await borrarPruebasCorreoE2e();
      try {
        for (const [ruta, cuerpo] of [
          [`empresas/${await nuevaEmpresa()}/suscripcion`, contrato],
          [
            `empresas/${id}/suscripcion/reemplazo`,
            { ...contrato, suscripcionId: cobro.suscripcionId, motivo: 'Cambio' },
          ],
          [`empresas/${id}/cobros`, cobro],
        ] as const) {
          expect((await plataforma('post', ruta, cuerpo).expect(409)).body).toMatchObject({
            codigo: 'correo_sin_probar',
            message: MENSAJE_CORREO_SIN_PROBAR,
          });
        }
        expect((await historial(id))[0]).toMatchObject({ cerradaEn: null, cobros: [] });
        expect((await plataforma('get', 'correo-cobros').expect(200)).body).toEqual({
          canalConfigurado: true,
          reintentosConfigurados: true,
          confirmadaEn: null,
          confirmadaPor: null,
          habilitado: false,
        });
        await plataforma('post', 'correo-cobros/prueba').expect(200);
        const { rows } = await poolPropietario().query<{ correo: string }>(
          'SELECT correo FROM operadores_plataforma WHERE id = $1',
          [administrador.id],
        );
        const mensaje = app
          .get<BuzonLocalCorreo>(CORREO_TRANSACCIONAL)
          .mensajes()
          .filter(function ({ destinatario }) {
            return destinatario === rows[0].correo;
          })
          .at(-1);
        const codigo = /[0-9A-F]{12}/.exec(mensaje!.texto)![0];
        const guardado = await poolPropietario().query(
          'SELECT codigo_hash FROM pruebas_correo_cobros WHERE codigo_hash = $1',
          [codigo],
        );
        expect(guardado.rows).toEqual([]);
        const ruta = 'correo-cobros/prueba/confirmacion';
        await plataforma('post', ruta, { codigo: 'corto' }).expect(400);
        expect(
          (await plataforma('post', ruta, { codigo: '000000000000' }).expect(400)).body,
        ).toMatchObject({ message: MENSAJE_CODIGO_PRUEBA });
        const otro = await operador([SUSCRIPCION]);
        await plataforma('post', ruta, { codigo }, otro.sesion).expect(400);
        const estado = (
          await plataforma('post', ruta, { codigo: codigo.toLowerCase() }).expect(200)
        ).body as EstadoCorreoCobros;
        expect(estado).toMatchObject({ habilitado: true, confirmadaPor: 'Operador cobros' });
        await plataforma('post', ruta, { codigo }).expect(400);
        await plataforma('post', `empresas/${id}/cobros`, cobro).expect(200);
      } finally {
        await confirmarPruebaCorreoE2e(administrador.id);
      }
    });

    it('un código vencido no confirma, y terminar o suspender no dependen de la prueba', async function () {
      const codigo = createHash('sha256').update('A1B2C3D4E5F6').digest('hex');
      const id = await contratar(await dia(-3));
      await borrarPruebasCorreoE2e();
      try {
        await poolPropietario().query(
          `INSERT INTO pruebas_correo_cobros (ambito_hash, operador_id, codigo_hash, solicitada_en, vence_en)
           VALUES ($1, $2, $3, now() - interval '11 minutes', now() - interval '1 minute')`,
          [ambitoDePlazo(AMBITO_BUZON_LOCAL).huella, administrador.id, codigo],
        );
        await plataforma('post', 'correo-cobros/prueba/confirmacion', {
          codigo: 'A1B2C3D4E5F6',
        }).expect(400);
        await terminar(id, { suscripcionId: (await abierta(id)).id }).expect(200);
        await cambiarEstado(id, 'suspender', 0).expect(200);
      } finally {
        await confirmarPruebaCorreoE2e(administrador.id);
      }
    });
  });

  describe('límites del plan', function () {
    it('los límites contratados no cambian al editar el plan', async function () {
      const { rows } = await poolPropietario().query<{ id: number }>(
        `INSERT INTO planes (nombre, precio_mensual_cop, limite_usuarios, limite_productos_activos,
                             limite_almacenamiento_bytes, actualizado_en)
         VALUES ($1, $2, 1, 5, 3000, now()) RETURNING id`,
        [`${MARCA} con límites`, PRECIO],
      );
      planes.push(rows[0].id);
      const id = await contratar(await dia(0), planes.length - 1);
      await poolPropietario().query(
        `UPDATE planes SET limite_usuarios = 50, limite_productos_activos = 60,
           limite_almacenamiento_bytes = 70 WHERE id = $1`,
        [rows[0].id],
      );
      const contratados = {
        limiteUsuarios: 1,
        limiteProductosActivos: 5,
        limiteAlmacenamientoBytes: 3000,
      };
      expect(await abierta(id)).toMatchObject(contratados);
      expect((await historial(id))[0]).toMatchObject(contratados);
      await usuario(id, 'dueno');
      await expect(usuario(id, 'empleado')).rejects.toThrow(/limite_del_plan_usuarios/);
    });

    it('sin suscripción no hay límites', async function () {
      const id = await nuevaEmpresa();
      for (let numero = 0; numero < 4; numero += 1) {
        await usuario(id, 'empacador');
      }
      expect(await clientePropietario().usuario.count({ where: { empresaId: id } })).toBe(4);
    });

    it('usuarios: rechaza activar e invitar al llegar al límite y deja administrar los existentes', async function () {
      const id = await contratar(await dia(0));
      const dueno = await usuario(id, 'dueno');
      const empleado = await usuario(id, 'empleado');
      const inactivo = await usuario(id, 'empleado', false);
      await usuario(id, 'cliente');
      const pedir = await comoEmpresa(id, await entrar(id, dueno.telefono));
      const limite = {
        statusCode: 409,
        codigo: CODIGO_LIMITE_PLAN,
        recurso: 'usuarios',
        message: MENSAJES_LIMITE_PLAN.usuarios,
      };
      const activacion = await pedir('patch', `/seguridad/empleados/${inactivo.id}`)
        .send({ activo: true })
        .expect(409);
      expect(activacion.body).toMatchObject(limite);
      const respuestas = [];
      for (const correo of ['nuevo.cobros@prueba.test', 'otro.cobros@prueba.test']) {
        respuestas.push(
          await pedir('post', '/seguridad/empleados/invitaciones')
            .send({ nombre: 'Persona nueva', correo })
            .expect(409),
        );
      }
      expect(respuestas[0].body).toMatchObject(limite);
      expect(respuestas[1].body).toEqual(respuestas[0].body);
      await pedir('patch', `/seguridad/empleados/${empleado.id}`)
        .send({ nombre: 'Renombrado' })
        .expect(200);
      await pedir('patch', `/seguridad/empleados/${empleado.id}`)
        .send({ activo: false })
        .expect(200);
      await pedir('patch', `/seguridad/empleados/${inactivo.id}`)
        .send({ activo: true })
        .expect(200);
    });

    it('usuarios: dos activaciones simultáneas no superan el límite', async function () {
      const id = await contratar(await dia(0));
      await usuario(id, 'dueno');
      const pendientes = [
        await usuario(id, 'empleado', false),
        await usuario(id, 'empleado', false),
        await usuario(id, 'empleado', false),
      ];
      const codigos = await Promise.all(
        pendientes.map(function ({ id: usuarioId }) {
          return codigoDeError(
            poolPropietario().query('UPDATE usuarios SET activo = true WHERE id = $1', [usuarioId]),
          );
        }),
      );
      expect(codigos.sort()).toEqual([CHEQUEO, CHEQUEO, undefined]);
    });

    it('productos: rechaza lo nuevo; fotos: mide el tamaño real y no exige el límite', async function () {
      const id = await contratar(await dia(0));
      const encargada = await usuario(id, 'encargada');
      const pedir = await comoEmpresa(id, await entrar(id, encargada.telefono));
      const categoria = await pedir('post', '/inventario/categorias')
        .send({ nombre: 'General' })
        .expect(201);
      function producto(codigo: string) {
        return pedir('post', '/inventario/productos').send({
          codigo,
          nombre: `Producto ${codigo}`,
          categoriaId: (categoria.body as { id: number }).id,
          precio: 1000,
          manejaVariantes: false,
          variantes: [{ costo: 500, stockMinimo: 0 }],
        });
      }
      const primero = (await producto('COB-1').expect(201)).body as ProductoDetalle;
      expect((await producto('COB-2').expect(409)).body).toMatchObject({
        codigo: CODIGO_LIMITE_PLAN,
        recurso: 'productos_activos',
      });
      const ruta = `/inventario/productos/${primero.id}`;
      await pedir('patch', ruta).send({ nombre: 'Editado' }).expect(200);
      await pedir('patch', ruta).send({ activo: false }).expect(200);
      await producto('COB-3').expect(201);
      expect((await pedir('patch', ruta).send({ activo: true }).expect(409)).body).toMatchObject({
        recurso: 'productos_activos',
      });

      async function imagen(tamano: number): Promise<Buffer> {
        const pixeles = randomBytes(tamano * tamano * 3);
        return sharp(pixeles, { raw: { width: tamano, height: tamano, channels: 3 } })
          .png()
          .toBuffer();
      }
      function archivos(): string[] {
        return readdirSync(directorio, { recursive: true })
          .map(String)
          .filter(function (nombre) {
            return nombre.endsWith('.webp');
          });
      }
      const foto = await pedir('post', `${ruta}/fotos`)
        .attach('foto', await imagen(16), 'a.png')
        .expect(201);
      const guardados = archivos();
      expect(guardados).toHaveLength(2);
      const bytes = guardados.reduce(function (suma, nombre) {
        return suma + readFileSync(join(directorio, nombre)).length;
      }, 0);
      const { rows } = await poolPropietario().query<{ bytes: number }>(
        'SELECT bytes FROM producto_fotos WHERE empresa_id = $1',
        [id],
      );
      expect(rows).toEqual([{ bytes }]);
      await pedir('post', `${ruta}/fotos`)
        .attach('foto', await imagen(200), 'b.png')
        .expect(201);
      expect(archivos()).toHaveLength(4);
      const reales = archivos().reduce(function (suma, nombre) {
        return suma + readFileSync(join(directorio, nombre)).length;
      }, 0);
      expect(reales).toBeGreaterThan(3000);
      const medicion = (await medirFotos(clientePropietario(), directorio, false)).find(
        function (fila) {
          return fila.empresaId === id;
        },
      );
      expect(medicion).toMatchObject({
        fotosProductos: 2,
        bytesReales: reales,
        bytesGuardados: reales,
        conDiferencia: 0,
        sinMedir: 0,
      });
      await pedir('delete', `${ruta}/fotos/${(foto.body as { id: number }).id}`).expect(204);
    });

    it('pasar a un plan con límites menores conserva todo y solo impide lo nuevo', async function () {
      const id = await contratar(await dia(0));
      await usuario(id, 'dueno');
      const segundo = await usuario(id, 'empleado');
      await plataforma('post', `empresas/${id}/suscripcion/reemplazo`, {
        suscripcionId: (await abierta(id)).id,
        planId: planes[1],
        contratadaEl: await dia(0),
        precioEsperado: PRECIO,
        motivo: 'Plan menor',
      }).expect(200);
      const prisma = clientePropietario();
      expect(await prisma.usuario.count({ where: { empresaId: id, activo: true } })).toBe(2);
      await prisma.usuario.update({ where: { id: segundo.id }, data: { nombre: 'Sigue' } });
      await prisma.usuario.update({ where: { id: segundo.id }, data: { activo: false } });
      await expect(
        prisma.usuario.update({ where: { id: segundo.id }, data: { activo: true } }),
      ).rejects.toThrow(/limite_del_plan_usuarios/);
    });
  });
});
