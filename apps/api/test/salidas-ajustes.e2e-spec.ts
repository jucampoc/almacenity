import 'dotenv/config';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import type { MovimientoRegistrado, RespuestaInicioSesion } from '@almacenity/tipos';
import { AppModule } from './../src/app.module';
import { configurarAplicacion } from './../src/comun/configurar-aplicacion';
import { Prisma } from './../src/generated/prisma/client';
import type { PrismaClient } from './../src/generated/prisma/client';
import { clientePropietario } from './propietario';

const CONTRASENA_SEMILLA = process.env.SEMILLA_DUENO_CONTRASENA as string;
const RUTA_SALIDAS = '/api/inventario/movimientos/salidas';
const RUTA_AJUSTES = '/api/inventario/movimientos/ajustes';

interface EstadoVariante {
  id: number;
  stockActual: number;
  stockReservado: number;
  costoPromedio: Prisma.Decimal;
}

describe('Salidas y ajustes (e2e)', function () {
  let app: NestExpressApplication;
  let prisma: PrismaClient;
  let tokenEncargada: string;
  let tokenEmpacador: string;
  const variantes: Record<string, number> = {};
  const respaldo = new Map<number, EstadoVariante>();
  const idsMovimientos: number[] = [];

  async function entrar(telefono: string) {
    const respuesta = await request(app.getHttpServer())
      .post('/api/seguridad/iniciar-sesion')
      .send({ telefono, contrasena: CONTRASENA_SEMILLA })
      .expect(200);
    return (respuesta.body as RespuestaInicioSesion).tokenAcceso;
  }

  function enviar(token: string, ruta: string, cuerpo: object) {
    return request(app.getHttpServer())
      .post(ruta)
      .set('Authorization', `Bearer ${token}`)
      .send(cuerpo);
  }

  async function estado(id: number): Promise<EstadoVariante> {
    const variante = await prisma.variante.findUniqueOrThrow({ where: { id } });
    return {
      id,
      stockActual: variante.stockActual,
      stockReservado: variante.stockReservado,
      costoPromedio: variante.costoPromedio,
    };
  }

  function guardarIds(cuerpo: unknown) {
    for (const movimiento of cuerpo as MovimientoRegistrado[]) {
      idsMovimientos.push(movimiento.id);
    }
  }

  function mensaje(cuerpo: unknown) {
    return (cuerpo as { message: string | string[] }).message;
  }

  beforeAll(async function () {
    const moduloPrueba: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduloPrueba.createNestApplication<NestExpressApplication>();
    configurarAplicacion(app);
    await app.init();
    prisma = clientePropietario();
    tokenEncargada = await entrar('3000000001');
    tokenEmpacador = await entrar('3000000002');

    for (const codigo of ['P-001', 'P-002', 'P-003', 'P-004', 'P-005', 'P-006']) {
      const variante = await prisma.variante.findFirstOrThrow({
        where: { producto: { codigo } },
        orderBy: { id: 'asc' },
      });
      variantes[codigo] = variante.id;
      respaldo.set(variante.id, await estado(variante.id));
    }
  });

  afterAll(async function () {
    await prisma.movimientoInventario.deleteMany({ where: { id: { in: idsMovimientos } } });
    for (const guardado of respaldo.values()) {
      await prisma.variante.update({
        where: { id: guardado.id },
        data: {
          stockActual: guardado.stockActual,
          stockReservado: guardado.stockReservado,
          costoPromedio: guardado.costoPromedio,
        },
      });
    }
    await app.close();
  });

  describe('salidas', function () {
    it('una salida de 2 líneas resta el stock y registra cantidad negativa, costo promedio y motivo', async function () {
      const escoba = await estado(variantes['P-001']);
      const olla = await estado(variantes['P-003']);

      const respuesta = await enviar(tokenEncargada, RUTA_SALIDAS, {
        lineas: [
          { varianteId: escoba.id, cantidad: 4 },
          { varianteId: olla.id, cantidad: 2 },
        ],
        motivo: 'Producto dañado E2E',
      }).expect(201);
      const movimientos = respuesta.body as MovimientoRegistrado[];
      guardarIds(movimientos);

      expect(movimientos[0]).toMatchObject({
        tipo: 'salida',
        cantidad: -4,
        stockResultante: escoba.stockActual - 4,
        costoUnitario: escoba.costoPromedio.toNumber(),
        costoPromedioResultante: escoba.costoPromedio.toNumber(),
      });
      expect(movimientos[1]).toMatchObject({ cantidad: -2, stockResultante: olla.stockActual - 2 });
      expect((await estado(escoba.id)).stockActual).toBe(escoba.stockActual - 4);
      expect((await estado(escoba.id)).costoPromedio.toString()).toBe(
        escoba.costoPromedio.toString(),
      );
      const guardado = await prisma.movimientoInventario.findUniqueOrThrow({
        where: { id: movimientos[0].id },
      });
      expect(guardado).toMatchObject({
        tipo: 'salida',
        cantidad: -4,
        motivo: 'Producto dañado E2E',
      });
      expect(guardado.costoUnitario?.toString()).toBe(escoba.costoPromedio.toString());
    });

    it('una salida mayor que el stock responde 400 y no cambia nada', async function () {
      const olla = await estado(variantes['P-003']);
      const movimientosAntes = await prisma.movimientoInventario.count();

      const respuesta = await enviar(tokenEncargada, RUTA_SALIDAS, {
        lineas: [
          { varianteId: variantes['P-001'], cantidad: 1 },
          { varianteId: olla.id, cantidad: olla.stockActual + 1 },
        ],
        motivo: 'Prueba E2E',
      }).expect(400);

      expect(mensaje(respuesta.body)).toBe(
        `No hay stock suficiente de Olla de aluminio 20 cm: quedan ${olla.stockActual}`,
      );
      expect((await estado(olla.id)).stockActual).toBe(olla.stockActual);
      expect(await prisma.movimientoInventario.count()).toBe(movimientosAntes);
      expect(await prisma.variante.count({ where: { stockActual: { lt: 0 } } })).toBe(0);
    });

    it('una salida que invade lo reservado responde 400 con el mensaje de reserva', async function () {
      const cubiertos = await estado(variantes['P-004']);
      await prisma.variante.update({
        where: { id: cubiertos.id },
        data: { stockReservado: cubiertos.stockActual - 2 },
      });

      const respuesta = await enviar(tokenEncargada, RUTA_SALIDAS, {
        lineas: [{ varianteId: cubiertos.id, cantidad: 3 }],
        motivo: 'Prueba E2E',
      }).expect(400);

      expect(mensaje(respuesta.body)).toBe(
        `Solo hay 2 unidades disponibles de Juego de cubiertos x24; ${cubiertos.stockActual - 2} están reservadas para pedidos`,
      );
      expect((await estado(cubiertos.id)).stockActual).toBe(cubiertos.stockActual);
      await prisma.variante.update({
        where: { id: cubiertos.id },
        data: { stockReservado: cubiertos.stockReservado },
      });
    });

    it('5 salidas simultáneas de 1 unidad sobre 3 unidades: 3 aceptadas, 2 rechazadas y stock 0', async function () {
      const trapero = await estado(variantes['P-002']);
      expect(trapero.stockActual).toBe(3);

      const respuestas = await Promise.all(
        Array.from({ length: 5 }, function () {
          return enviar(tokenEncargada, RUTA_SALIDAS, {
            lineas: [{ varianteId: trapero.id, cantidad: 1 }],
            motivo: 'Concurrencia E2E',
          });
        }),
      );

      const aceptadas = respuestas.filter(function (respuesta) {
        return respuesta.status === 201;
      });
      const rechazadas = respuestas.filter(function (respuesta) {
        return respuesta.status === 400;
      });
      for (const respuesta of aceptadas) {
        guardarIds(respuesta.body);
      }
      expect(aceptadas).toHaveLength(3);
      expect(rechazadas).toHaveLength(2);
      for (const respuesta of rechazadas) {
        expect(mensaje(respuesta.body)).toBe(
          'No hay stock suficiente de Trapero de algodón: quedan 0',
        );
      }
      expect((await estado(trapero.id)).stockActual).toBe(0);
      expect(
        aceptadas
          .map(function (respuesta) {
            return (respuesta.body as MovimientoRegistrado[])[0].stockResultante;
          })
          .sort(),
      ).toEqual([0, 1, 2]);
    });
  });

  describe('ajustes', function () {
    it('ajusta a la baja y al alza: el stock queda en lo contado y la cantidad es la diferencia', async function () {
      const canasta = await estado(variantes['P-005']);
      const cortina = await estado(variantes['P-006']);

      const respuesta = await enviar(tokenEncargada, RUTA_AJUSTES, {
        lineas: [
          { varianteId: canasta.id, stockContado: canasta.stockActual - 3 },
          { varianteId: cortina.id, stockContado: cortina.stockActual + 4 },
        ],
        motivo: 'Conteo físico E2E',
      }).expect(201);
      const movimientos = respuesta.body as MovimientoRegistrado[];
      guardarIds(movimientos);

      expect(movimientos[0]).toMatchObject({
        tipo: 'ajuste',
        cantidad: -3,
        stockResultante: canasta.stockActual - 3,
      });
      expect(movimientos[1]).toMatchObject({
        tipo: 'ajuste',
        cantidad: 4,
        stockResultante: cortina.stockActual + 4,
      });
      expect((await estado(canasta.id)).stockActual).toBe(canasta.stockActual - 3);
      expect((await estado(cortina.id)).stockActual).toBe(cortina.stockActual + 4);
    });

    it('un ajuste sin diferencia responde 400', async function () {
      const canasta = await estado(variantes['P-005']);

      const respuesta = await enviar(tokenEncargada, RUTA_AJUSTES, {
        lineas: [{ varianteId: canasta.id, stockContado: canasta.stockActual }],
        motivo: 'Conteo físico E2E',
      }).expect(400);

      expect(mensaje(respuesta.body)).toBe(
        `Canasta organizadora ya tiene ${canasta.stockActual} unidades; no hay diferencia que ajustar`,
      );
    });

    it('una variante repetida en el ajuste responde 400', async function () {
      const respuesta = await enviar(tokenEncargada, RUTA_AJUSTES, {
        lineas: [
          { varianteId: variantes['P-005'], stockContado: 1 },
          { varianteId: variantes['P-005'], stockContado: 2 },
        ],
        motivo: 'Conteo físico E2E',
      }).expect(400);

      expect(mensaje(respuesta.body)).toBe(
        `La variante ${variantes['P-005']} aparece más de una vez en el ajuste`,
      );
    });
  });

  describe('validaciones y permisos', function () {
    it.each([
      [RUTA_SALIDAS, { lineas: [{ varianteId: 1, cantidad: 1 }], motivo: '' }],
      [RUTA_SALIDAS, { lineas: [{ varianteId: 1, cantidad: 1 }], motivo: 'ab' }],
      [RUTA_AJUSTES, { lineas: [{ varianteId: 1, stockContado: 1 }], motivo: '' }],
      [RUTA_AJUSTES, { lineas: [{ varianteId: 1, stockContado: 1 }], motivo: 'ab' }],
    ])(
      '%s responde 400 con un motivo vacío o corto',
      async function (ruta: string, cuerpo: object) {
        const respuesta = await enviar(tokenEncargada, ruta, cuerpo).expect(400);
        const esperado = (cuerpo as { motivo: string }).motivo
          ? 'El motivo debe tener entre 3 y 300 caracteres'
          : 'El motivo es obligatorio';

        expect(mensaje(respuesta.body)).toEqual([esperado]);
      },
    );

    it.each([
      [RUTA_SALIDAS, { lineas: [{ varianteId: 1, cantidad: 1 }], motivo: 'Prueba' }],
      [RUTA_AJUSTES, { lineas: [{ varianteId: 1, stockContado: 1 }], motivo: 'Prueba' }],
    ])('el empacador recibe 403 en %s', async function (ruta: string, cuerpo: object) {
      await enviar(tokenEmpacador, ruta, cuerpo).expect(403);
    });
  });
});
