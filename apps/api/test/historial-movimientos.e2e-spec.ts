import 'dotenv/config';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import type {
  MovimientoHistorial,
  MovimientoRegistrado,
  PaginaMovimientos,
  RespuestaInicioSesion,
} from '@almacenity/tipos';
import { AppModule } from './../src/app.module';
import { configurarAplicacion } from './../src/comun/configurar-aplicacion';
import { fechaEnZona, inicioDelDia } from './../src/comun/fechas/zona-horaria';
import { Prisma } from './../src/generated/prisma/client';
import { EMPRESA_INICIAL_ID } from './../src/comun/contexto/contexto-peticion';
import type { PrismaClient } from './../src/generated/prisma/client';
import { clientePropietario } from './propietario';

const CONTRASENA_SEMILLA = process.env.SEMILLA_DUENO_CONTRASENA as string;

interface RespaldoVariante {
  id: number;
  stockActual: number;
  costoPromedio: Prisma.Decimal;
}

function diaAnterior(fecha: string): string {
  const instante = new Date(`${fecha}T12:00:00.000Z`);
  instante.setUTCDate(instante.getUTCDate() - 1);
  return instante.toISOString().slice(0, 10);
}

describe('Historial de movimientos (e2e)', function () {
  let app: NestExpressApplication;
  let prisma: PrismaClient;
  let tokenDueno: string;
  let tokenEncargada: string;
  let tokenEmpacador: string;
  let idEncargada: number;
  let idEscoba: number;
  let idToalla: number;
  const variantesToalla: Record<string, number> = {};
  let idVarianteEscoba: number;
  const respaldo: RespaldoVariante[] = [];
  const idsMovimientos: number[] = [];

  async function entrar(telefono: string) {
    const respuesta = await request(app.getHttpServer())
      .post('/api/seguridad/iniciar-sesion')
      .send({ telefono, contrasena: CONTRASENA_SEMILLA })
      .expect(200);
    return respuesta.body as RespuestaInicioSesion;
  }

  function historial(
    productoId: number,
    consulta: Record<string, string> = {},
    token = tokenDueno,
  ) {
    return request(app.getHttpServer())
      .get(`/api/inventario/productos/${productoId}/movimientos`)
      .query(consulta)
      .set('Authorization', `Bearer ${token}`);
  }

  async function pagina(productoId: number, consulta: Record<string, string> = {}) {
    return (await historial(productoId, consulta).expect(200)).body as PaginaMovimientos;
  }

  function ids(movimientos: MovimientoHistorial[]): number[] {
    return movimientos.map(function (movimiento) {
      return movimiento.id;
    });
  }

  async function mover(ruta: string, cuerpo: object) {
    const respuesta = await request(app.getHttpServer())
      .post(`/api/inventario/movimientos/${ruta}`)
      .set('Authorization', `Bearer ${tokenEncargada}`)
      .send(cuerpo)
      .expect(201);
    const registrados = respuesta.body as MovimientoRegistrado[];
    for (const movimiento of registrados) {
      idsMovimientos.push(movimiento.id);
    }
    return registrados;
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
    tokenDueno = (await entrar('3000000000')).tokenAcceso;
    const encargada = await entrar('3000000001');
    tokenEncargada = encargada.tokenAcceso;
    idEncargada = encargada.usuario.id;
    tokenEmpacador = (await entrar('3000000002')).tokenAcceso;

    const escoba = await prisma.producto.findUniqueOrThrow({
      where: { empresaId_codigo: { empresaId: EMPRESA_INICIAL_ID, codigo: 'P-001' } },
      include: { variantes: true },
    });
    idEscoba = escoba.id;
    idVarianteEscoba = escoba.variantes[0].id;
    const toalla = await prisma.producto.findUniqueOrThrow({
      where: { empresaId_codigo: { empresaId: EMPRESA_INICIAL_ID, codigo: 'P-007' } },
      include: { variantes: true },
    });
    idToalla = toalla.id;
    for (const variante of toalla.variantes) {
      variantesToalla[variante.nombre] = variante.id;
      respaldo.push({
        id: variante.id,
        stockActual: variante.stockActual,
        costoPromedio: variante.costoPromedio,
      });
    }
  });

  afterAll(async function () {
    await prisma.movimientoInventario.deleteMany({ where: { id: { in: idsMovimientos } } });
    for (const { id, stockActual, costoPromedio } of respaldo) {
      await prisma.variante.update({ where: { id }, data: { stockActual, costoPromedio } });
    }
    await app.close();
  });

  it('con la semilla la escoba tiene su entrada inicial con usuario, tipo, cantidad y stock', async function () {
    const resultado = await pagina(idEscoba);

    expect(resultado.siguienteCursor).toBeNull();
    expect(resultado.movimientos).toHaveLength(1);
    expect(resultado.movimientos[0]).toMatchObject({
      tipo: 'entrada',
      cantidad: 40,
      stockResultante: 40,
      variante: null,
      costoUnitario: 6500,
      motivo: 'Inventario inicial',
      usuario: { id: idEncargada, nombre: 'Encargada de prueba' },
      origen: 'persona',
      pedidoId: null,
    });
  });

  it('trae en orden descendente una entrada, una salida y un ajuste con signo y stock resultante', async function () {
    const [entrada] = await mover('entradas', {
      lineas: [{ varianteId: variantesToalla['Blanca'], cantidad: 5, costoUnitario: 14000 }],
    });
    const [salida] = await mover('salidas', {
      lineas: [{ varianteId: variantesToalla['Azul'], cantidad: 1 }],
      motivo: 'Producto dañado E2E',
    });
    const [ajuste] = await mover('ajustes', {
      lineas: [{ varianteId: variantesToalla['Gris'], stockContado: 20 }],
      motivo: 'Conteo físico E2E',
    });

    const resultado = await pagina(idToalla);

    expect(resultado.movimientos).toHaveLength(6);
    expect(resultado.movimientos.slice(0, 3)).toMatchObject([
      {
        id: ajuste.id,
        tipo: 'ajuste',
        cantidad: 2,
        stockResultante: 20,
        variante: { id: variantesToalla['Gris'], nombre: 'Gris' },
        motivo: 'Conteo físico E2E',
      },
      {
        id: salida.id,
        tipo: 'salida',
        cantidad: -1,
        stockResultante: 1,
        variante: { id: variantesToalla['Azul'], nombre: 'Azul' },
      },
      {
        id: entrada.id,
        tipo: 'entrada',
        cantidad: 5,
        stockResultante: 30,
        costoUnitario: 14000,
        variante: { id: variantesToalla['Blanca'], nombre: 'Blanca' },
      },
    ]);
    const fechas = resultado.movimientos.map(function (movimiento) {
      return movimiento.fecha;
    });
    expect([...fechas].sort().reverse()).toEqual(fechas);
  });

  it('la paginación con limite 2 recorre todo sin repetir ni saltar, aunque llegue un movimiento entre páginas', async function () {
    const esperados = ids((await pagina(idToalla)).movimientos);
    const recorridos: number[] = [];
    let cursor: string | null = null;
    let paginas = 0;

    do {
      const consulta: Record<string, string> = { limite: '2' };
      if (cursor) {
        consulta.cursor = cursor;
      }
      const resultado = await pagina(idToalla, consulta);
      expect(resultado.movimientos.length).toBeLessThanOrEqual(2);
      recorridos.push(...ids(resultado.movimientos));
      cursor = resultado.siguienteCursor;
      paginas += 1;
      if (paginas === 1) {
        await mover('entradas', {
          lineas: [{ varianteId: variantesToalla['Blanca'], cantidad: 1, costoUnitario: 14000 }],
        });
      }
    } while (cursor);

    expect(recorridos).toEqual(esperados);
    expect(new Set(recorridos).size).toBe(recorridos.length);
    expect(paginas).toBe(3);
    const actualizado = await pagina(idToalla);
    expect(actualizado.movimientos).toHaveLength(esperados.length + 1);
    expect(ids(actualizado.movimientos).slice(1)).toEqual(esperados);
  });

  it('la última página exacta no deja siguienteCursor', async function () {
    const total = (await pagina(idToalla)).movimientos.length;

    expect((await pagina(idToalla, { limite: String(total) })).siguienteCursor).toBeNull();
    expect((await pagina(idToalla, { limite: String(total - 1) })).siguienteCursor).not.toBeNull();
  });

  it('filtra por variante y por tipo', async function () {
    const azul = await pagina(idToalla, { varianteId: String(variantesToalla['Azul']) });
    expect(
      azul.movimientos.map(function (movimiento) {
        return [movimiento.tipo, movimiento.cantidad];
      }),
    ).toEqual([
      ['salida', -1],
      ['entrada', 2],
    ]);

    const ajustes = await pagina(idToalla, { tipo: 'ajuste' });
    expect(
      ajustes.movimientos.map(function (movimiento) {
        return movimiento.variante?.nombre;
      }),
    ).toEqual(['Gris']);
  });

  it('filtra por fechas en Bogotá: hoy incluye lo de hoy y el día anterior al primer movimiento da vacío', async function () {
    const hoy = fechaEnZona(new Date());
    const todos = (await pagina(idToalla)).movimientos;
    const deHoy = await pagina(idToalla, { desde: hoy, hasta: hoy });

    for (const id of idsMovimientos) {
      if (ids(todos).includes(id)) {
        expect(ids(deHoy.movimientos)).toContain(id);
      }
    }
    for (const movimiento of deHoy.movimientos) {
      expect(new Date(movimiento.fecha).getTime()).toBeGreaterThanOrEqual(
        inicioDelDia(hoy).getTime(),
      );
    }

    const primero = todos[todos.length - 1];
    const ayer = diaAnterior(fechaEnZona(new Date(primero.fecha)));
    expect((await pagina(idToalla, { desde: ayer, hasta: ayer })).movimientos).toEqual([]);
    expect((await pagina(idToalla, { hasta: ayer })).movimientos).toEqual([]);
  });

  describe('errores', function () {
    it('un cursor mal formado responde 400', async function () {
      const respuesta = await historial(idToalla, { cursor: 'no-es-un-cursor' }).expect(400);

      expect(mensaje(respuesta.body)).toBe('El cursor no es válido');
    });

    it('desde posterior a hasta responde 400', async function () {
      const respuesta = await historial(idToalla, {
        desde: '2026-10-07',
        hasta: '2026-10-01',
      }).expect(400);

      expect(mensaje(respuesta.body)).toBe(
        'La fecha desde no puede ser posterior a la fecha hasta',
      );
    });

    it('una variante de otro producto responde 400', async function () {
      const respuesta = await historial(idToalla, {
        varianteId: String(idVarianteEscoba),
      }).expect(400);

      expect(mensaje(respuesta.body)).toBe('La variante no pertenece al producto');
    });

    it.each([
      [{ tipo: 'robo' }, 'El tipo debe ser entrada, salida, ajuste, devolucion o merma'],
      [{ limite: '0' }, 'El límite debe ser un número entero entre 1 y 100'],
      [{ limite: '101' }, 'El límite debe ser un número entero entre 1 y 100'],
      [{ desde: '2026-02-30' }, 'La fecha desde no es una fecha válida'],
      [{ hasta: 'ayer' }, 'La fecha hasta debe tener el formato AAAA-MM-DD'],
    ])('%j responde 400', async function (consulta: Record<string, string>, esperado: string) {
      const respuesta = await historial(idToalla, consulta).expect(400);

      expect(mensaje(respuesta.body)).toEqual([esperado]);
    });

    it('un producto inexistente responde 404', async function () {
      await historial(999999).expect(404);
    });
  });

  it('el empacador recibe 403 y el dueño y la encargada 200', async function () {
    await historial(idEscoba, {}, tokenEmpacador).expect(403);
    await historial(idEscoba, {}, tokenDueno).expect(200);
    await historial(idEscoba, {}, tokenEncargada).expect(200);
  });
});
