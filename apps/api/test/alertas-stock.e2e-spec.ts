import 'dotenv/config';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import type {
  AlertaStock,
  MovimientoRegistrado,
  RespuestaInicioSesion,
  ResumenAlertas,
  VarianteResumen,
} from '@almacenity/tipos';
import { AppModule } from './../src/app.module';
import { configurarAplicacion } from './../src/comun/configurar-aplicacion';
import { Prisma } from './../src/generated/prisma/client';
import type { PrismaClient } from './../src/generated/prisma/client';
import { clientePropietario } from './propietario';

const CONTRASENA_SEMILLA = process.env.SEMILLA_DUENO_CONTRASENA as string;
const RUTA_ALERTAS = '/api/inventario/alertas-stock';

interface RespaldoVariante {
  id: number;
  codigo: string | null;
  stockActual: number;
  stockReservado: number;
  stockMinimo: number;
  costoPromedio: Prisma.Decimal;
  activo: boolean;
}

describe('Alertas de stock (e2e)', function () {
  let app: NestExpressApplication;
  let prisma: PrismaClient;
  let tokenEncargada: string;
  let tokenEmpacador: string;
  const variantes: Record<string, number> = {};
  const productos: Record<string, number> = {};
  const respaldoVariantes: RespaldoVariante[] = [];
  const respaldoProductos: { id: number; activo: boolean }[] = [];
  const idsMovimientos: number[] = [];

  async function entrar(telefono: string) {
    const respuesta = await request(app.getHttpServer())
      .post('/api/seguridad/iniciar-sesion')
      .send({ telefono, contrasena: CONTRASENA_SEMILLA })
      .expect(200);
    return (respuesta.body as RespuestaInicioSesion).tokenAcceso;
  }

  function obtener(ruta: string, token = tokenEncargada, consulta: Record<string, string> = {}) {
    return request(app.getHttpServer())
      .get(ruta)
      .query(consulta)
      .set('Authorization', `Bearer ${token}`);
  }

  async function alertas(consulta: Record<string, string> = {}) {
    return (await obtener(RUTA_ALERTAS, tokenEncargada, consulta).expect(200))
      .body as AlertaStock[];
  }

  async function resumen() {
    return (await obtener(`${RUTA_ALERTAS}/resumen`).expect(200)).body as ResumenAlertas;
  }

  function nombres(lista: AlertaStock[]): string[] {
    return lista.map(function (alerta) {
      return alerta.variante
        ? `${alerta.producto.nombre} (${alerta.variante})`
        : alerta.producto.nombre;
    });
  }

  async function mover(tipo: 'entradas' | 'salidas', cuerpo: object) {
    const respuesta = await request(app.getHttpServer())
      .post(`/api/inventario/movimientos/${tipo}`)
      .set('Authorization', `Bearer ${tokenEncargada}`)
      .send(cuerpo)
      .expect(201);
    for (const movimiento of respuesta.body as MovimientoRegistrado[]) {
      idsMovimientos.push(movimiento.id);
    }
  }

  function cambiarMinimo(id: number, cuerpo: object, token = tokenEncargada) {
    return request(app.getHttpServer())
      .patch(`/api/inventario/variantes/${id}`)
      .set('Authorization', `Bearer ${token}`)
      .send(cuerpo);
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

    for (const variante of await prisma.variante.findMany({ include: { producto: true } })) {
      const clave = variante.producto.manejaVariantes
        ? `${variante.producto.codigo}-${variante.nombre}`
        : variante.producto.codigo;
      variantes[clave] = variante.id;
      respaldoVariantes.push({
        id: variante.id,
        codigo: variante.codigo,
        stockActual: variante.stockActual,
        stockReservado: variante.stockReservado,
        stockMinimo: variante.stockMinimo,
        costoPromedio: variante.costoPromedio,
        activo: variante.activo,
      });
    }
    for (const producto of await prisma.producto.findMany()) {
      productos[producto.codigo] = producto.id;
      respaldoProductos.push({ id: producto.id, activo: producto.activo });
    }
  });

  afterAll(async function () {
    await prisma.movimientoInventario.deleteMany({ where: { id: { in: idsMovimientos } } });
    for (const { id, ...datos } of respaldoVariantes) {
      await prisma.variante.update({ where: { id }, data: datos });
    }
    for (const { id, activo } of respaldoProductos) {
      await prisma.producto.update({ where: { id }, data: { activo } });
    }
    await app.close();
  });

  it('con la semilla las alertas son el trapero (3 de 8) y la toalla azul (2 de 5)', async function () {
    const lista = await alertas();

    expect(nombres(lista)).toEqual(['Trapero de algodón', 'Toalla de baño (Azul)']);
    expect(lista[0]).toMatchObject({
      variante: null,
      stockActual: 3,
      stockDisponible: 3,
      stockMinimo: 8,
      faltante: 5,
      agotado: false,
      costoPromedio: 7000,
      valorReposicion: 35000,
      producto: { codigo: 'P-002', categoria: { nombre: 'Aseo' } },
    });
    expect(lista[0].producto.ubicacion).toMatchObject({ cuarto: 'Cuarto 1', caja: 'Caja 1' });
    expect(lista[1]).toMatchObject({
      variante: 'Azul',
      stockDisponible: 2,
      stockMinimo: 5,
      faltante: 3,
      valorReposicion: 42000,
    });
    expect(await resumen()).toEqual({ total: 2, agotadas: 0 });
  });

  describe('filtros', function () {
    it('por categoría', async function () {
      const aseo = await prisma.categoria.findFirstOrThrow({ where: { nombre: 'Aseo' } });
      const hogar = await prisma.categoria.findFirstOrThrow({ where: { nombre: 'Hogar' } });

      expect(nombres(await alertas({ categoriaId: String(aseo.id) }))).toEqual([
        'Trapero de algodón',
      ]);
      expect(nombres(await alertas({ categoriaId: String(hogar.id) }))).toEqual([
        'Toalla de baño (Azul)',
      ]);
    });

    it('por nombre, código de producto y código de variante sin distinguir mayúsculas', async function () {
      await prisma.variante.update({
        where: { id: variantes['P-007-Azul'] },
        data: { codigo: 'TOA-AZ' },
      });

      expect(nombres(await alertas({ busqueda: 'TRAPERO' }))).toEqual(['Trapero de algodón']);
      expect(nombres(await alertas({ busqueda: 'p-007' }))).toEqual(['Toalla de baño (Azul)']);
      expect(nombres(await alertas({ busqueda: 'toa-az' }))).toEqual(['Toalla de baño (Azul)']);
    });

    it.each(["'", '%', '_', "o'; DROP TABLE variantes; --", '\\'])(
      'el texto %s no rompe la consulta',
      async function (busqueda: string) {
        expect(await alertas({ busqueda })).toEqual([]);
      },
    );
  });

  it('la lista se actualiza con cada movimiento: una entrada saca la toalla azul y una salida agrega la olla', async function () {
    await mover('entradas', {
      lineas: [{ varianteId: variantes['P-007-Azul'], cantidad: 3, costoUnitario: 14000 }],
    });

    expect(nombres(await alertas())).toEqual(['Trapero de algodón']);
    expect(await resumen()).toEqual({ total: 1, agotadas: 0 });

    await mover('salidas', {
      lineas: [{ varianteId: variantes['P-003'], cantidad: 11 }],
      motivo: 'Prueba E2E de alertas',
    });

    const lista = await alertas();
    expect(nombres(lista)).toEqual(['Trapero de algodón', 'Olla de aluminio 20 cm']);
    expect(lista[1]).toMatchObject({ stockDisponible: 4, stockMinimo: 5, faltante: 1 });
    expect(await resumen()).toEqual({ total: 2, agotadas: 0 });
  });

  it('una salida que deja una variante en 0 la marca agotada y aparece primera', async function () {
    await mover('salidas', {
      lineas: [{ varianteId: variantes['P-002'], cantidad: 3 }],
      motivo: 'Prueba E2E de alertas',
    });

    const lista = await alertas();
    expect(lista[0]).toMatchObject({
      producto: { codigo: 'P-002' },
      stockDisponible: 0,
      agotado: true,
      faltante: 8,
      valorReposicion: 56000,
    });
    expect(await resumen()).toEqual({ total: 2, agotadas: 1 });
  });

  it('con stock reservado una variante con stock actual sobre el mínimo pero disponible bajo él aparece', async function () {
    await prisma.variante.update({
      where: { id: variantes['P-001'] },
      data: { stockReservado: 35 },
    });

    const escoba = (await alertas()).find(function (alerta) {
      return alerta.producto.codigo === 'P-001';
    });

    expect(escoba).toMatchObject({
      stockActual: 40,
      stockReservado: 35,
      stockDisponible: 5,
      stockMinimo: 10,
      faltante: 5,
    });
  });

  it('una variante de un producto inactivo no aparece', async function () {
    await prisma.producto.update({ where: { id: productos['P-001'] }, data: { activo: false } });

    expect(nombres(await alertas())).not.toContain('Escoba plástica');
    expect((await resumen()).total).toBe(2);

    await prisma.producto.update({ where: { id: productos['P-001'] }, data: { activo: true } });
  });

  it('bajar el stock mínimo a un valor menor o igual al disponible la saca, y ponerlo en 0 también', async function () {
    const respuesta = await cambiarMinimo(variantes['P-003'], { stockMinimo: 4 }).expect(200);

    expect(respuesta.body as VarianteResumen).toMatchObject({
      id: variantes['P-003'],
      stockMinimo: 4,
      stockActual: 4,
      stockDisponible: 4,
    });
    expect(nombres(await alertas())).not.toContain('Olla de aluminio 20 cm');

    await cambiarMinimo(variantes['P-002'], { stockMinimo: 0 }).expect(200);

    expect(nombres(await alertas())).not.toContain('Trapero de algodón');
    expect((await resumen()).agotadas).toBe(0);
  });

  it('se puede cambiar el mínimo de una variante de un producto inactivo', async function () {
    await prisma.producto.update({ where: { id: productos['P-005'] }, data: { activo: false } });

    await cambiarMinimo(variantes['P-005'], { stockMinimo: 7 }).expect(200);

    await prisma.producto.update({ where: { id: productos['P-005'] }, data: { activo: true } });
  });

  it('el empacador recibe 403 en las tres rutas', async function () {
    await obtener(RUTA_ALERTAS, tokenEmpacador).expect(403);
    await obtener(`${RUTA_ALERTAS}/resumen`, tokenEmpacador).expect(403);
    await cambiarMinimo(variantes['P-001'], { stockMinimo: 1 }, tokenEmpacador).expect(403);
  });

  it('una variante inexistente responde 404', async function () {
    const respuesta = await cambiarMinimo(999999, { stockMinimo: 1 }).expect(404);

    expect((respuesta.body as { message: string }).message).toBe('La variante no existe');
  });

  it.each([
    [{ stockMinimo: -1 }, 'El stock mínimo no puede ser negativo'],
    [{ stockMinimo: 1.5 }, 'El stock mínimo debe ser un número entero'],
    [{ stockMinimo: 1000001 }, 'El stock mínimo no puede ser mayor a 1000000'],
    [{}, 'El stock mínimo es obligatorio'],
  ])('%j responde 400', async function (cuerpo: object, esperado: string) {
    const respuesta = await cambiarMinimo(variantes['P-001'], cuerpo).expect(400);

    expect((respuesta.body as { message: string[] }).message).toEqual([esperado]);
  });
});
