import 'dotenv/config';
import { randomBytes, randomUUID } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import { RUTA_CONFIRMAR_REGISTRO } from '@almacenity/tipos';
import type {
  CodigoResultadoEmitido,
  CondicionesRegistroCliente,
  EstadoPerfilCompra,
  EstadoPromociones,
  PaginaMisPedidos,
  PedidoCliente,
  RespuestaInicioSesion,
  ResultadoCompraTienda,
  TraspasoCompraConsumido,
  TraspasoCompraEmitido,
  VarianteCarrito,
} from '@almacenity/tipos';
import { AppModule } from './../src/app.module';
import { BuzonLocalCorreo } from './../src/comun/correo/buzon-local-correo';
import { CORREO_TRANSACCIONAL } from './../src/comun/correo/correo-transaccional';
import { MENSAJE_TELEFONO_CLIENTE_NO_DISPONIBLE } from './../src/comun/clientes/telefono-cliente';
import { MENSAJE_COMPRA_SOLO_CENTRAL } from './../src/comun/guards/compra-local.guard';
import { configurarAplicacion } from './../src/comun/configurar-aplicacion';
import type { PrismaClient } from './../src/generated/prisma/client';
import { calcularHashToken } from './../src/plataforma/verificacion-correo/token-verificacion';
import { TareasCuentasService } from './../src/seguridad/cuentas/tareas-cuentas';
import { MENSAJE_ENLACE_NO_VALIDO } from './../src/seguridad/enlaces/mensajes-enlaces';
import { MENSAJE_REGISTRO_SOLICITADO } from './../src/seguridad/registro-clientes/reglas-registro-clientes';
import {
  MENSAJE_PROMOCIONES_SIN_PERFIL,
  PromocionesService,
} from './../src/seguridad/promociones/promociones.service';
import { MENSAJE_SIN_CLIENTE } from './../src/ventas/ventas.service';
import {
  MENSAJE_PERFIL_INACTIVO,
  MENSAJE_CUENTA_CON_PERFIL,
  MENSAJE_PERFIL_VINCULADO,
  MENSAJE_RECLAMO_CODIGO_NO_VALIDO,
  MENSAJE_RECLAMO_CODIGO_SOLICITADO,
  MENSAJE_RECLAMO_REGISTRADO,
  MENSAJE_RESULTADO_NO_VALIDO,
  MENSAJE_TRASPASO_NO_VALIDO,
} from './../src/ventas/compra/reglas-compra';
import {
  limpiarEmpresaB,
  sembrarEmpresaB,
  HOST_EMPRESA_B,
  type SemillaEmpresaB,
} from './aislamiento/semilla-empresa-b';
import {
  cookieDeSesionCentral,
  enlaceRecibido,
  entrarCentral,
  esperarMensaje,
  mensajesPara,
  peticionCentral,
  type SesionCentral,
} from './cuentas-e2e';
import { hostDeEmpresa, TEXTOS_LEGALES_E2E } from './dominio-e2e';
import { clientePropietario, poolPropietario } from './propietario';
import { huellaDe } from './huella-e2e';

const DOMINIO_CORREO = 'compra-e2e.prueba';
const PREFIJO_TELEFONO = '3990188';
const CONTRASENA = 'clave-compra-e2e-1';
const HOST_PRINCIPAL = hostDeEmpresa('principal');
const VERSION_PROMOCIONES = 'promociones-de-prueba-e2e';
const MINUTO_MS = 60_000;
const PATRON_CODIGO = /\b([0-9]{6})\b/;

function correoNuevo(prefijo = 'cliente'): string {
  return `${prefijo}.${randomBytes(5).toString('hex')}@${DOMINIO_CORREO}`;
}

function mensaje(cuerpo: unknown): unknown {
  return (cuerpo as { message: unknown }).message;
}

describe('Compra desde el catálogo en el dominio central (e2e)', function () {
  let app: NestExpressApplication;
  let prisma: PrismaClient;
  let buzon: BuzonLocalCorreo;
  let tareas: TareasCuentasService;
  let semillaB: SemillaEmpresaB;
  let codigoA: string;
  let codigoB: string;
  let varianteA: number;
  let respaldoVariante: { stockActual: number; stockReservado: number };
  let precioA: number;
  const pedidosCreados: { sesion: SesionCentral; numero: number }[] = [];

  function enTienda(host: string, ruta: string) {
    return request(app.getHttpServer()).post(ruta).set('Host', host);
  }

  function emitirTraspaso(
    host = HOST_PRINCIPAL,
    lineas = [{ varianteId: varianteA, cantidad: 2 }],
  ) {
    return enTienda(host, '/api/catalogo/compra/traspasos').send({ lineas });
  }

  function tokenDe(emitido: TraspasoCompraEmitido) {
    const url = new URL(emitido.url);
    return { codigoEmpresa: url.searchParams.get('empresa') ?? '', token: url.hash.slice(1) };
  }

  function consumir(datos: { codigoEmpresa: string; token: string }) {
    return peticionCentral(app, 'post', '/api/ventas/compra/traspasos/consumir').send(datos);
  }

  function codigoRecibido(correo: string): string {
    const recibidos = mensajesPara(buzon, correo).filter(function (recibido) {
      return PATRON_CODIGO.test(recibido.texto);
    });
    const ultimo = recibidos[recibidos.length - 1];
    if (!ultimo) {
      throw new Error(`No llegó ningún código a ${correo}`);
    }
    return (PATRON_CODIGO.exec(ultimo.texto) as RegExpExecArray)[1];
  }

  async function ajustarEnlace(correo: string, cambio: string): Promise<void> {
    const cliente = await poolPropietario().connect();
    try {
      await cliente.query('BEGIN');
      await cliente.query('ALTER TABLE enlaces_cuenta DISABLE TRIGGER USER');
      await cliente.query(
        `UPDATE enlaces_cuenta SET ${cambio}
         WHERE usuario_id IN (SELECT id FROM usuarios WHERE correo LIKE $1)`,
        [correo],
      );
      await cliente.query('ALTER TABLE enlaces_cuenta ENABLE TRIGGER USER');
      await cliente.query('COMMIT');
    } catch (error) {
      await cliente.query('ROLLBACK');
      throw error;
    } finally {
      cliente.release();
    }
  }

  function tokenRecibido(correo: string): string {
    const { ruta, token } = enlaceRecibido(buzon, correo);
    expect(ruta).toBe(RUTA_CONFIRMAR_REGISTRO);
    return token;
  }

  async function registrar(codigoEmpresa: string, correo: string) {
    const respuesta = await peticionCentral(app, 'post', '/api/seguridad/registro-cliente')
      .send({ codigoEmpresa, correo })
      .expect(202);
    await tareas.esperar();
    return respuesta;
  }

  function verificar(codigoEmpresa: string, token: string, extra: Record<string, unknown> = {}) {
    return peticionCentral(app, 'post', '/api/seguridad/registro-cliente/verificar').send({
      codigoEmpresa,
      token,
      nombre: 'Cliente de compra e2e',
      contrasena: CONTRASENA,
      aceptaciones: {
        terminos: TEXTOS_LEGALES_E2E.terminos,
        avisoTratamiento: TEXTOS_LEGALES_E2E.avisoTratamiento,
      },
      ...extra,
    });
  }

  async function cuentaNueva(
    codigoEmpresa = codigoA,
    extra: Record<string, unknown> = {},
  ): Promise<{ correo: string; sesion: SesionCentral; id: number }> {
    const correo = correoNuevo();
    await registrar(codigoEmpresa, correo);
    const verificada = await verificar(codigoEmpresa, tokenRecibido(correo), extra).expect(200);
    const cookie = cookieDeSesionCentral(verificada);
    expect(cookie).not.toBeNull();
    const { rows } = await poolPropietario().query<{ id: number }>(
      'SELECT id FROM usuarios WHERE correo = $1',
      [correo],
    );
    return { correo, sesion: { cookie: cookie as string, codigoEmpresa }, id: rows[0].id };
  }

  function guardarPerfil(sesion: SesionCentral, cuerpo: Record<string, unknown>) {
    return peticionCentral(app, 'put', '/api/ventas/compra/perfil', sesion).send(cuerpo);
  }

  async function precioVigente(varianteId: number, codigoEmpresa = codigoA) {
    const respuesta = await peticionCentral(app, 'post', '/api/ventas/compra/variantes')
      .send({ codigoEmpresa, ids: [varianteId] })
      .expect(200);
    return (respuesta.body as VarianteCarrito[])[0].precio;
  }

  async function pedir(sesion: SesionCentral, clave = randomUUID(), precio = precioA) {
    const respuesta = await peticionCentral(app, 'post', '/api/ventas/pedidos', sesion).send({
      lineas: [{ varianteId: varianteA, cantidad: 1, precioEsperado: precio }],
      claveIdempotencia: clave,
    });
    if (respuesta.status === 201) {
      pedidosCreados.push({ sesion, numero: (respuesta.body as PedidoCliente).numero });
    }
    return respuesta;
  }

  async function clienteConPerfil() {
    const cuenta = await cuentaNueva();
    await guardarPerfil(cuenta.sesion, { nombre: 'Ana Compra', direccion: 'Calle 8 # 1-2' }).expect(
      200,
    );
    return cuenta;
  }

  async function limpiar() {
    const cuentas = `SELECT id FROM usuarios WHERE correo LIKE $1`;
    const parametros = [`%@${DOMINIO_CORREO}`];
    const perfiles = `SELECT id FROM clientes WHERE empresa_id = 1 AND (usuario_id IN (${cuentas})
      OR nombre IN ('Perfil del panel', 'Perfil a reclamar'))`;
    await poolPropietario().query(
      `DELETE FROM sesiones_cuenta WHERE usuario_id IN (${cuentas})`,
      parametros,
    );
    await poolPropietario().query(
      `DELETE FROM aceptaciones_cuenta WHERE usuario_id IN (${cuentas})`,
      parametros,
    );
    await poolPropietario().query(
      `DELETE FROM clientes_estado_historial WHERE cliente_id IN (${perfiles})`,
      parametros,
    );
    const historial = await poolPropietario().connect();
    try {
      await historial.query('BEGIN');
      await historial.query('ALTER TABLE cambios_correo_contacto DISABLE TRIGGER USER');
      await historial.query(
        `DELETE FROM cambios_correo_contacto WHERE cliente_id IN (${perfiles})`,
        parametros,
      );
      await historial.query('ALTER TABLE cambios_correo_contacto ENABLE TRIGGER USER');
      await historial.query('COMMIT');
    } finally {
      historial.release();
    }
    await poolPropietario().query(`DELETE FROM clientes WHERE id IN (${perfiles})`, parametros);
    await poolPropietario().query(
      `DELETE FROM enlaces_cuenta WHERE usuario_id IN (${cuentas})`,
      parametros,
    );
    await poolPropietario().query(`DELETE FROM usuarios WHERE id IN (${cuentas})`, parametros);
  }

  beforeAll(async function () {
    process.env.CUENTAS_PROMOCIONES_CORREO_VERSION = VERSION_PROMOCIONES;
    process.env.CUENTAS_PROMOCIONES_CORREO_URL = 'https://app.almacenity.prueba/textos/promociones';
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
    const { rows } = await poolPropietario().query<{ id: number; codigo: string | null }>(
      'SELECT id, codigo_empresa AS codigo FROM empresas WHERE id IN (1, $1) ORDER BY id',
      [semillaB.empresaId],
    );
    codigoA = rows[0].codigo as string;
    codigoB = rows[1].codigo as string;
    if (!codigoB) {
      codigoB = `compra-b-${randomBytes(4).toString('hex')}`;
      await poolPropietario().query(
        `INSERT INTO codigos_empresa (codigo, empresa_id, origen) VALUES ($1, $2, 'alta')`,
        [codigoB, semillaB.empresaId],
      );
      await poolPropietario().query('UPDATE empresas SET codigo_empresa = $1 WHERE id = $2', [
        codigoB,
        semillaB.empresaId,
      ]);
    }
    const variante = await prisma.variante.findFirstOrThrow({
      where: { producto: { codigo: 'P-001' } },
      orderBy: { id: 'asc' },
    });
    varianteA = variante.id;
    respaldoVariante = {
      stockActual: variante.stockActual,
      stockReservado: variante.stockReservado,
    };
    await prisma.variante.update({
      where: { id: varianteA },
      data: { stockActual: variante.stockActual + 50 },
    });
    precioA = await precioVigente(varianteA);
  });

  afterAll(async function () {
    await tareas.esperar();
    const numeros = pedidosCreados
      .filter(function (pedido) {
        return pedido.sesion.codigoEmpresa === codigoA;
      })
      .map(function (pedido) {
        return pedido.numero;
      });
    const pedidos = await prisma.pedido.findMany({
      where: { empresaId: 1, numero: { in: numeros } },
      select: { id: true },
    });
    const ids = pedidos.map(function (pedido) {
      return pedido.id;
    });
    await prisma.pedidoDetalle.deleteMany({ where: { pedidoId: { in: ids } } });
    await prisma.pedido.deleteMany({ where: { id: { in: ids } } });
    await prisma.variante.update({ where: { id: varianteA }, data: respaldoVariante });
    await limpiarEmpresaB(prisma);
    await limpiar();
    delete process.env.CUENTAS_PROMOCIONES_CORREO_VERSION;
    delete process.env.CUENTAS_PROMOCIONES_CORREO_URL;
    await app.close();
  });

  describe('traspaso desde la tienda (D58, D83)', function () {
    it('la configuración pública de la tienda ofrece la compra central', async function () {
      const respuesta = await request(app.getHttpServer())
        .get('/api/configuracion/publica')
        .set('Host', HOST_PRINCIPAL)
        .expect(200);
      expect(respuesta.body).toMatchObject({ compraCentral: 'disponible' });
    });

    it('emite un traspaso de 5 minutos al dominio central; solo se guarda el hash del token', async function () {
      const respuesta = await emitirTraspaso().expect(201);
      const emitido = respuesta.body as TraspasoCompraEmitido;
      const url = new URL(emitido.url);
      expect(url.origin).toBe('https://app.almacenity.prueba');
      expect(url.pathname).toBe('/comprar');
      const { codigoEmpresa, token } = tokenDe(emitido);
      expect(codigoEmpresa).toBe(codigoA);
      const { rows } = await poolPropietario().query<{
        tokenHash: string;
        creadoEn: Date;
        venceEn: Date;
        empresaId: number;
      }>(
        `SELECT token_hash AS "tokenHash", creado_en AS "creadoEn", vence_en AS "venceEn",
                empresa_id AS "empresaId"
         FROM traspasos_compra WHERE token_hash = $1`,
        [calcularHashToken(token)],
      );
      expect(rows).toHaveLength(1);
      expect(rows[0].empresaId).toBe(1);
      expect(rows[0].venceEn.getTime() - rows[0].creadoEn.getTime()).toBe(5 * MINUTO_MS);
      const { rows: conToken } = await poolPropietario().query(
        'SELECT 1 FROM traspasos_compra WHERE token_hash = $1 OR lineas::text LIKE $2',
        [token, `%${token}%`],
      );
      expect(conToken).toHaveLength(0);
    });

    it('el traspaso se usa una sola vez y no se puede consumir con el código de otra empresa', async function () {
      const datos = tokenDe((await emitirTraspaso().expect(201)).body as TraspasoCompraEmitido);

      const ajeno = await consumir({ ...datos, codigoEmpresa: codigoB }).expect(400);
      expect(mensaje(ajeno.body)).toBe(MENSAJE_TRASPASO_NO_VALIDO);

      const consumido = await consumir(datos).expect(200);
      expect(consumido.body as TraspasoCompraConsumido).toEqual({
        codigoEmpresa: codigoA,
        lineas: [{ varianteId: varianteA, cantidad: 2 }],
      });
      const repetido = await consumir(datos).expect(400);
      expect(mensaje(repetido.body)).toBe(MENSAJE_TRASPASO_NO_VALIDO);
    });

    it('un traspaso vencido responde el mismo 400', async function () {
      const datos = tokenDe((await emitirTraspaso().expect(201)).body as TraspasoCompraEmitido);
      await poolPropietario().query(
        `UPDATE traspasos_compra SET creado_en = now() - interval '10 minutes',
           vence_en = now() - interval '6 minutes' WHERE token_hash = $1`,
        [calcularHashToken(datos.token)],
      );

      const respuesta = await consumir(datos).expect(400);
      expect(mensaje(respuesta.body)).toBe(MENSAJE_TRASPASO_NO_VALIDO);
    });

    it('fuera del host central el consumo no existe y sin el origen central se rechaza', async function () {
      const datos = tokenDe((await emitirTraspaso().expect(201)).body as TraspasoCompraEmitido);
      await request(app.getHttpServer())
        .post('/api/ventas/compra/traspasos/consumir')
        .set('Host', HOST_PRINCIPAL)
        .send(datos)
        .expect(404);
      await peticionCentral(app, 'post', '/api/ventas/compra/traspasos/consumir')
        .set('Origin', 'https://principal.almacenity.prueba')
        .send(datos)
        .expect(403);
      await consumir(datos).expect(200);
    });

    it('cada empresa emite traspasos con su propio código', async function () {
      const lineasB = [{ varianteId: semillaB.varianteId, cantidad: 1 }];
      const datos = tokenDe(
        (await emitirTraspaso(HOST_EMPRESA_B, lineasB).expect(201)).body as TraspasoCompraEmitido,
      );
      expect(datos.codigoEmpresa).toBe(codigoB);
      await consumir({ ...datos, codigoEmpresa: codigoA }).expect(400);
      await consumir(datos).expect(200);
    });

    it('las variantes del dominio central son las de la empresa del código, no las de otra', async function () {
      const respuesta = await peticionCentral(app, 'post', '/api/ventas/compra/variantes')
        .send({ codigoEmpresa: codigoB, ids: [varianteA, semillaB.varianteId] })
        .expect(200);
      expect(
        (respuesta.body as VarianteCarrito[]).map(function (variante) {
          return variante.varianteId;
        }),
      ).toEqual([semillaB.varianteId]);
    });
  });

  describe('registro de cuentas de clientes (D102, D138, D161)', function () {
    it('las condiciones del registro son las vigentes, sin promociones, y solo en el dominio central', async function () {
      const respuesta = await peticionCentral(
        app,
        'post',
        '/api/seguridad/registro-cliente/condiciones',
      )
        .send({})
        .expect(200);
      const condiciones = respuesta.body as CondicionesRegistroCliente;
      expect(
        condiciones.textos.map(function (texto) {
          return texto.finalidad;
        }),
      ).toEqual(['terminos', 'aviso_tratamiento']);
      expect(condiciones).not.toHaveProperty('promociones');
      await request(app.getHttpServer())
        .post('/api/seguridad/registro-cliente/condiciones')
        .set('Host', HOST_PRINCIPAL)
        .send({})
        .expect(404);
    });

    it('crea una cuenta pendiente de esa empresa y la activa al abrir el enlace con las aceptaciones', async function () {
      const correo = correoNuevo();
      const respuesta = await registrar(codigoA, correo);
      expect(respuesta.body).toEqual({ mensaje: MENSAJE_REGISTRO_SOLICITADO });
      const { rows: pendientes } = await poolPropietario().query<{
        activo: boolean;
        activadaEn: Date | null;
        verificado: Date | null;
        clase: string;
        empresaId: number;
        telefono: string | null;
        sinContrasena: boolean;
      }>(
        `SELECT contrasena_hash IS NULL AS "sinContrasena", activo, activada_en AS "activadaEn", correo_verificado_en AS verificado, clase::text AS clase,
                empresa_id AS "empresaId", telefono
         FROM usuarios WHERE correo = $1`,
        [correo],
      );
      expect(pendientes[0]).toEqual({
        activo: false,
        activadaEn: null,
        verificado: null,
        clase: 'cliente',
        empresaId: 1,
        telefono: null,
        sinContrasena: true,
      });
      await entrarCentral(app, codigoA, correo, CONTRASENA).expect(401);

      const verificada = await verificar(codigoA, tokenRecibido(correo)).expect(200);
      expect(cookieDeSesionCentral(verificada)).not.toBeNull();
      const { rows } = await poolPropietario().query<{
        activo: boolean;
        verificado: Date | null;
        aceptaciones: string[];
        promociones: number;
      }>(
        `SELECT u.activo, u.correo_verificado_en AS verificado,
                (SELECT array_agg(a.finalidad::text || ':' || a.version ORDER BY a.finalidad)
                   FROM aceptaciones_cuenta a WHERE a.usuario_id = u.id) AS aceptaciones,
                (SELECT count(*)::int FROM autorizaciones_promociones p WHERE p.usuario_id = u.id) AS promociones
         FROM usuarios u WHERE u.correo = $1`,
        [correo],
      );
      expect(rows[0]).toMatchObject({
        activo: true,
        aceptaciones: [
          `terminos:${TEXTOS_LEGALES_E2E.terminos}`,
          `aviso_tratamiento:${TEXTOS_LEGALES_E2E.avisoTratamiento}`,
        ],
        promociones: 0,
      });
      expect(rows[0].verificado).not.toBeNull();
      expect(await prisma.cliente.count({ where: { usuario: { correo } } })).toBe(0);
      await entrarCentral(app, codigoA, correo, CONTRASENA).expect(200);
    });

    it('el enlace es aleatorio de 256 bits, de su propósito y cuenta, vence en 30 minutos y la base solo guarda el hash (D228, D231)', async function () {
      const correo = correoNuevo();
      await registrar(codigoA, correo);
      const token = tokenRecibido(correo);
      expect(Buffer.from(token, 'base64url')).toHaveLength(32);
      const { rows } = await poolPropietario().query<Record<string, unknown>>(
        `SELECT to_jsonb(e) AS fila, e.proposito::text, e.correo, e.token_hash AS hash,
                extract(epoch FROM e.vence_en - e.creado_en)::int AS segundos,
                e.usuario_id = u.id AS propia,
                (SELECT count(*)::int FROM codigos_verificacion_cuenta c WHERE c.usuario_id = u.id) AS codigos
         FROM usuarios u JOIN enlaces_cuenta e ON e.usuario_id = u.id WHERE u.correo = $1`,
        [correo],
      );
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({
        proposito: 'registro_cliente',
        correo,
        hash: calcularHashToken(token),
        segundos: 1800,
        propia: true,
        codigos: 0,
      });
      expect(JSON.stringify(rows)).not.toContain(token);
    });

    it('un enlace desconocido, usado, reemplazado o vencido responde igual y no activa (D228)', async function () {
      const correo = correoNuevo();
      await registrar(codigoA, correo);
      const primero = tokenRecibido(correo);
      await registrar(codigoA, correo);
      const segundo = tokenRecibido(correo);
      expect(segundo).not.toBe(primero);
      const { rows } = await poolPropietario().query<{ pendientes: number }>(
        `SELECT count(*)::int AS pendientes FROM enlaces_cuenta
         WHERE usuario_id = (SELECT id FROM usuarios WHERE correo = $1)
           AND usado_en IS NULL AND invalidado_en IS NULL`,
        [correo],
      );
      expect(rows[0].pendientes).toBe(1);
      const respuestas = [
        await verificar(codigoA, randomBytes(32).toString('base64url')),
        await verificar(codigoA, 'corto'),
        await verificar(codigoA, primero),
      ];
      await verificar(codigoA, segundo).expect(200);
      respuestas.push(await verificar(codigoA, segundo));

      const vencido = correoNuevo();
      await registrar(codigoA, vencido);
      await ajustarEnlace(vencido, `creado_en = now() - interval '30 minutes', vence_en = now()`);
      respuestas.push(await verificar(codigoA, tokenRecibido(vencido)));

      for (const respuesta of respuestas) {
        expect(respuesta.status).toBe(400);
        expect(mensaje(respuesta.body)).toBe(MENSAJE_ENLACE_NO_VALIDO);
        expect(cookieDeSesionCentral(respuesta)).toBeNull();
      }
      expect(await prisma.usuario.findFirstOrThrow({ where: { correo: vencido } })).toMatchObject({
        activo: false,
        contrasenaHash: null,
        correoVerificadoEn: null,
      });
    });

    it('el enlace sirve hasta los 30 minutos, y los de 10 ya emitidos se pueden usar o reemplazar (D231)', async function () {
      const correo = correoNuevo();
      await registrar(codigoA, correo);
      await ajustarEnlace(
        correo,
        `creado_en = now() - interval '29 minutes', vence_en = now() + interval '1 minute'`,
      );
      await verificar(codigoA, tokenRecibido(correo)).expect(200);

      const diezMinutos = `vence_en = creado_en + interval '10 minutes'`;
      const anterior = correoNuevo();
      await registrar(codigoA, anterior);
      await ajustarEnlace(anterior, diezMinutos);
      await verificar(codigoA, tokenRecibido(anterior)).expect(200);

      const reemplazado = correoNuevo();
      await registrar(codigoA, reemplazado);
      await ajustarEnlace(reemplazado, diezMinutos);
      const viejo = tokenRecibido(reemplazado);
      await registrar(codigoA, reemplazado);
      await verificar(codigoA, viejo).expect(400);
      await verificar(codigoA, tokenRecibido(reemplazado)).expect(200);

      for (const plazo of ['31 minutes', '20 minutes', '1 hour']) {
        await registrar(codigoA, correoNuevo('plazo'));
        await expect(
          ajustarEnlace('%plazo%', `vence_en = creado_en + interval '${plazo}'`),
        ).rejects.toMatchObject({ code: '23514' });
      }
    });

    it('dos usos simultáneos del enlace activan una sola vez (D228)', async function () {
      const correo = correoNuevo();
      await registrar(codigoA, correo);
      const token = tokenRecibido(correo);
      const respuestas = await Promise.all([verificar(codigoA, token), verificar(codigoA, token)]);
      expect(
        respuestas
          .map(function (respuesta) {
            return respuesta.status;
          })
          .sort(),
      ).toEqual([200, 400]);
    });

    it('el enlace solo sirve para su propósito: no activa invitaciones, no restablece ni cambia correos (D228)', async function () {
      const correo = correoNuevo();
      await registrar(codigoA, correo);
      const token = tokenRecibido(correo);
      const cuerpo = { codigoEmpresa: codigoA, token };
      for (const [ruta, extra] of [
        ['activacion/consultar', {}],
        [
          'activacion',
          {
            nombre: 'Otra',
            contrasena: CONTRASENA,
            aceptaciones: {
              terminos: TEXTOS_LEGALES_E2E.terminos,
              avisoTratamiento: TEXTOS_LEGALES_E2E.avisoTratamiento,
            },
          },
        ],
        ['restablecimiento/completar', { contrasena: CONTRASENA }],
        ['correo-acceso/confirmar', {}],
      ] as const) {
        await peticionCentral(app, 'post', `/api/seguridad/${ruta}`)
          .send({ ...cuerpo, ...extra })
          .expect(400);
      }
      await verificar(codigoA, token).expect(200);
      await registrar(codigoA, correo);
      await peticionCentral(app, 'post', '/api/seguridad/restablecimiento')
        .send({ codigoEmpresa: codigoA, correo })
        .expect(202);
      await tareas.esperar();
      await verificar(codigoA, enlaceRecibido(buzon, correo).token).expect(400);
    });

    it('el enlace no activa una cuenta del mismo correo en otra empresa: las cuentas son por empresa', async function () {
      const correo = correoNuevo();
      await registrar(codigoA, correo);
      const deA = tokenRecibido(correo);

      await verificar(codigoB, deA).expect(400);
      await registrar(codigoB, correo);
      await verificar(codigoB, tokenRecibido(correo)).expect(200);
      const consulta =
        'SELECT empresa_id AS "empresaId", activo FROM usuarios WHERE correo = $1 ORDER BY empresa_id';
      const { rows: soloB } = await poolPropietario().query<{ empresaId: number; activo: boolean }>(
        consulta,
        [correo],
      );
      expect(soloB).toEqual([
        { empresaId: 1, activo: false },
        { empresaId: semillaB.empresaId, activo: true },
      ]);
      await verificar(codigoA, deA).expect(200);
      const { rows } = await poolPropietario().query<{ empresaId: number; activo: boolean }>(
        consulta,
        [correo],
      );
      expect(rows).toEqual([
        { empresaId: 1, activo: true },
        { empresaId: semillaB.empresaId, activo: true },
      ]);
    });

    it('con una cuenta ya activa del mismo correo responde igual, no crea otra y avisa a ese correo', async function () {
      const { correo, id } = await cuentaNueva();
      const antes = mensajesPara(buzon, correo).length;

      await registrar(codigoA, correo);
      await esperarMensaje(buzon, correo, antes + 1);

      const recibidos = mensajesPara(buzon, correo);
      expect(recibidos).toHaveLength(antes + 1);
      expect(recibidos[recibidos.length - 1].texto).not.toContain(RUTA_CONFIRMAR_REGISTRO);
      const { rows } = await poolPropietario().query<{ id: number }>(
        'SELECT id FROM usuarios WHERE correo = $1',
        [correo],
      );
      expect(rows).toEqual([{ id }]);
    });

    it('un correo libre y uno de una cuenta existente reciben el mismo código, cabeceras y cuerpo, y solo avisos neutros (D249)', async function () {
      const { correo: ocupado } = await cuentaNueva();
      const libre = correoNuevo();
      const antesOcupado = mensajesPara(buzon, ocupado).length;

      function pedir(correo: string) {
        return peticionCentral(app, 'post', '/api/seguridad/registro-cliente').send({
          codigoEmpresa: codigoA,
          correo,
        });
      }
      function estables(cabeceras: Record<string, string>) {
        return Object.fromEntries(
          Object.entries(cabeceras).filter(function ([nombre]) {
            return nombre !== 'date' && !nombre.includes('ratelimit');
          }),
        );
      }
      const deLibre = await pedir(libre);
      const deOcupado = await pedir(ocupado);
      await tareas.esperar();

      expect(deOcupado.status).toBe(202);
      expect(deOcupado.status).toBe(deLibre.status);
      expect(deOcupado.body).toEqual(deLibre.body);
      expect(deOcupado.body).toEqual({ mensaje: MENSAJE_REGISTRO_SOLICITADO });
      expect(estables(deOcupado.headers as Record<string, string>)).toEqual(
        estables(deLibre.headers as Record<string, string>),
      );
      expect(enlaceRecibido(buzon, libre).ruta).toBe(RUTA_CONFIRMAR_REGISTRO);
      const avisos = mensajesPara(buzon, ocupado).slice(antesOcupado);
      expect(avisos).toHaveLength(1);
      expect(avisos[0].texto).not.toMatch(/https?:\/\//);
      expect(avisos[0].texto).not.toContain(codigoA);
      expect(avisos[0].texto).not.toMatch(PATRON_CODIGO);
      const { rows } = await poolPropietario().query<{ total: number }>(
        'SELECT count(*)::int AS total FROM usuarios WHERE lower(correo) = $1',
        [ocupado],
      );
      expect(rows[0].total).toBe(1);
    });

    it('quien ya tiene cuenta entra con su correo y completa su perfil sin crear duplicados (D249)', async function () {
      const { correo, id } = await cuentaNueva();
      await registrar(codigoA, correo);

      const entrada = await entrarCentral(app, codigoA, correo, CONTRASENA).expect(200);
      const cookie = cookieDeSesionCentral(entrada);
      expect(cookie).not.toBeNull();
      const sesion = { cookie: cookie as string, codigoEmpresa: codigoA };
      await guardarPerfil(sesion, { nombre: 'Ana Existente', direccion: 'Calle 9 # 2-3' }).expect(
        200,
      );

      const cuentas = await poolPropietario().query<{ id: number }>(
        'SELECT id FROM usuarios WHERE lower(correo) = $1',
        [correo],
      );
      expect(cuentas.rows).toEqual([{ id }]);
      const perfiles = await poolPropietario().query<{ nombre: string }>(
        'SELECT nombre FROM clientes WHERE usuario_id = $1',
        [id],
      );
      expect(perfiles.rows).toEqual([{ nombre: 'Ana Existente' }]);
      expect((await pedir(sesion)).status).toBe(201);
    });

    it('repetir un registro pendiente no crea otro, no admite contraseña ni datos y no altera la cuenta (D168)', async function () {
      const correo = correoNuevo();
      await registrar(codigoA, correo);
      const antes = await prisma.usuario.findFirstOrThrow({ where: { correo } });
      for (const extra of [{ contrasena: 'clave-del-atacante' }, { nombre: 'Intruso' }]) {
        await peticionCentral(app, 'post', '/api/seguridad/registro-cliente')
          .send({ codigoEmpresa: codigoA, correo, ...extra })
          .expect(400);
      }

      const repetido = await registrar(codigoA, correo.toUpperCase());

      expect(repetido.body).toEqual({ mensaje: MENSAJE_REGISTRO_SOLICITADO });
      const cuentas = await prisma.usuario.findMany({ where: { correo } });
      expect(cuentas).toEqual([antes]);
      expect(antes).toMatchObject({ contrasenaHash: null, activo: false });
      await verificar(codigoA, tokenRecibido(correo), {
        contrasena: 'clave-de-la-titular',
        nombre: 'Titular',
      }).expect(200);
      await entrarCentral(app, codigoA, correo, 'clave-de-la-titular').expect(200);
      expect(await prisma.usuario.findFirstOrThrow({ where: { correo } })).toMatchObject({
        nombre: 'Titular',
        activo: true,
      });
    });

    it('la base rechaza una contraseña en un registro sin verificar y un segundo pendiente del mismo correo (D168)', async function () {
      const correo = correoNuevo();
      await registrar(codigoA, correo);
      await expect(
        poolPropietario().query("UPDATE usuarios SET contrasena_hash = 'x' WHERE correo = $1", [
          correo,
        ]),
      ).rejects.toMatchObject({ code: '23514' });
      await expect(
        poolPropietario().query(
          `INSERT INTO usuarios (empresa_id, nombre, correo, clase, rol_id, activo, actualizado_en)
           SELECT empresa_id, 'Otro', upper(correo), clase, rol_id, false, now()
           FROM usuarios WHERE correo = $1`,
          [correo],
        ),
      ).rejects.toMatchObject({ code: expect.stringMatching(/^23(505|514)$/) as string });
    });

    it('el reenvío del enlace está limitado por correo (D80, D168)', async function () {
      const correo = correoNuevo();
      const estados: number[] = [];
      for (let intento = 0; intento < 8; intento += 1) {
        const respuesta = await peticionCentral(
          app,
          'post',
          '/api/seguridad/registro-cliente',
        ).send({ codigoEmpresa: codigoA, correo });
        estados.push(respuesta.status);
      }
      await tareas.esperar();
      expect(estados[0]).toBe(202);
      expect(estados[estados.length - 1]).toBe(429);
    });
  });

  describe('promociones del perfil (D79, D141, D166)', function () {
    function promociones(sesion: SesionCentral, accion?: string) {
      const ruta = `/api/seguridad/promociones${accion ? `/${accion}` : ''}`;
      return peticionCentral(app, accion ? 'post' : 'get', ruta, sesion);
    }

    it('ni registrarse ni comprar las autoriza, y sin perfil no se pueden autorizar', async function () {
      const { sesion, id } = await cuentaNueva();
      const sinPerfil = await promociones(sesion, 'autorizar')
        .send({ version: VERSION_PROMOCIONES })
        .expect(409);
      expect(mensaje(sinPerfil.body)).toBe(MENSAJE_PROMOCIONES_SIN_PERFIL);

      await guardarPerfil(sesion, { nombre: 'Ana', direccion: 'Calle 1' }).expect(200);
      expect((await pedir(sesion)).status).toBe(201);

      expect((await promociones(sesion).expect(200)).body as EstadoPromociones).toMatchObject({
        autorizada: false,
        texto: { canal: 'correo', version: VERSION_PROMOCIONES },
      });
      expect(await prisma.autorizacionPromociones.count({ where: { usuarioId: id } })).toBe(0);
    });

    it('se autorizan por empresa y perfil con su versión; retirarlas impide envíos sin afectar la compra ni los avisos necesarios', async function () {
      const { sesion, id, correo } = await cuentaNueva();
      const datos = { nombre: 'Ana', direccion: 'Calle 1' };
      await guardarPerfil(sesion, { ...datos, promociones: 'otra' }).expect(409);
      expect(await prisma.cliente.count({ where: { usuarioId: id } })).toBe(0);
      await guardarPerfil(sesion, { ...datos, promociones: VERSION_PROMOCIONES }).expect(200);
      const perfil = await prisma.cliente.findUniqueOrThrow({ where: { usuarioId: id } });
      const filas = await prisma.autorizacionPromociones.findMany({ where: { usuarioId: id } });
      expect(filas).toHaveLength(1);
      expect(filas[0]).toMatchObject({
        empresaId: 1,
        clienteId: perfil.id,
        version: VERSION_PROMOCIONES,
        retiradaEn: null,
      });
      expect(
        await prisma.aceptacionCuenta.count({
          where: { usuarioId: id, version: VERSION_PROMOCIONES },
        }),
      ).toBe(0);
      const servicio = app.get(PromocionesService);
      expect(await servicio.destinatario(1, perfil.id)).toBe(correo);
      expect(await servicio.destinatario(semillaB.empresaId, perfil.id)).toBeNull();

      await promociones(sesion, 'retirar').expect(200);

      expect(await servicio.destinatario(1, perfil.id)).toBeNull();
      expect((await promociones(sesion).expect(200)).body as EstadoPromociones).toMatchObject({
        autorizada: false,
      });
      expect((await pedir(sesion)).status).toBe(201);
      const antes = mensajesPara(buzon, correo).length;
      await registrar(codigoA, correo);
      expect(await esperarMensaje(buzon, correo, antes + 1)).toBeDefined();
      await expect(
        poolPropietario().query(
          'UPDATE autorizaciones_promociones SET retirada_en = NULL WHERE usuario_id = $1',
          [id],
        ),
      ).rejects.toMatchObject({ code: '23514' });
      await promociones(sesion, 'autorizar').send({ version: VERSION_PROMOCIONES }).expect(200);
      expect(await prisma.autorizacionPromociones.count({ where: { usuarioId: id } })).toBe(2);
      expect(await servicio.destinatario(1, perfil.id)).toBe(correo);
      await prisma.cliente.update({ where: { id: perfil.id }, data: { activo: false } });
      expect(await servicio.destinatario(1, perfil.id)).toBeNull();
    });
  });

  describe('perfil de cliente y pedido en el dominio central (D64, D73, D110)', function () {
    it('exige el perfil antes del pedido; el teléfono es opcional', async function () {
      const { sesion } = await cuentaNueva();
      const vacio = await peticionCentral(app, 'get', '/api/ventas/compra/perfil', sesion).expect(
        200,
      );
      expect(vacio.body as EstadoPerfilCompra).toEqual({
        perfil: null,
        promociones: {
          canal: 'correo',
          version: VERSION_PROMOCIONES,
          url: 'https://app.almacenity.prueba/textos/promociones',
        },
      });
      const sinPerfil = await pedir(sesion);
      expect(sinPerfil.status).toBe(403);
      expect(mensaje(sinPerfil.body)).toBe(MENSAJE_SIN_CLIENTE);

      await guardarPerfil(sesion, { nombre: 'Ana' }).expect(400);
      await guardarPerfil(sesion, { nombre: '   ', direccion: 'Calle 1' }).expect(400);
      const guardado = await guardarPerfil(sesion, {
        nombre: 'Ana Compra',
        direccion: 'Calle 8 # 1-2',
      }).expect(200);
      expect((guardado.body as EstadoPerfilCompra).perfil).toEqual({
        nombre: 'Ana Compra',
        telefono: null,
        direccion: 'Calle 8 # 1-2',
        correoContacto: null,
        correoContactoVerificado: false,
        activo: true,
      });

      const creado = await pedir(sesion);
      expect(creado.status).toBe(201);
      expect(creado.body as PedidoCliente).toMatchObject({ estado: 'pendiente' });
    });

    it('revalida precios en el servidor y conserva la idempotencia', async function () {
      const { sesion } = await clienteConPerfil();
      const precioCambiado = await pedir(sesion, randomUUID(), precioA + 1);
      expect(precioCambiado.status).toBe(409);

      const clave = randomUUID();
      const primero = await pedir(sesion, clave);
      expect(primero.status).toBe(201);
      const repetido = await pedir(sesion, clave);
      expect(repetido.status).toBe(200);
      expect((repetido.body as PedidoCliente).numero).toBe((primero.body as PedidoCliente).numero);
    });

    it('un teléfono que ya está en otro perfil responde un 409 genérico sin vincularlo y guarda el detalle interno (D167)', async function () {
      const telefono = `${PREFIJO_TELEFONO}001`;
      const existente = await prisma.cliente.create({
        data: { empresaId: 1, nombre: 'Perfil del panel', telefono, direccion: 'Calle 1' },
      });
      const { sesion, id } = await cuentaNueva();

      const respuesta = await guardarPerfil(sesion, {
        nombre: 'Ana',
        direccion: 'Calle 2',
        telefono,
      }).expect(409);
      expect(respuesta.body).toEqual({
        statusCode: 409,
        message: MENSAJE_TELEFONO_CLIENTE_NO_DISPONIBLE,
        error: 'Conflict',
      });
      const delPersonal = await guardarPerfil(sesion, {
        nombre: 'Ana',
        direccion: 'Calle 2',
        telefono: '3000000001',
      }).expect(409);
      expect(delPersonal.body).toEqual(respuesta.body);
      expect(
        await prisma.rechazoTelefonoCliente.findMany({
          where: { realizadoPorId: id },
          select: {
            clienteId: true,
            operacion: true,
            telefono: true,
            telefonoHmac: true,
            versionClave: true,
          },
          orderBy: { id: 'asc' },
        }),
      ).toEqual([
        {
          clienteId: existente.id,
          operacion: 'compra',
          telefono: null,
          telefonoHmac: huellaDe(1, telefono),
          versionClave: 1,
        },
        {
          clienteId: null,
          operacion: 'compra',
          telefono: null,
          telefonoHmac: huellaDe(1, '3000000001'),
          versionClave: 1,
        },
      ]);
      await expect(
        poolPropietario().query(
          "UPDATE rechazos_telefono_cliente SET operacion = 'alta' WHERE realizado_por = $1",
          [id],
        ),
      ).rejects.toMatchObject({ code: '23514' });
      expect(await prisma.cliente.findUniqueOrThrow({ where: { id: existente.id } })).toMatchObject(
        {
          usuarioId: null,
        },
      );
      expect(await prisma.cliente.count({ where: { usuarioId: id } })).toBe(0);
    });

    it('un perfil inactivo no crea pedidos ni se edita, y su historial sigue visible (D154, D158)', async function () {
      const { sesion, id } = await clienteConPerfil();
      const creado = await pedir(sesion);
      expect(creado.status).toBe(201);
      await prisma.cliente.update({ where: { usuarioId: id }, data: { activo: false } });

      const nuevo = await pedir(sesion);
      expect(nuevo.status).toBe(403);
      const edicion = await guardarPerfil(sesion, { nombre: 'Otra', direccion: 'Otra' }).expect(
        403,
      );
      expect(mensaje(edicion.body)).toBe(MENSAJE_PERFIL_INACTIVO);
      const perfil = await peticionCentral(app, 'get', '/api/ventas/compra/perfil', sesion).expect(
        200,
      );
      expect((perfil.body as EstadoPerfilCompra).perfil).toMatchObject({ activo: false });
      const historial = await peticionCentral(app, 'get', '/api/ventas/mis-pedidos', sesion).expect(
        200,
      );
      expect(
        (historial.body as PaginaMisPedidos).pedidos.map(function (pedido) {
          return pedido.numero;
        }),
      ).toContain((creado.body as PedidoCliente).numero);
    });

    it('la sesión de una empresa no sirve con el encabezado de otra', async function () {
      const { sesion } = await clienteConPerfil();
      await peticionCentral(app, 'get', '/api/ventas/compra/perfil', {
        cookie: sesion.cookie,
        codigoEmpresa: codigoB,
      }).expect(401);
    });
  });

  describe('código de resultado (D73, D143)', function () {
    async function pedidoNuevo() {
      const cuenta = await clienteConPerfil();
      const creado = await pedir(cuenta.sesion);
      expect(creado.status).toBe(201);
      return { ...cuenta, numero: (creado.body as PedidoCliente).numero };
    }

    function emitirResultado(sesion: SesionCentral, numero: number) {
      return peticionCentral(app, 'post', `/api/ventas/compra/pedidos/${numero}/resultado`, sesion);
    }

    function codigoDe(emitido: CodigoResultadoEmitido) {
      const url = new URL(emitido.url as string);
      return { origen: url.origin, ruta: url.pathname, codigo: url.hash.slice(1) };
    }

    it('vuelve solo a la tienda de origen, dura 10 minutos y se usa una vez', async function () {
      const { sesion, numero } = await pedidoNuevo();
      const emitido = (await emitirResultado(sesion, numero).expect(200))
        .body as CodigoResultadoEmitido;
      const { origen, ruta, codigo } = codigoDe(emitido);
      expect(origen).toBe('https://principal.almacenity.prueba');
      expect(ruta).toBe('/catalogo/resultado');
      const { rows } = await poolPropietario().query<{ creadoEn: Date; venceEn: Date }>(
        `SELECT creado_en AS "creadoEn", vence_en AS "venceEn" FROM codigos_resultado_compra
         WHERE codigo_hash = $1`,
        [calcularHashToken(codigo)],
      );
      expect(rows[0].venceEn.getTime() - rows[0].creadoEn.getTime()).toBe(10 * MINUTO_MS);

      await enTienda(HOST_EMPRESA_B, '/api/catalogo/compra/resultado').send({ codigo }).expect(400);
      const consumido = await enTienda(HOST_PRINCIPAL, '/api/catalogo/compra/resultado')
        .send({ codigo })
        .expect(200);
      expect(consumido.body as ResultadoCompraTienda).toEqual({
        numero,
        estado: 'pendiente',
        total: precioA,
        lineas: 1,
      });
      expect(Object.keys(consumido.body as object).sort()).toEqual([
        'estado',
        'lineas',
        'numero',
        'total',
      ]);
      const repetido = await enTienda(HOST_PRINCIPAL, '/api/catalogo/compra/resultado')
        .send({ codigo })
        .expect(400);
      expect(mensaje(repetido.body)).toBe(MENSAJE_RESULTADO_NO_VALIDO);
    });

    it('emitir otro invalida el anterior sin duplicar el pedido, y uno vencido no sirve', async function () {
      const { sesion, numero } = await pedidoNuevo();
      const primero = codigoDe(
        (await emitirResultado(sesion, numero).expect(200)).body as CodigoResultadoEmitido,
      );
      const segundo = codigoDe(
        (await emitirResultado(sesion, numero).expect(200)).body as CodigoResultadoEmitido,
      );
      await enTienda(HOST_PRINCIPAL, '/api/catalogo/compra/resultado')
        .send({ codigo: primero.codigo })
        .expect(400);
      await poolPropietario().query(
        `UPDATE codigos_resultado_compra SET creado_en = now() - interval '20 minutes',
           vence_en = now() - interval '11 minutes' WHERE codigo_hash = $1`,
        [calcularHashToken(segundo.codigo)],
      );
      await enTienda(HOST_PRINCIPAL, '/api/catalogo/compra/resultado')
        .send({ codigo: segundo.codigo })
        .expect(400);
      const tercero = codigoDe(
        (await emitirResultado(sesion, numero).expect(200)).body as CodigoResultadoEmitido,
      );
      await enTienda(HOST_PRINCIPAL, '/api/catalogo/compra/resultado')
        .send({ codigo: tercero.codigo })
        .expect(200);
      const pedidos = await peticionCentral(app, 'get', '/api/ventas/mis-pedidos', sesion).expect(
        200,
      );
      expect((pedidos.body as PaginaMisPedidos).total).toBe(1);
    });

    it('no emite códigos para pedidos de otra cuenta', async function () {
      const { numero } = await pedidoNuevo();
      const otra = await clienteConPerfil();
      await emitirResultado(otra.sesion, numero).expect(404);
    });

    it('la tienda de otra empresa recibe su propio host', async function () {
      const cuenta = await cuentaNueva(codigoB);
      await guardarPerfil(cuenta.sesion, { nombre: 'Cliente B', direccion: 'Calle B' }).expect(200);
      const precioB = await precioVigente(semillaB.varianteId, codigoB);
      const creado = await peticionCentral(app, 'post', '/api/ventas/pedidos', cuenta.sesion)
        .send({
          lineas: [{ varianteId: semillaB.varianteId, cantidad: 1, precioEsperado: precioB }],
          claveIdempotencia: randomUUID(),
        })
        .expect(201);
      const numero = (creado.body as PedidoCliente).numero;
      pedidosCreados.push({ sesion: cuenta.sesion, numero });
      const { origen, codigo } = codigoDe(
        (await emitirResultado(cuenta.sesion, numero).expect(200)).body as CodigoResultadoEmitido,
      );
      expect(origen).toBe(`https://${HOST_EMPRESA_B}`);
      await enTienda(HOST_PRINCIPAL, '/api/catalogo/compra/resultado').send({ codigo }).expect(400);
      await enTienda(HOST_EMPRESA_B, '/api/catalogo/compra/resultado').send({ codigo }).expect(200);
    });
  });

  describe('reclamo de perfiles creados por la empresa (D137, D151)', function () {
    function reclamar(sesion: SesionCentral, cuerpo: Record<string, unknown>) {
      return peticionCentral(app, 'post', '/api/ventas/compra/reclamos', sesion).send(cuerpo);
    }

    async function casos(usuarioId: number) {
      const { rows } = await poolPropietario().query<{
        clienteId: number | null;
        motivo: string;
        origen: string;
        segunda: boolean;
      }>(
        `SELECT cliente_id AS "clienteId", motivo::text AS motivo, origen::text AS origen,
                requiere_segunda_aprobacion AS segunda
         FROM reclamos_perfil_cliente WHERE usuario_id = $1 ORDER BY id`,
        [usuarioId],
      );
      return rows;
    }

    it('exige confirmación expresa', async function () {
      const { sesion } = await clienteConPerfil();
      await reclamar(sesion, { telefono: `${PREFIJO_TELEFONO}010` }).expect(400);
      await reclamar(sesion, { telefono: `${PREFIJO_TELEFONO}010`, confirmo: false }).expect(400);
    });

    it('con un contacto no verificable deja el perfil separado y registra el caso para revisión', async function () {
      const telefono = `${PREFIJO_TELEFONO}011`;
      const perfil = await prisma.cliente.create({
        data: { empresaId: 1, nombre: 'Perfil a reclamar', telefono, direccion: 'Calle 4' },
      });
      const { sesion, id } = await cuentaNueva();

      const respuesta = await reclamar(sesion, { telefono, confirmo: true }).expect(202);
      expect(respuesta.body).toEqual({ mensaje: MENSAJE_RECLAMO_REGISTRADO });
      expect(await prisma.cliente.findUniqueOrThrow({ where: { id: perfil.id } })).toMatchObject({
        usuarioId: null,
        nombre: 'Perfil a reclamar',
      });
      expect(await casos(id)).toEqual([
        {
          clienteId: perfil.id,
          motivo: 'contacto_no_verificable',
          origen: 'compra',
          segunda: false,
        },
      ]);
      await reclamar(sesion, { telefono, confirmo: true }).expect(202);
      expect(await casos(id)).toHaveLength(1);
      await expect(
        poolPropietario().query(
          "UPDATE reclamos_perfil_cliente SET motivo = 'conflicto' WHERE usuario_id = $1",
          [id],
        ),
      ).rejects.toMatchObject({ code: '23514' });
    });

    it('con un conflicto o sin coincidencia responde igual y no vincula nada', async function () {
      const telefono = `${PREFIJO_TELEFONO}012`;
      const duenoAjeno = await clienteConPerfil();
      await prisma.cliente.update({
        where: { usuarioId: duenoAjeno.id },
        data: { telefono },
      });
      const { sesion, id } = await cuentaNueva();

      const conflicto = await reclamar(sesion, { telefono, confirmo: true }).expect(202);
      const sinCoincidencia = await reclamar(sesion, {
        telefono: `${PREFIJO_TELEFONO}099`,
        confirmo: true,
      }).expect(202);

      expect(conflicto.body).toEqual(sinCoincidencia.body);
      expect(await casos(id)).toEqual([
        {
          clienteId: expect.any(Number) as number,
          motivo: 'conflicto',
          origen: 'compra',
          segunda: false,
        },
        { clienteId: null, motivo: 'sin_coincidencia', origen: 'compra', segunda: false },
      ]);
      expect(await prisma.cliente.count({ where: { usuarioId: id } })).toBe(0);
    });

    it('un perfil de otra empresa con el mismo teléfono no es candidato', async function () {
      const telefono = `${PREFIJO_TELEFONO}013`;
      await prisma.cliente.create({
        data: {
          empresaId: semillaB.empresaId,
          nombre: 'Perfil de B',
          telefono,
          direccion: 'Calle B',
        },
      });
      const { sesion, id } = await cuentaNueva();

      await reclamar(sesion, { telefono, confirmo: true }).expect(202);
      expect(await casos(id)).toEqual([
        { clienteId: null, motivo: 'sin_coincidencia', origen: 'compra', segunda: false },
      ]);
    });
  });

  describe('reclamo con el correo de contacto del perfil (D151, D164, D165)', function () {
    function correoContacto(): string {
      return correoNuevo('contacto');
    }

    function perfilDelPanel(correo: string | null, cambios: object = {}) {
      return prisma.cliente.create({
        data: {
          empresaId: 1,
          nombre: 'Perfil a reclamar',
          telefono: null,
          direccion: 'Calle 4',
          correoContacto: correo,
          ...cambios,
        },
      });
    }

    async function pedirCodigo(sesion: SesionCentral, correo: string) {
      const respuesta = await peticionCentral(
        app,
        'post',
        '/api/ventas/compra/reclamos/correo',
        sesion,
      )
        .send({ correo, confirmo: true })
        .expect(202);
      await tareas.esperar();
      expect(respuesta.body).toEqual({ mensaje: MENSAJE_RECLAMO_CODIGO_SOLICITADO });
    }

    function confirmar(sesion: SesionCentral, correo: string, codigo: string) {
      return peticionCentral(
        app,
        'post',
        '/api/ventas/compra/reclamos/correo/confirmar',
        sesion,
      ).send({ correo, codigo });
    }

    function titular(id: number) {
      return prisma.cliente.findUniqueOrThrow({ where: { id } });
    }

    function casosDe(usuarioId: number) {
      return prisma.reclamoPerfilCliente.findMany({
        where: { usuarioId },
        select: {
          clienteId: true,
          motivo: true,
          requiereSegundaAprobacion: true,
          correoDeclarado: true,
        },
        orderBy: { id: 'asc' },
      });
    }

    it('con el código del contacto vincula un perfil sin pedidos y la cuenta ve los que haga después, sin cambiar sus credenciales', async function () {
      const correo = correoContacto();
      const perfil = await perfilDelPanel(correo);
      const { sesion, id } = await cuentaNueva();
      const cuentaAntes = await prisma.usuario.findUniqueOrThrow({ where: { id } });
      await peticionCentral(app, 'get', '/api/ventas/mis-pedidos/1', sesion).expect(403);

      await peticionCentral(app, 'post', '/api/ventas/compra/reclamos/correo', sesion)
        .send({ correo })
        .expect(400);
      await pedirCodigo(sesion, correo);
      expect((await titular(perfil.id)).usuarioId).toBeNull();
      const respuesta = await confirmar(sesion, correo, codigoRecibido(correo)).expect(200);

      expect(respuesta.body).toEqual({ vinculado: true, mensaje: MENSAJE_PERFIL_VINCULADO });
      const vinculado = await titular(perfil.id);
      expect(vinculado).toMatchObject({ usuarioId: id, nombre: 'Perfil a reclamar' });
      expect(vinculado.correoContactoVerificadoEn).not.toBeNull();
      expect(await prisma.usuario.findUniqueOrThrow({ where: { id } })).toEqual(cuentaAntes);
      const creador = await prisma.usuario.findFirstOrThrow({
        where: { empresaId: 1, rolAsignado: { rolOrigen: 'encargada' } },
      });
      const { rows } = await poolPropietario().query<{ numero: number }>(
        `INSERT INTO pedidos (empresa_id, numero, cliente_id, creado_por, total, actualizado_en)
         SELECT 1, coalesce(max(numero), 0) + 1, $1, $2, 1000, now() FROM pedidos
         WHERE empresa_id = 1 RETURNING numero`,
        [perfil.id, creador.id],
      );
      pedidosCreados.push({ sesion, numero: rows[0].numero });
      const pedidos = await peticionCentral(app, 'get', '/api/ventas/mis-pedidos', sesion).expect(
        200,
      );
      expect(
        (pedidos.body as PaginaMisPedidos).pedidos.map(function (pedido) {
          return pedido.numero;
        }),
      ).toEqual([rows[0].numero]);
      await confirmar(sesion, correo, codigoRecibido(correo)).expect(409);
    });

    it('un código incorrecto, vencido, de otra cuenta o de otra empresa responde el mismo 400 y no vincula', async function () {
      const correo = correoContacto();
      const perfil = await perfilDelPanel(correo);
      const titularCuenta = await cuentaNueva();
      const otraCuenta = await cuentaNueva();
      const deB = await cuentaNueva(codigoB);
      await pedirCodigo(titularCuenta.sesion, correo);
      const codigo = codigoRecibido(correo);
      const malo = codigo === '000000' ? '000001' : '000000';

      const fallos = [
        await confirmar(titularCuenta.sesion, correo, malo),
        await confirmar(otraCuenta.sesion, correo, codigo),
        await confirmar(deB.sesion, correo, codigo),
        await confirmar(titularCuenta.sesion, correoContacto(), codigo),
      ];
      const vencida = await cuentaNueva();
      await pedirCodigo(vencida.sesion, correo);
      await poolPropietario().query(
        `UPDATE codigos_verificacion_cuenta SET creado_en = now() - interval '20 minutes',
           vence_en = now() - interval '11 minutes' WHERE usuario_id = $1
           AND proposito::text = 'reclamo_perfil'`,
        [vencida.id],
      );
      fallos.push(await confirmar(vencida.sesion, correo, codigoRecibido(correo)));

      for (const fallo of fallos) {
        expect(fallo.status).toBe(400);
        expect(mensaje(fallo.body)).toBe(MENSAJE_RECLAMO_CODIGO_NO_VALIDO);
      }
      expect((await titular(perfil.id)).usuarioId).toBeNull();
      await confirmar({ ...titularCuenta.sesion, codigoEmpresa: codigoB }, correo, codigo).expect(
        401,
      );
    });

    it('un perfil de otra empresa con el mismo correo no es candidato', async function () {
      const correo = correoContacto();
      await prisma.cliente.create({
        data: {
          empresaId: semillaB.empresaId,
          nombre: 'Perfil de B',
          direccion: 'Calle B',
          correoContacto: correo,
        },
      });
      const { sesion, id } = await cuentaNueva();

      await pedirCodigo(sesion, correo);

      expect(mensajesPara(buzon, correo)).toHaveLength(0);
      expect(await casosDe(id)).toEqual([
        {
          clienteId: null,
          motivo: 'sin_coincidencia',
          requiereSegundaAprobacion: false,
          correoDeclarado: correo,
        },
      ]);
    });

    it('con varios perfiles del mismo correo o uno inactivo no envía código y deja el caso en conflicto', async function () {
      const repetido = correoContacto();
      const inactivo = correoContacto();
      await perfilDelPanel(repetido);
      await perfilDelPanel(repetido);
      await perfilDelPanel(inactivo, { activo: false });
      const { sesion, id } = await cuentaNueva();

      await pedirCodigo(sesion, repetido);
      await pedirCodigo(sesion, inactivo);

      expect(mensajesPara(buzon, repetido)).toHaveLength(0);
      expect(mensajesPara(buzon, inactivo)).toHaveLength(0);
      expect(
        (await casosDe(id)).map(function (caso) {
          return [caso.motivo, caso.requiereSegundaAprobacion];
        }),
      ).toEqual([
        ['conflicto', false],
        ['conflicto', false],
      ]);
      expect(await prisma.cliente.count({ where: { usuarioId: id } })).toBe(0);
    });

    it('una cuenta con perfil no reclama (D174); si el perfil ya es de otra cuenta, registra el caso con su prueba y no vincula (D171)', async function () {
      const correo = correoContacto();
      const perfil = await perfilDelPanel(correo);
      const conPerfil = await clienteConPerfil();
      const rechazo = await peticionCentral(
        app,
        'post',
        '/api/ventas/compra/reclamos/correo',
        conPerfil.sesion,
      )
        .send({ correo, confirmo: true })
        .expect(409);
      expect(mensaje(rechazo.body)).toBe(MENSAJE_CUENTA_CON_PERFIL);
      await tareas.esperar();
      expect(mensajesPara(buzon, correo)).toHaveLength(0);
      expect(await casosDe(conPerfil.id)).toEqual([]);
      expect((await titular(perfil.id)).usuarioId).toBeNull();

      const primera = await cuentaNueva();
      await pedirCodigo(primera.sesion, correo);
      await confirmar(primera.sesion, correo, codigoRecibido(correo)).expect(200);
      const segunda = await cuentaNueva();
      await pedirCodigo(segunda.sesion, correo);
      const ajeno = await confirmar(segunda.sesion, correo, codigoRecibido(correo)).expect(200);
      expect(ajeno.body).toEqual({ vinculado: false, mensaje: MENSAJE_RECLAMO_REGISTRADO });
      expect((await titular(perfil.id)).usuarioId).toBe(primera.id);
      expect((await casosDe(segunda.id))[0]).toMatchObject({ requiereSegundaAprobacion: false });
      expect(
        await prisma.evidenciaReclamoPerfil.findMany({
          where: { clienteId: perfil.id },
          select: { reclamo: { select: { usuarioId: true } } },
          orderBy: { id: 'asc' },
        }),
      ).toEqual([{ reclamo: { usuarioId: segunda.id } }]);
      await expect(
        poolPropietario().query('UPDATE clientes SET usuario_id = $1 WHERE id = $2', [
          segunda.id,
          perfil.id,
        ]),
      ).rejects.toMatchObject({ code: '23514' });
    });

    it('la base no vincula un perfil sin contacto verificado, por ninguna vía', async function () {
      const perfil = await perfilDelPanel(correoContacto());
      const { id } = await cuentaNueva();
      await expect(
        poolPropietario().query('UPDATE clientes SET usuario_id = $1 WHERE id = $2', [
          id,
          perfil.id,
        ]),
      ).rejects.toMatchObject({ code: '23514' });
    });

    it('dos cuentas que confirman a la vez: solo una queda vinculada y cada código se consume una vez', async function () {
      const correo = correoContacto();
      const perfil = await perfilDelPanel(correo);
      const cuentas = [await cuentaNueva(), await cuentaNueva()];
      const codigosRecibidos: string[] = [];
      for (const cuenta of cuentas) {
        await pedirCodigo(cuenta.sesion, correo);
        codigosRecibidos.push(codigoRecibido(correo));
      }

      const respuestas = await Promise.all([
        confirmar(cuentas[0].sesion, correo, codigosRecibidos[0]),
        confirmar(cuentas[1].sesion, correo, codigosRecibidos[1]),
        confirmar(cuentas[0].sesion, correo, codigosRecibidos[0]),
        confirmar(cuentas[1].sesion, correo, codigosRecibidos[1]),
      ]);

      const vinculadas = respuestas.filter(function (respuesta) {
        return (respuesta.body as { vinculado?: boolean }).vinculado === true;
      });
      expect(vinculadas).toHaveLength(1);
      expect(
        respuestas
          .map(function (respuesta) {
            return respuesta.status;
          })
          .sort(),
      ).toEqual([200, 200, 400, 409]);
      const final = await titular(perfil.id);
      expect([cuentas[0].id, cuentas[1].id]).toContain(final.usuarioId);
    });

    it('si la empresa cambia el correo de contacto después del envío, el código anterior no sirve', async function () {
      const correo = correoContacto();
      const perfil = await perfilDelPanel(correo);
      const { sesion } = await cuentaNueva();
      await pedirCodigo(sesion, correo);
      await prisma.cliente.update({
        where: { id: perfil.id },
        data: { correoContacto: correoContacto() },
      });

      await confirmar(sesion, correo, codigoRecibido(correo)).expect(400);
      expect((await titular(perfil.id)).usuarioId).toBeNull();
    });

    it('el panel guarda el correo de contacto sin tocar la cuenta, y cambiarlo quita la verificación', async function () {
      const correo = correoContacto();
      const perfil = await perfilDelPanel(correo);
      const { sesion, id } = await cuentaNueva();
      await pedirCodigo(sesion, correo);
      await confirmar(sesion, correo, codigoRecibido(correo)).expect(200);
      const cuentaAntes = await prisma.usuario.findUniqueOrThrow({ where: { id } });
      const inicio = await request(app.getHttpServer())
        .post('/api/seguridad/iniciar-sesion')
        .set('Host', HOST_PRINCIPAL)
        .send({ telefono: '3000000001', contrasena: process.env.SEMILLA_DUENO_CONTRASENA })
        .expect(200);
      const token = (inicio.body as RespuestaInicioSesion).tokenAcceso;
      await prisma.rolPermiso.createMany({
        data: [
          {
            empresaId: 1,
            rolId: (
              await prisma.rolEmpresa.findFirstOrThrow({
                where: { empresaId: 1, rolOrigen: 'encargada' },
              })
            ).id,
            permiso: 'clientes.gestionar',
          },
        ],
        skipDuplicates: true,
      });
      try {
        const nuevo = correoContacto();
        const editado = await request(app.getHttpServer())
          .patch(`/api/ventas/clientes/${perfil.id}`)
          .set('Host', HOST_PRINCIPAL)
          .set('Authorization', `Bearer ${token}`)
          .send({ correoContacto: nuevo.toUpperCase() })
          .expect(200);
        expect(editado.body).toMatchObject({
          correoContacto: nuevo,
          correoContactoVerificado: false,
        });
        const creado = await request(app.getHttpServer())
          .post('/api/ventas/clientes')
          .set('Host', HOST_PRINCIPAL)
          .set('Authorization', `Bearer ${token}`)
          .send({
            nombre: 'Perfil del panel',
            telefono: `${PREFIJO_TELEFONO}050`,
            direccion: 'Calle 1',
            correoContacto: correoContacto(),
          })
          .expect(201);
        expect(creado.body).toMatchObject({ tieneCuenta: false, correoContactoVerificado: false });
      } finally {
        await prisma.rolPermiso.deleteMany({
          where: {
            empresaId: 1,
            permiso: 'clientes.gestionar',
            rol: { rolOrigen: 'encargada' },
          },
        });
      }
      expect(await prisma.usuario.findUniqueOrThrow({ where: { id } })).toEqual(cuentaAntes);
      expect(await prisma.mfaTotpCuenta.count({ where: { usuarioId: id } })).toBe(0);
    });
  });

  describe('la compra solo usa el dominio central y falla cerrada (D169)', function () {
    async function estadoPublico(host = HOST_PRINCIPAL) {
      const respuesta = await request(app.getHttpServer())
        .get('/api/configuracion/publica')
        .set('Host', host)
        .expect(200);
      return (respuesta.body as { compraCentral: string }).compraCentral;
    }

    it('el registro heredado ya no existe y el pedido heredado de la tienda responde 403 sin crear nada (D169, D249)', async function () {
      const telefono = `${PREFIJO_TELEFONO}077`;
      await enTienda(HOST_PRINCIPAL, '/api/seguridad/registro')
        .send({ nombre: 'Local', telefono, direccion: 'Calle 1', contrasena: CONTRASENA })
        .expect(404);
      expect(await prisma.usuario.count({ where: { telefono } })).toBe(0);

      const inicio = await enTienda(HOST_PRINCIPAL, '/api/seguridad/iniciar-sesion')
        .send({ telefono: '3000000004', contrasena: process.env.SEMILLA_DUENO_CONTRASENA })
        .expect(200);
      const pedidos = await prisma.pedido.count({ where: { empresaId: 1 } });
      const pedido = await enTienda(HOST_PRINCIPAL, '/api/ventas/pedidos')
        .set('Authorization', `Bearer ${(inicio.body as RespuestaInicioSesion).tokenAcceso}`)
        .send({
          lineas: [{ varianteId: varianteA, cantidad: 1, precioEsperado: precioA }],
          claveIdempotencia: randomUUID(),
        })
        .expect(403);
      expect(mensaje(pedido.body)).toBe(MENSAJE_COMPRA_SOLO_CENTRAL);
      expect(await prisma.pedido.count({ where: { empresaId: 1 } })).toBe(pedidos);
    });

    it.each(['DOMINIO_PUBLICO', 'LIMITES_CUENTAS_INICIO_SESION_POR_IP'])(
      'sin %s no ofrece ni emite la continuación y no reactiva el flujo local',
      async function (variable) {
        const anterior = process.env[variable];
        process.env[variable] = '';
        try {
          const traspaso = await emitirTraspaso();
          expect(traspaso.status).toBe(503);
          await enTienda(HOST_PRINCIPAL, '/api/seguridad/registro')
            .send({
              nombre: 'Local',
              telefono: `${PREFIJO_TELEFONO}078`,
              direccion: 'Calle 1',
              contrasena: CONTRASENA,
            })
            .expect(404);
          expect(await estadoPublico()).toBe('no_disponible');
        } finally {
          process.env[variable] = anterior;
        }
        expect(await estadoPublico()).toBe('disponible');
      },
    );
  });
});
