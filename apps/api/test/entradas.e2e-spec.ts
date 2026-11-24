import 'dotenv/config';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import type { MovimientoRegistrado, RespuestaInicioSesion } from '@almacenity/tipos';
import { AppModule } from './../src/app.module';
import { configurarAplicacion } from './../src/comun/configurar-aplicacion';
import { Prisma } from './../src/generated/prisma/client';
import { EMPRESA_INICIAL_ID } from './../src/comun/contexto/contexto-peticion';
import type { PrismaClient } from './../src/generated/prisma/client';
import { clientePropietario } from './propietario';

const CONTRASENA_SEMILLA = process.env.SEMILLA_DUENO_CONTRASENA as string;
const RUTA = '/api/inventario/movimientos/entradas';

interface EstadoVariante {
  id: number;
  stockActual: number;
  costoPromedio: Prisma.Decimal;
}

describe('Entradas de mercancía (e2e)', function () {
  let app: NestExpressApplication;
  let prisma: PrismaClient;
  let tokenEncargada: string;
  let tokenEmpacador: string;
  let idEncargada: number;
  const variantes: Record<string, number> = {};
  const respaldo = new Map<number, EstadoVariante>();
  const idsMovimientos: number[] = [];
  let idProductoInactivo: number;

  async function entrar(telefono: string) {
    const respuesta = await request(app.getHttpServer())
      .post('/api/seguridad/iniciar-sesion')
      .send({ telefono, contrasena: CONTRASENA_SEMILLA })
      .expect(200);
    return respuesta.body as RespuestaInicioSesion;
  }

  function registrar(token: string, cuerpo: object) {
    return request(app.getHttpServer())
      .post(RUTA)
      .set('Authorization', `Bearer ${token}`)
      .send(cuerpo);
  }

  async function estado(id: number): Promise<EstadoVariante> {
    const variante = await prisma.variante.findUniqueOrThrow({ where: { id } });
    return { id, stockActual: variante.stockActual, costoPromedio: variante.costoPromedio };
  }

  function guardarIds(cuerpo: unknown) {
    for (const movimiento of cuerpo as MovimientoRegistrado[]) {
      idsMovimientos.push(movimiento.id);
    }
  }

  beforeAll(async function () {
    const moduloPrueba: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduloPrueba.createNestApplication<NestExpressApplication>();
    configurarAplicacion(app);
    await app.init();
    prisma = clientePropietario();

    const encargada = await entrar('3000000001');
    tokenEncargada = encargada.tokenAcceso;
    idEncargada = encargada.usuario.id;
    tokenEmpacador = (await entrar('3000000002')).tokenAcceso;

    for (const codigo of ['P-001', 'P-003', 'P-004', 'P-005']) {
      const variante = await prisma.variante.findFirstOrThrow({
        where: { producto: { codigo } },
        orderBy: { id: 'asc' },
      });
      variantes[codigo] = variante.id;
      respaldo.set(variante.id, await estado(variante.id));
    }
    idProductoInactivo = (
      await prisma.producto.findUniqueOrThrow({
        where: { empresaId_codigo: { empresaId: EMPRESA_INICIAL_ID, codigo: 'P-005' } },
      })
    ).id;
  });

  afterAll(async function () {
    await prisma.movimientoInventario.deleteMany({ where: { id: { in: idsMovimientos } } });
    for (const guardado of respaldo.values()) {
      await prisma.variante.update({
        where: { id: guardado.id },
        data: { stockActual: guardado.stockActual, costoPromedio: guardado.costoPromedio },
      });
    }
    await prisma.producto.update({ where: { id: idProductoInactivo }, data: { activo: true } });
    await app.close();
  });

  it('una entrada de 2 líneas aumenta el stock y registra el costo promedio ponderado', async function () {
    const escoba = respaldo.get(variantes['P-001']) as EstadoVariante;
    const olla = respaldo.get(variantes['P-003']) as EstadoVariante;
    const lineas = [
      { varianteId: escoba.id, cantidad: 10, costoUnitario: 7000 },
      { varianteId: olla.id, cantidad: 5, costoUnitario: 30000.55 },
    ];

    const respuesta = await registrar(tokenEncargada, { lineas, nota: 'Factura E2E-1' }).expect(
      201,
    );
    const movimientos = respuesta.body as MovimientoRegistrado[];
    guardarIds(movimientos);

    function promedioEsperado(anterior: EstadoVariante, cantidad: number, costo: number) {
      return anterior.costoPromedio
        .times(anterior.stockActual)
        .plus(new Prisma.Decimal(costo).times(cantidad))
        .dividedBy(anterior.stockActual + cantidad)
        .toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
    }
    const esperadoEscoba = promedioEsperado(escoba, 10, 7000);
    const esperadoOlla = promedioEsperado(olla, 5, 30000.55);

    expect(movimientos).toHaveLength(2);
    expect(movimientos[0]).toMatchObject({
      varianteId: escoba.id,
      producto: { codigo: 'P-001' },
      tipo: 'entrada',
      cantidad: 10,
      costoUnitario: 7000,
      stockResultante: escoba.stockActual + 10,
      costoPromedioResultante: esperadoEscoba.toNumber(),
    });
    expect(movimientos[1]).toMatchObject({
      varianteId: olla.id,
      stockResultante: olla.stockActual + 5,
      costoPromedioResultante: esperadoOlla.toNumber(),
    });

    const ahoraEscoba = await estado(escoba.id);
    const ahoraOlla = await estado(olla.id);
    expect(ahoraEscoba.stockActual).toBe(escoba.stockActual + 10);
    expect(ahoraEscoba.costoPromedio.toString()).toBe(esperadoEscoba.toString());
    expect(ahoraOlla.costoPromedio.toString()).toBe(esperadoOlla.toString());

    const guardados = await prisma.movimientoInventario.findMany({
      where: {
        id: {
          in: movimientos.map(function (movimiento) {
            return movimiento.id;
          }),
        },
      },
      orderBy: { id: 'asc' },
    });
    expect(guardados).toHaveLength(2);
    for (const guardado of guardados) {
      expect(guardado).toMatchObject({
        usuarioId: idEncargada,
        tipo: 'entrada',
        origen: 'persona',
        motivo: 'Factura E2E-1',
      });
      expect(Date.now() - guardado.fecha.getTime()).toBeLessThan(60_000);
    }
    expect(guardados[0].stockResultante).toBe(escoba.stockActual + 10);
  });

  it('la misma variante en 2 líneas acumula el stock', async function () {
    const antes = await estado(variantes['P-001']);

    const respuesta = await registrar(tokenEncargada, {
      lineas: [
        { varianteId: antes.id, cantidad: 2, costoUnitario: 6600 },
        { varianteId: antes.id, cantidad: 3, costoUnitario: 6600 },
      ],
    }).expect(201);
    guardarIds(respuesta.body);

    expect(
      (respuesta.body as MovimientoRegistrado[]).map(function (movimiento) {
        return movimiento.stockResultante;
      }),
    ).toEqual([antes.stockActual + 2, antes.stockActual + 5]);
    expect((await estado(antes.id)).stockActual).toBe(antes.stockActual + 5);
  });

  describe('todo o nada', function () {
    async function verificarSinCambios(cuerpo: object, mensaje: string) {
      const antes = await estado(variantes['P-001']);
      const movimientosAntes = await prisma.movimientoInventario.count();

      const respuesta = await registrar(tokenEncargada, cuerpo).expect(400);

      expect((respuesta.body as { message: string }).message).toBe(mensaje);
      expect((await estado(antes.id)).stockActual).toBe(antes.stockActual);
      expect(await prisma.movimientoInventario.count()).toBe(movimientosAntes);
    }

    it('una variante inexistente rechaza toda la entrada', async function () {
      await verificarSinCambios(
        {
          lineas: [
            { varianteId: variantes['P-001'], cantidad: 1, costoUnitario: 1 },
            { varianteId: 999999, cantidad: 1, costoUnitario: 1 },
          ],
        },
        'La variante 999999 no existe',
      );
    });

    it('una variante de un producto inactivo rechaza toda la entrada', async function () {
      await prisma.producto.update({ where: { id: idProductoInactivo }, data: { activo: false } });

      await verificarSinCambios(
        {
          lineas: [
            { varianteId: variantes['P-001'], cantidad: 1, costoUnitario: 1 },
            { varianteId: variantes['P-005'], cantidad: 1, costoUnitario: 1 },
          ],
        },
        'El producto Canasta organizadora está inactivo',
      );

      await prisma.producto.update({ where: { id: idProductoInactivo }, data: { activo: true } });
    });
  });

  describe('validaciones', function () {
    it.each([
      [
        'cantidad 0',
        { lineas: [{ varianteId: 1, cantidad: 0, costoUnitario: 1 }] },
        'La cantidad debe ser al menos 1',
      ],
      [
        'costo negativo',
        { lineas: [{ varianteId: 1, cantidad: 1, costoUnitario: -5 }] },
        'El costo unitario no puede ser negativo',
      ],
      [
        '101 líneas',
        {
          lineas: Array.from({ length: 101 }, function () {
            return { varianteId: 1, cantidad: 1, costoUnitario: 1 };
          }),
        },
        'Una entrada puede tener como máximo 100 líneas',
      ],
      ['sin líneas', { lineas: [] }, 'Una entrada debe tener al menos una línea'],
    ])('responde 400 con %s', async function (_caso: string, cuerpo: object, mensaje: string) {
      const respuesta = await registrar(tokenEncargada, cuerpo).expect(400);

      expect((respuesta.body as { message: string[] }).message).toEqual([mensaje]);
    });
  });

  it('el empacador recibe 403', async function () {
    await registrar(tokenEmpacador, {
      lineas: [{ varianteId: variantes['P-001'], cantidad: 1, costoUnitario: 1 }],
    }).expect(403);
  });

  it('10 entradas simultáneas a la misma variante suman exactamente 10 sin repetir stock_resultante', async function () {
    const antes = await estado(variantes['P-004']);

    const respuestas = await Promise.all(
      Array.from({ length: 10 }, function () {
        return registrar(tokenEncargada, {
          lineas: [{ varianteId: antes.id, cantidad: 1, costoUnitario: 35000 }],
        });
      }),
    );

    for (const respuesta of respuestas) {
      expect(respuesta.status).toBe(201);
      guardarIds(respuesta.body);
    }
    const resultados = respuestas
      .map(function (respuesta) {
        return (respuesta.body as MovimientoRegistrado[])[0].stockResultante;
      })
      .sort(function (a, b) {
        return a - b;
      });
    expect(resultados).toEqual(
      Array.from({ length: 10 }, function (_valor, indice) {
        return antes.stockActual + indice + 1;
      }),
    );
    expect((await estado(antes.id)).stockActual).toBe(antes.stockActual + 10);
  });
});
