import 'dotenv/config';
import { randomBytes, randomUUID } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import type {
  CodigoResultadoEmitido,
  CondicionesRegistroCliente,
  EstadoPerfilCompra,
  EstadoPromociones,
  PaginaMisPedidos,
  PedidoCliente,
  ResultadoCompraTienda,
  TraspasoCompraConsumido,
  TraspasoCompraEmitido,
  VarianteCarrito,
} from '@almacenity/tipos';
import { AppModule } from './../src/app.module';
import { BuzonLocalCorreo } from './../src/comun/correo/buzon-local-correo';
import { CORREO_TRANSACCIONAL } from './../src/comun/correo/correo-transaccional';
import { configurarAplicacion } from './../src/comun/configurar-aplicacion';
import type { PrismaClient } from './../src/generated/prisma/client';
import { calcularHashToken } from './../src/plataforma/verificacion-correo/token-verificacion';
import { TareasCuentasService } from './../src/seguridad/cuentas/tareas-cuentas';
import {
  MENSAJE_CODIGO_NO_VALIDO,
  MENSAJE_REGISTRO_SOLICITADO,
} from './../src/seguridad/registro-clientes/reglas-registro-clientes';
import { MENSAJE_SIN_CLIENTE } from './../src/ventas/ventas.service';
import {
  MENSAJE_PERFIL_INACTIVO,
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
  entrarCentral,
  esperarMensaje,
  mensajesPara,
  peticionCentral,
  type SesionCentral,
} from './cuentas-e2e';
import { hostDeEmpresa, TEXTOS_LEGALES_E2E } from './dominio-e2e';
import { clientePropietario, poolPropietario } from './propietario';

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

  async function registrar(codigoEmpresa: string, correo: string, contrasena = CONTRASENA) {
    const respuesta = await peticionCentral(app, 'post', '/api/seguridad/registro-cliente')
      .send({ codigoEmpresa, nombre: 'Cliente de compra e2e', correo, contrasena })
      .expect(202);
    await tareas.esperar();
    return respuesta;
  }

  function verificar(
    codigoEmpresa: string,
    correo: string,
    codigo: string,
    extra: Record<string, unknown> = {},
  ) {
    return peticionCentral(app, 'post', '/api/seguridad/registro-cliente/verificar').send({
      codigoEmpresa,
      correo,
      contrasena: CONTRASENA,
      codigo,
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
    const verificada = await verificar(codigoEmpresa, correo, codigoRecibido(correo), extra).expect(
      200,
    );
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
      expect(respuesta.body).toMatchObject({ compraCentral: true });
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
    it('las condiciones del registro son las vigentes, con promociones aparte, y solo en el dominio central', async function () {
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
      expect(condiciones.promociones).toEqual({
        canal: 'correo',
        version: VERSION_PROMOCIONES,
        url: 'https://app.almacenity.prueba/textos/promociones',
      });
      await request(app.getHttpServer())
        .post('/api/seguridad/registro-cliente/condiciones')
        .set('Host', HOST_PRINCIPAL)
        .send({})
        .expect(404);
    });

    it('crea una cuenta pendiente de esa empresa y la activa al verificar el código con las aceptaciones', async function () {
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
      }>(
        `SELECT activo, activada_en AS "activadaEn", correo_verificado_en AS verificado, clase::text AS clase,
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
      });
      await entrarCentral(app, codigoA, correo, CONTRASENA).expect(401);

      const verificada = await verificar(codigoA, correo, codigoRecibido(correo)).expect(200);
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

    it('un código incorrecto no activa y el límite por cuenta frena los reintentos (D80)', async function () {
      const correo = correoNuevo();
      await registrar(codigoA, correo);
      const codigo = codigoRecibido(correo);
      const otro = codigo === '000000' ? '000001' : '000000';

      for (let intento = 0; intento < 3; intento += 1) {
        const fallo = await verificar(codigoA, correo, otro).expect(400);
        expect(mensaje(fallo.body)).toBe(MENSAJE_CODIGO_NO_VALIDO);
      }
      await verificar(codigoA, correo, codigo).expect(429);
      const { rows } = await poolPropietario().query<{ activo: boolean; intentos: number }>(
        `SELECT u.activo, c.intentos FROM usuarios u
         JOIN codigos_verificacion_cuenta c ON c.usuario_id = u.id WHERE u.correo = $1`,
        [correo],
      );
      expect(rows).toEqual([{ activo: false, intentos: 3 }]);
    });

    it('el quinto intento fallido invalida el código', async function () {
      const correo = correoNuevo();
      await registrar(codigoA, correo);
      const codigo = codigoRecibido(correo);
      const otro = codigo === '000000' ? '000001' : '000000';
      await poolPropietario().query(
        `UPDATE codigos_verificacion_cuenta SET intentos = 4
         WHERE usuario_id = (SELECT id FROM usuarios WHERE correo = $1)`,
        [correo],
      );

      await verificar(codigoA, correo, otro).expect(400);
      const { rows } = await poolPropietario().query<{ invalidado: Date | null; intentos: number }>(
        `SELECT invalidado_en AS invalidado, intentos FROM codigos_verificacion_cuenta
         WHERE usuario_id = (SELECT id FROM usuarios WHERE correo = $1)`,
        [correo],
      );
      expect(rows).toHaveLength(1);
      expect(rows[0].intentos).toBe(5);
      expect(rows[0].invalidado).not.toBeNull();
    });

    it('un código usado no se reutiliza y pedir otro invalida el anterior', async function () {
      const correo = correoNuevo();
      await registrar(codigoA, correo);
      const primero = codigoRecibido(correo);
      await registrar(codigoA, correo);
      const segundo = codigoRecibido(correo);
      const { rows } = await poolPropietario().query<{ pendientes: number }>(
        `SELECT count(*)::int AS pendientes FROM codigos_verificacion_cuenta
         WHERE usuario_id = (SELECT id FROM usuarios WHERE correo = $1)
           AND usado_en IS NULL AND invalidado_en IS NULL`,
        [correo],
      );
      expect(rows[0].pendientes).toBe(1);
      if (primero !== segundo) {
        await verificar(codigoA, correo, primero).expect(400);
      }
      await verificar(codigoA, correo, segundo).expect(200);
      await verificar(codigoA, correo, segundo).expect(400);
    });

    it('un código vencido no sirve', async function () {
      const correo = correoNuevo();
      await registrar(codigoA, correo);
      await poolPropietario().query(
        `UPDATE codigos_verificacion_cuenta SET creado_en = now() - interval '20 minutes',
           vence_en = now() - interval '11 minutes'
         WHERE usuario_id = (SELECT id FROM usuarios WHERE correo = $1)`,
        [correo],
      );

      await verificar(codigoA, correo, codigoRecibido(correo)).expect(400);
    });

    it('el código no activa una cuenta del mismo correo en otra empresa: las cuentas son por empresa', async function () {
      const correo = correoNuevo();
      await registrar(codigoA, correo);
      const codigo = codigoRecibido(correo);

      await verificar(codigoB, correo, codigo).expect(400);
      await registrar(codigoB, correo);
      const codigoDeB = codigoRecibido(correo);
      await verificar(codigoB, correo, codigoDeB).expect(200);
      const { rows: soloB } = await poolPropietario().query<{ empresaId: number; activo: boolean }>(
        'SELECT empresa_id AS "empresaId", activo FROM usuarios WHERE correo = $1 ORDER BY empresa_id',
        [correo],
      );
      expect(soloB).toEqual([
        { empresaId: 1, activo: false },
        { empresaId: semillaB.empresaId, activo: true },
      ]);
      await verificar(codigoA, correo, codigo).expect(200);
      const { rows } = await poolPropietario().query<{ empresaId: number; activo: boolean }>(
        'SELECT empresa_id AS "empresaId", activo FROM usuarios WHERE correo = $1 ORDER BY empresa_id',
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
      expect(PATRON_CODIGO.test(recibidos[recibidos.length - 1].texto)).toBe(false);
      const { rows } = await poolPropietario().query<{ id: number }>(
        'SELECT id FROM usuarios WHERE correo = $1',
        [correo],
      );
      expect(rows).toEqual([{ id }]);
      await verificar(codigoA, correo, '123456').expect(400);
    });

    it('la autorización de promociones es opcional, separada, con la versión aceptada y retirable (D79, D141)', async function () {
      const sinPromociones = await cuentaNueva();
      const consulta = await peticionCentral(
        app,
        'get',
        '/api/seguridad/promociones',
        sinPromociones.sesion,
      ).expect(200);
      expect(consulta.body as EstadoPromociones).toMatchObject({
        autorizada: false,
        texto: { canal: 'correo', version: VERSION_PROMOCIONES },
      });

      const correo = correoNuevo();
      await registrar(codigoA, correo);
      await verificar(codigoA, correo, codigoRecibido(correo), { promociones: 'otra' }).expect(409);
      const conPromociones = await verificar(codigoA, correo, codigoRecibido(correo), {
        promociones: VERSION_PROMOCIONES,
      }).expect(200);
      const sesion: SesionCentral = {
        cookie: cookieDeSesionCentral(conPromociones) as string,
        codigoEmpresa: codigoA,
      };
      const autorizada = await peticionCentral(app, 'get', '/api/seguridad/promociones', sesion);
      expect(autorizada.body as EstadoPromociones).toMatchObject({
        autorizada: true,
        version: VERSION_PROMOCIONES,
      });

      await peticionCentral(app, 'post', '/api/seguridad/promociones/retirar', sesion).expect(200);
      const { rows } = await poolPropietario().query<{ retirada: Date | null; version: string }>(
        `SELECT p.retirada_en AS retirada, p.version FROM autorizaciones_promociones p
         JOIN usuarios u ON u.id = p.usuario_id WHERE u.correo = $1`,
        [correo],
      );
      expect(rows).toHaveLength(1);
      expect(rows[0].version).toBe(VERSION_PROMOCIONES);
      expect(rows[0].retirada).not.toBeNull();
      await expect(
        poolPropietario().query(
          'UPDATE autorizaciones_promociones SET retirada_en = NULL WHERE version = $1',
          [VERSION_PROMOCIONES],
        ),
      ).rejects.toMatchObject({ code: '23514' });

      await peticionCentral(
        app,
        'post',
        '/api/seguridad/promociones/autorizar',
        sinPromociones.sesion,
      )
        .send({ version: VERSION_PROMOCIONES })
        .expect(200);
    });
  });

  describe('perfil de cliente y pedido en el dominio central (D64, D73, D110)', function () {
    it('exige el perfil antes del pedido; el teléfono es opcional', async function () {
      const { sesion } = await cuentaNueva();
      const vacio = await peticionCentral(app, 'get', '/api/ventas/compra/perfil', sesion).expect(
        200,
      );
      expect(vacio.body as EstadoPerfilCompra).toEqual({ perfil: null });
      const sinPerfil = await pedir(sesion);
      expect(sinPerfil.status).toBe(403);
      expect(mensaje(sinPerfil.body)).toBe(MENSAJE_SIN_CLIENTE);

      await guardarPerfil(sesion, { nombre: 'Ana' }).expect(400);
      await guardarPerfil(sesion, { nombre: '   ', direccion: 'Calle 1' }).expect(400);
      const guardado = await guardarPerfil(sesion, {
        nombre: 'Ana Compra',
        direccion: 'Calle 8 # 1-2',
      }).expect(200);
      expect(guardado.body as EstadoPerfilCompra).toEqual({
        perfil: { nombre: 'Ana Compra', telefono: null, direccion: 'Calle 8 # 1-2', activo: true },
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

    it('un teléfono que ya está en otro perfil responde 409 sin vincularlo', async function () {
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
      expect(JSON.stringify(respuesta.body)).not.toContain('Perfil del panel');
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
      }>(
        `SELECT cliente_id AS "clienteId", motivo::text AS motivo, origen::text AS origen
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
      const { sesion, id } = await clienteConPerfil();

      const respuesta = await reclamar(sesion, { telefono, confirmo: true }).expect(202);
      expect(respuesta.body).toEqual({ mensaje: MENSAJE_RECLAMO_REGISTRADO });
      expect(await prisma.cliente.findUniqueOrThrow({ where: { id: perfil.id } })).toMatchObject({
        usuarioId: null,
        nombre: 'Perfil a reclamar',
      });
      expect(await casos(id)).toEqual([
        { clienteId: perfil.id, motivo: 'contacto_no_verificable', origen: 'compra' },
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
      const { sesion, id } = await clienteConPerfil();

      const conflicto = await reclamar(sesion, { telefono, confirmo: true }).expect(202);
      const sinCoincidencia = await reclamar(sesion, {
        telefono: `${PREFIJO_TELEFONO}099`,
        confirmo: true,
      }).expect(202);

      expect(conflicto.body).toEqual(sinCoincidencia.body);
      expect(await casos(id)).toEqual([
        { clienteId: expect.any(Number) as number, motivo: 'conflicto', origen: 'compra' },
        { clienteId: null, motivo: 'sin_coincidencia', origen: 'compra' },
      ]);
      expect(await prisma.cliente.count({ where: { usuarioId: id } })).toBe(1);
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
      const { sesion, id } = await clienteConPerfil();

      await reclamar(sesion, { telefono, confirmo: true }).expect(202);
      expect(await casos(id)).toEqual([
        { clienteId: null, motivo: 'sin_coincidencia', origen: 'compra' },
      ]);
    });
  });
});
