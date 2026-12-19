import 'dotenv/config';
import { randomBytes, randomUUID } from 'node:crypto';
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { hash } from 'bcryptjs';
import pg, { type DatabaseError } from 'pg';
import sharp from 'sharp';
import request from 'supertest';
import type {
  EmpresaPlataforma,
  ProductoDetalle,
  ResultadoCobroSuscripcion,
  RespuestaInicioSesion,
  SuscripcionHistorial,
} from '@almacenity/tipos';
import { hashearContrasena } from './../prisma/aprovisionamiento-operadores';
import type { RolDeSemilla } from './../prisma/roles-predeterminados';
import { AppModule } from './../src/app.module';
import { configurarAplicacion } from './../src/comun/configurar-aplicacion';
import { CODIGO_LIMITE_PLAN, MENSAJES_LIMITE_PLAN } from './../src/comun/prisma/limite-plan';
import { NOMBRE_COOKIE_SEGURA } from './../src/plataforma/autenticacion/cookie-sesion';
import { MENSAJE_REACTIVACION_IMPAGO } from './../src/plataforma/empresas/empresas-plataforma.service';
import { codigoTotp, pasoDeTiempo } from './../src/plataforma/mfa/totp';
import {
  MENSAJE_COBRO_CLAVE_EN_USO,
  MENSAJE_COBRO_PARCIAL,
  MENSAJE_COBRO_PERIODO,
  MENSAJE_PRECIO_CAMBIADO,
  MENSAJE_SUSCRIPCION_CAMBIADA,
} from './../src/plataforma/suscripciones/suscripciones-plataforma.service';
import { SuspensionImpagoService } from './../src/plataforma/suscripciones/suspension-impago.service';
import { borrarEmpresasDePrueba } from './borrar-empresa-de-prueba';
import {
  hostDeEmpresa,
  HOST_PLATAFORMA_E2E,
  ORIGEN_PLATAFORMA_E2E,
  registrarSubdominioDePrueba,
} from './dominio-e2e';
import { asignacionDeRol, clientePropietario, poolPropietario } from './propietario';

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

  async function envejecerRegistro(id: number, dias = 8): Promise<void> {
    const cliente = await poolPropietario().connect();
    try {
      await cliente.query('BEGIN');
      await cliente.query('ALTER TABLE suscripciones DISABLE TRIGGER suscripciones_reglas');
      await cliente.query(
        `UPDATE suscripciones SET registrada_en = now() - make_interval(days => $2) WHERE empresa_id = $1`,
        [id, dias],
      );
      await cliente.query('ALTER TABLE suscripciones ENABLE TRIGGER suscripciones_reglas');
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
    await envejecerRegistro(id);
    return id;
  }

  async function datosDeCobro(id: number, cambios: object = {}) {
    const suscripcion = await abierta(id);
    return {
      suscripcionId: suscripcion.id,
      periodoDesde: suscripcion.periodoPendienteDesde,
      montoCop: suscripcion.precioPactadoCop,
      fechaPago: await dia(0),
      referencia: 'Recibo ficticio',
      claveIdempotencia: randomUUID(),
      ...cambios,
    };
  }

  async function cobrar(id: number): Promise<ResultadoCobroSuscripcion> {
    const respuesta = await plataforma(
      'post',
      `empresas/${id}/cobros`,
      await datosDeCobro(id),
    ).expect(200);
    return respuesta.body as ResultadoCobroSuscripcion;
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

  function cambiarEstado(id: number, accion: 'suspender' | 'reactivar', versionEsperada: number) {
    return plataforma('post', `empresas/${id}/${accion}`, {
      motivo: 'Decisión del operador',
      versionEsperada,
      claveIdempotencia: randomUUID(),
    });
  }

  async function usuario(id: number, rol: RolDeSemilla, activo = true) {
    const telefono = `39${randomBytes(4).readUInt32BE().toString().padStart(10, '0')}`.slice(0, 12);
    const creado = await clientePropietario().usuario.create({
      data: {
        nombre: `Cobros ${rol}`,
        telefono,
        activo,
        ...(await asignacionDeRol(rol, id)),
        contrasenaHash: await hash(CONTRASENA, 4),
      },
    });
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
      ).toEqual({ id: cobro.id, anulado: true });
      expect((await plataforma('post', ruta, { motivo: 'Otra vez' }).expect(200)).body).toEqual({
        id: cobro.id,
        anulado: false,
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
      expect((await historial(id))[0]).toMatchObject({ cerradaEn: null, cobros: [] });
    });
  });

  describe('suspensión por impago', function () {
    function revisar(): Promise<number> {
      return app.get(SuspensionImpagoService).revisar();
    }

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

    it('con varios periodos vencidos solo reactiva el cobro que la pone al día o en gracia', async function () {
      const id = await contratar(await dia(-8, -1));
      await revisar();
      expect(await cobrar(id)).toMatchObject({ empresaReactivada: false });
      expect((await empresa(id)).estadoOperativo).toBe('suspendida');
      expect(await cobrar(id)).toMatchObject({ empresaReactivada: true });
    });

    it('no se reactiva a mano mientras siga vencida', async function () {
      const id = await contratar(await dia(-8));
      await revisar();
      const respuesta = await cambiarEstado(id, 'reactivar', 1).expect(409);
      expect(respuesta.body).toMatchObject({ message: MENSAJE_REACTIVACION_IMPAGO });
      expect(await eventos(id)).toHaveLength(1);
    });

    it('una suscripción recién registrada con fecha anterior no suspende de inmediato', async function () {
      const id = await contratar(await dia(-60));
      await envejecerRegistro(id, 6);
      await revisar();
      expect(await empresa(id)).toMatchObject({
        estadoOperativo: 'activa',
        suscripcion: { estadoComercial: 'vencida' },
      });
      await envejecerRegistro(id, 8);
      await revisar();
      expect((await empresa(id)).estadoOperativo).toBe('suspendida');
    });

    it('anular el pago vuelve a vencerla y la siguiente revisión la suspende', async function () {
      const id = await contratar(await dia(-8));
      const cobro = await cobrar(id);
      await revisar();
      expect((await empresa(id)).estadoOperativo).toBe('activa');
      await plataforma('post', `empresas/${id}/cobros/${cobro.id}/anulacion`, {
        motivo: 'Pago rechazado',
      }).expect(200);
      expect((await empresa(id)).estadoOperativo).toBe('activa');
      await revisar();
      expect(await empresa(id)).toMatchObject({ suspendidaPorImpago: true });
    });

    it('dos revisiones y un cobro simultáneos dejan un solo resultado coherente', async function () {
      const id = await contratar(await dia(-8));
      const cobro = await datosDeCobro(id);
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

  describe('límites del plan', function () {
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

    it('productos y fotos: rechaza lo nuevo, borra el archivo rechazado y conserva lo existente', async function () {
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
      const rechazada = await pedir('post', `${ruta}/fotos`)
        .attach('foto', await imagen(200), 'b.png')
        .expect(409);
      expect(rechazada.body).toMatchObject({
        codigo: CODIGO_LIMITE_PLAN,
        recurso: 'almacenamiento',
      });
      expect(archivos()).toEqual(guardados);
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
