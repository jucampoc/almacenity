import './compra-local';
import 'dotenv/config';
import { randomUUID } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test, TestingModule } from '@nestjs/testing';
import request, { type Response } from 'supertest';
import type {
  DetallePedidoEmpleado,
  FacturaEmpleado,
  PedidoCliente,
  RespuestaInicioSesion,
} from '@almacenity/tipos';
import { AppModule } from './../src/app.module';
import { EMPRESA_INICIAL_ID } from './../src/comun/contexto/contexto-peticion';
import { configurarAplicacion } from './../src/comun/configurar-aplicacion';
import {
  HOST_EMPRESA_B,
  CONTRASENA_EMPRESA_B,
  limpiarEmpresaB,
  sembrarEmpresaB,
  type SemillaEmpresaB,
} from './aislamiento/semilla-empresa-b';
import {
  crearCadena,
  enTransaccionSqlRevertida,
  insertar,
  probarInsercion,
} from './aislamiento/sql-revertido';
import type { PrismaClient } from './../src/generated/prisma/client';
import { clientePropietario, poolPropietario, usuarioDeEmpresaInicial } from './propietario';
import { hostDeToken } from './dominio-e2e';

const CONTRASENA_A = process.env.SEMILLA_DUENO_CONTRASENA as string;
const PREFIJO = 'NUMEMP-';
const PRECIO = 12000;
const CODIGO_UNICO = '23505';
const MARCA_PEDIDO = 'Pedido de prueba de numeración por empresa';

interface Sesiones {
  encargada: string;
  cliente: string;
}

function esperar(milisegundos: number): Promise<void> {
  return new Promise(function (resolver) {
    setTimeout(resolver, milisegundos);
  });
}

async function conLimite<T>(promesa: Promise<T>, milisegundos: number): Promise<T | null> {
  let temporizador: NodeJS.Timeout | undefined;
  const limite = new Promise<null>(function (resolver) {
    temporizador = setTimeout(function () {
      resolver(null);
    }, milisegundos);
  });
  try {
    return await Promise.race([promesa, limite]);
  } finally {
    clearTimeout(temporizador);
  }
}

describe('Numeración de pedidos y facturas por empresa (e2e)', function () {
  let app: NestExpressApplication;
  let prisma: PrismaClient;
  let semilla: SemillaEmpresaB;
  let sesionesA: Sesiones;
  let sesionesB: Sesiones;
  let clienteA: number;
  let varianteA: number;
  let encargadaA: number;
  let historicos: {
    pedidos: { id: number; numero: number }[];
    facturas: { id: number; numero: number }[];
  };

  async function entrar(telefono: string, contrasena: string, host?: string): Promise<string> {
    const peticion = request(app.getHttpServer()).post('/api/seguridad/iniciar-sesion');
    const respuesta = await (host ? peticion.set('Host', host) : peticion)
      .send({ telefono, contrasena })
      .expect(200);
    return (respuesta.body as RespuestaInicioSesion).tokenAcceso;
  }

  function como(token: string, metodo: 'get' | 'post', ruta: string) {
    return request(app.getHttpServer())
      [metodo](ruta)
      .set('Authorization', `Bearer ${token}`)
      .set('Host', hostDeToken(token));
  }

  function pedirEnA() {
    return como(sesionesA.encargada, 'post', '/api/ventas/pedidos/por-cliente').send({
      clienteId: clienteA,
      lineas: [{ varianteId: varianteA, cantidad: 1, precioEsperado: PRECIO }],
      claveIdempotencia: randomUUID(),
    });
  }

  function pedirEnB() {
    return como(sesionesB.cliente, 'post', '/api/ventas/pedidos').send({
      lineas: [{ varianteId: semilla.varianteId, cantidad: 1, precioEsperado: 10000 }],
      claveIdempotencia: randomUUID(),
    });
  }

  async function crearEnA(): Promise<number> {
    const respuesta = await pedirEnA().expect(201);
    return (respuesta.body as PedidoCliente).numero;
  }

  async function crearEnB(): Promise<number> {
    const respuesta = await pedirEnB().expect(201);
    return (respuesta.body as PedidoCliente).numero;
  }

  async function detalle(token: string, numero: number): Promise<DetallePedidoEmpleado> {
    const respuesta = await como(token, 'get', `/api/ventas/pedidos/${numero}`).expect(200);
    return respuesta.body as DetallePedidoEmpleado;
  }

  async function facturar(token: string, numero: number) {
    const pedido = await detalle(token, numero);
    return como(token, 'post', `/api/ventas/pedidos/${numero}/facturar`).send({
      formaPago: 'contado',
      versionEsperada: pedido.version,
    });
  }

  async function numeroFactura(token: string, numero: number): Promise<number> {
    const respuesta = await facturar(token, numero);
    expect(respuesta.status).toBe(201);
    return (respuesta.body as FacturaEmpleado).numero;
  }

  async function mayor(tabla: 'pedidos' | 'facturas', empresaId: number): Promise<number> {
    const [fila] = await prisma.$queryRawUnsafe<{ mayor: number }[]>(
      `SELECT coalesce(max("numero"), 0)::int AS "mayor" FROM "${tabla}" WHERE "empresa_id" = $1`,
      empresaId,
    );
    return fila.mayor;
  }

  async function numerosPropios(tabla: 'pedidos' | 'facturas') {
    return prisma.$queryRawUnsafe<{ id: number; numero: number }[]>(
      `SELECT "id", "numero" FROM "${tabla}" WHERE "empresa_id" = $1 ORDER BY "id"`,
      EMPRESA_INICIAL_ID,
    );
  }

  async function insertarPedido(empresaId: number, numero: number): Promise<number> {
    const propio = empresaId === EMPRESA_INICIAL_ID;
    const pedido = await prisma.pedido.create({
      data: {
        empresaId,
        numero,
        clienteId: propio ? clienteA : semilla.clienteId,
        creadoPorId: propio ? encargadaA : semilla.usuarios.encargada.id,
        total: 0,
        nota: MARCA_PEDIDO,
      },
    });
    return pedido.id;
  }

  async function igualarPedidos(empresaId: number, numero: number): Promise<void> {
    const actual = await mayor('pedidos', empresaId);
    expect(numero).toBeGreaterThanOrEqual(actual);
    if (numero > actual) {
      await insertarPedido(empresaId, numero);
    }
  }

  async function igualarFacturas(empresaId: number, numero: number): Promise<void> {
    const actual = await mayor('facturas', empresaId);
    expect(numero).toBeGreaterThanOrEqual(actual);
    if (numero > actual) {
      const pedidoId = await insertarPedido(empresaId, (await mayor('pedidos', empresaId)) + 1);
      await prisma.factura.create({
        data: { empresaId, numero, pedidoId, formaPago: 'contado', total: 0, saldo: 0 },
      });
    }
  }

  async function limpiarA() {
    const pedidos = await prisma.pedido.findMany({
      where: {
        empresaId: EMPRESA_INICIAL_ID,
        OR: [
          { nota: MARCA_PEDIDO },
          { detalles: { some: { variante: { producto: { codigo: { startsWith: PREFIJO } } } } } },
        ],
      },
      select: { id: true },
    });
    const ids = pedidos.map(function (pedido) {
      return pedido.id;
    });
    await prisma.facturaCuota.deleteMany({ where: { factura: { pedidoId: { in: ids } } } });
    await prisma.factura.deleteMany({ where: { pedidoId: { in: ids } } });
    await prisma.pedidoDetalle.deleteMany({ where: { pedidoId: { in: ids } } });
    await prisma.pedido.deleteMany({ where: { id: { in: ids } } });
    const producto = { codigo: { startsWith: PREFIJO } };
    await prisma.precio.deleteMany({ where: { producto } });
    await prisma.variante.deleteMany({ where: { producto } });
    await prisma.producto.deleteMany({ where: producto });
  }

  beforeAll(async function () {
    const modulo: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = modulo.createNestApplication<NestExpressApplication>();
    configurarAplicacion(app);
    await app.init();
    prisma = clientePropietario();
    await limpiarA();
    historicos = {
      pedidos: await numerosPropios('pedidos'),
      facturas: await numerosPropios('facturas'),
    };
    semilla = await sembrarEmpresaB(prisma);

    encargadaA = (
      await prisma.usuario.findUniqueOrThrow({ where: usuarioDeEmpresaInicial('3000000001') })
    ).id;
    const usuarioClienteA = await prisma.usuario.findUniqueOrThrow({
      where: usuarioDeEmpresaInicial('3000000004'),
    });
    clienteA = (await prisma.cliente.findFirstOrThrow({ where: { usuarioId: usuarioClienteA.id } }))
      .id;
    const categoria = await prisma.categoria.findFirstOrThrow({
      where: { empresaId: EMPRESA_INICIAL_ID },
      orderBy: { id: 'asc' },
    });
    const producto = await prisma.producto.create({
      data: {
        empresaId: EMPRESA_INICIAL_ID,
        codigo: `${PREFIJO}1`,
        nombre: 'Producto de numeración por empresa',
        categoriaId: categoria.id,
        variantes: { create: { nombre: 'Única', stockActual: 100, costoPromedio: 5000 } },
        precios: {
          create: {
            precio: PRECIO,
            vigenteDesde: new Date(Date.now() - 86400000),
            usuarioId: encargadaA,
          },
        },
      },
      include: { variantes: true },
    });
    varianteA = producto.variantes[0].id;
    await prisma.variante.update({ where: { id: semilla.varianteId }, data: { stockActual: 100 } });

    sesionesA = {
      encargada: await entrar('3000000001', CONTRASENA_A),
      cliente: await entrar('3000000004', CONTRASENA_A),
    };
    sesionesB = {
      encargada: await entrar(
        semilla.usuarios.encargada.telefono,
        CONTRASENA_EMPRESA_B,
        HOST_EMPRESA_B,
      ),
      cliente: await entrar(
        semilla.usuarios.cliente.telefono,
        CONTRASENA_EMPRESA_B,
        HOST_EMPRESA_B,
      ),
    };
  });

  afterAll(async function () {
    await limpiarA();
    await limpiarEmpresaB(prisma);
    await app.close();
  });

  describe('restricciones en la base', function () {
    it('el mismo número de pedido y de factura puede existir en dos empresas, pero no repetirse dentro de una', async function () {
      await enTransaccionSqlRevertida(async function (cliente) {
        const usuarioA = (
          await prisma.usuario.findUniqueOrThrow({ where: usuarioDeEmpresaInicial('3000000001') })
        ).id;
        const cadenaA = await crearCadena(cliente, EMPRESA_INICIAL_ID, usuarioA, 'NumA');
        const cadenaB = await crearCadena(
          cliente,
          semilla.empresaId,
          semilla.usuarios.encargada.id,
          'NumB',
        );
        const pedido = function (cadena: typeof cadenaA, numero: number) {
          return {
            empresa_id: cadena.empresaId,
            numero,
            cliente_id: cadena.cliente.id,
            creado_por: cadena.pedido.creado_por,
          };
        };
        const factura = function (cadena: typeof cadenaA, pedidoId: number, numero: number) {
          return {
            empresa_id: cadena.empresaId,
            numero,
            pedido_id: pedidoId,
            forma_pago: 'contado',
            total: 1000,
            saldo: 1000,
          };
        };
        const numero = 900001;

        const pedidoA = await insertar(cliente, 'pedidos', pedido(cadenaA, numero));
        const pedidoB = await insertar(cliente, 'pedidos', pedido(cadenaB, numero));
        const otroB = await insertar(cliente, 'pedidos', pedido(cadenaB, numero + 1));
        const pedidoRepetido = await probarInsercion(cliente, 'pedidos', pedido(cadenaB, numero));
        await insertar(cliente, 'facturas', factura(cadenaA, pedidoA.id, numero));
        await insertar(cliente, 'facturas', factura(cadenaB, pedidoB.id, numero));
        const facturaRepetida = await probarInsercion(
          cliente,
          'facturas',
          factura(cadenaB, otroB.id, numero),
        );
        const repetidaEnA = await probarInsercion(
          cliente,
          'facturas',
          factura(cadenaA, cadenaA.pedidoLibre.id, numero),
        );

        expect(pedidoRepetido?.code).toBe(CODIGO_UNICO);
        expect(pedidoRepetido?.constraint).toBe('pedidos_empresa_id_numero_key');
        for (const error of [facturaRepetida, repetidaEnA]) {
          expect(error?.code).toBe(CODIGO_UNICO);
          expect(error?.constraint).toBe('facturas_empresa_id_numero_key');
        }
      });
    });

    it('la unicidad es por (empresa_id, numero) y el número del pedido ya no tiene secuencia global', async function () {
      const indices = await prisma.$queryRawUnsafe<{ indice: string; definicion: string }[]>(
        `SELECT "indexname" AS "indice", "indexdef" AS "definicion" FROM pg_indexes
         WHERE "schemaname" = 'public' AND "tablename" IN ('pedidos', 'facturas')
           AND "indexdef" LIKE '%(%numero%)%' AND "indexdef" LIKE 'CREATE UNIQUE%'
         ORDER BY 1`,
      );
      const [columna] = await prisma.$queryRawUnsafe<{ omision: string | null }[]>(
        `SELECT "column_default" AS "omision" FROM information_schema.columns
         WHERE "table_name" = 'pedidos' AND "column_name" = 'numero'`,
      );
      const secuencias = await prisma.$queryRawUnsafe<unknown[]>(
        `SELECT 1 FROM pg_class WHERE "relkind" = 'S' AND "relname" = 'pedidos_numero_seq'`,
      );

      expect(indices).toEqual([
        {
          indice: 'facturas_empresa_id_numero_key',
          definicion:
            'CREATE UNIQUE INDEX facturas_empresa_id_numero_key ON public.facturas USING btree (empresa_id, numero)',
        },
        {
          indice: 'pedidos_empresa_id_numero_key',
          definicion:
            'CREATE UNIQUE INDEX pedidos_empresa_id_numero_key ON public.pedidos USING btree (empresa_id, numero)',
        },
      ]);
      expect(columna.omision).toBeNull();
      expect(secuencias).toEqual([]);
    });
  });

  describe('asignación por la API', function () {
    it('cada empresa numera desde su propio máximo y puede repetir el número de la otra', async function () {
      const empresaB = semilla.empresaId;
      const primeroEnA =
        (await mayor('pedidos', EMPRESA_INICIAL_ID)) >= (await mayor('pedidos', empresaB));
      const [primera, segunda] = primeroEnA
        ? [EMPRESA_INICIAL_ID, empresaB]
        : [empresaB, EMPRESA_INICIAL_ID];
      const crear = function (empresaId: number) {
        return empresaId === EMPRESA_INICIAL_ID ? crearEnA() : crearEnB();
      };
      const sesion = function (empresaId: number) {
        return empresaId === EMPRESA_INICIAL_ID ? sesionesA.encargada : sesionesB.encargada;
      };

      const mayorPrimera = await mayor('pedidos', primera);
      const numero = await crear(primera);
      expect(numero).toBe(mayorPrimera + 1);
      await igualarPedidos(segunda, numero - 1);
      expect(await crear(segunda)).toBe(numero);

      const pedidoComoA = await detalle(sesionesA.encargada, numero);
      const pedidoComoB = await detalle(sesionesB.encargada, numero);
      expect(pedidoComoA.cliente.id).toBe(clienteA);
      expect(pedidoComoB.cliente.id).toBe(semilla.clienteId);

      const primeraFactura =
        (await mayor('facturas', EMPRESA_INICIAL_ID)) >= (await mayor('facturas', empresaB))
          ? EMPRESA_INICIAL_ID
          : empresaB;
      const segundaFactura = primeraFactura === EMPRESA_INICIAL_ID ? empresaB : EMPRESA_INICIAL_ID;
      const mayorFactura = await mayor('facturas', primeraFactura);
      const factura = await numeroFactura(sesion(primeraFactura), numero);
      expect(factura).toBe(mayorFactura + 1);
      await igualarFacturas(segundaFactura, factura - 1);
      expect(await numeroFactura(sesion(segundaFactura), numero)).toBe(factura);

      const facturaComoA = await como(
        sesionesA.encargada,
        'get',
        `/api/ventas/facturas/${factura}`,
      ).expect(200);
      const facturaComoB = await como(
        sesionesB.encargada,
        'get',
        `/api/ventas/facturas/${factura}`,
      ).expect(200);
      expect((facturaComoA.body as FacturaEmpleado).pedido.numero).toBe(numero);
      expect((facturaComoA.body as FacturaEmpleado).cliente.id).toBe(clienteA);
      expect((facturaComoB.body as FacturaEmpleado).pedido.numero).toBe(numero);
      expect((facturaComoB.body as FacturaEmpleado).cliente.id).toBe(semilla.clienteId);
    });

    it('el siguiente número sale del máximo de la empresa, aunque la otra tenga números mayores', async function () {
      const mayorA = await mayor('pedidos', EMPRESA_INICIAL_ID);
      await insertarPedido(semilla.empresaId, mayorA + 500);

      const numeroB = await crearEnB();
      const numeroA = await crearEnA();

      expect(numeroB).toBe(mayorA + 501);
      expect(numeroA).toBe(mayorA + 1);
    });

    it('solicitudes concurrentes de la misma empresa reciben pedidos y facturas con números distintos y consecutivos', async function () {
      const mayorPedido = await mayor('pedidos', EMPRESA_INICIAL_ID);
      const respuestas = await Promise.all(
        Array.from({ length: 6 }, function () {
          return pedirEnA();
        }),
      );
      const numeros = respuestas
        .map(function (respuesta) {
          expect(respuesta.status).toBe(201);
          return (respuesta.body as PedidoCliente).numero;
        })
        .sort(function (a, b) {
          return a - b;
        });

      expect(numeros).toEqual(
        [1, 2, 3, 4, 5, 6].map(function (paso) {
          return mayorPedido + paso;
        }),
      );

      const mayorFactura = await mayor('facturas', EMPRESA_INICIAL_ID);
      const facturas = await Promise.all(
        numeros.map(function (numero) {
          return facturar(sesionesA.encargada, numero);
        }),
      );
      const numerosFactura = facturas
        .map(function (respuesta) {
          expect(respuesta.status).toBe(201);
          return (respuesta.body as FacturaEmpleado).numero;
        })
        .sort(function (a, b) {
          return a - b;
        });

      expect(numerosFactura).toEqual(
        [1, 2, 3, 4, 5, 6].map(function (paso) {
          return mayorFactura + paso;
        }),
      );
    });

    it('el bloqueo de numeración de una empresa no detiene a la otra ni altera sus números', async function () {
      const mayorA = await mayor('pedidos', EMPRESA_INICIAL_ID);
      const mayorB = await mayor('pedidos', semilla.empresaId);
      const bloqueo = await poolPropietario().connect();
      let pendienteA: Promise<Response> | undefined;
      let terminoA = false;
      try {
        await bloqueo.query('BEGIN');
        await bloqueo.query(
          "SELECT pg_advisory_xact_lock(hashtextextended('pedidos.numero'::text, $1::bigint))",
          [EMPRESA_INICIAL_ID],
        );

        const respuestaB = await conLimite(pedirEnB(), 5000);
        expect(respuestaB?.status).toBe(201);
        expect((respuestaB?.body as PedidoCliente).numero).toBe(mayorB + 1);

        pendienteA = pedirEnA().then(function (respuesta) {
          terminoA = true;
          return respuesta;
        });
        await esperar(500);
        expect(terminoA).toBe(false);
      } finally {
        await bloqueo.query('ROLLBACK');
        bloqueo.release();
      }

      const respuestaA = await pendienteA;
      expect(respuestaA?.status).toBe(201);
      expect((respuestaA?.body as PedidoCliente).numero).toBe(mayorA + 1);
    });

    it('los pedidos y facturas que ya existían en la empresa A conservan sus números', async function () {
      const actuales = {
        pedidos: await numerosPropios('pedidos'),
        facturas: await numerosPropios('facturas'),
      };

      expect(actuales.pedidos).toEqual(expect.arrayContaining(historicos.pedidos));
      expect(actuales.facturas).toEqual(expect.arrayContaining(historicos.facturas));
    });
  });
});
