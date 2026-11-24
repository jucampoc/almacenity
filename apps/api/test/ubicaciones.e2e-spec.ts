import 'dotenv/config';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import type {
  ProductoDetalle,
  ProductoResumen,
  RespuestaInicioSesion,
  UbicacionConConteo,
} from '@almacenity/tipos';
import { AppModule } from './../src/app.module';
import { configurarAplicacion } from './../src/comun/configurar-aplicacion';
import { EMPRESA_INICIAL_ID } from './../src/comun/contexto/contexto-peticion';
import type { PrismaClient } from './../src/generated/prisma/client';
import { clientePropietario } from './propietario';

const CONTRASENA_SEMILLA = process.env.SEMILLA_DUENO_CONTRASENA as string;
const RUTA_UBICACIONES = '/api/inventario/ubicaciones';

describe('Ubicaciones (e2e)', function () {
  let app: NestExpressApplication;
  let prisma: PrismaClient;
  let tokenEmpacador: string;
  let tokenDistribuidor: string;
  let tokenCliente: string;
  let idCortina: number;
  let idEscoba: number;
  const ubicacionesProductos = new Map<number, number | null>();
  const idsUbicacionesIniciales: number[] = [];

  async function entrar(telefono: string) {
    const respuesta = await request(app.getHttpServer())
      .post('/api/seguridad/iniciar-sesion')
      .send({ telefono, contrasena: CONTRASENA_SEMILLA })
      .expect(200);
    return (respuesta.body as RespuestaInicioSesion).tokenAcceso;
  }

  function rutaUbicacion(productoId: number) {
    return `/api/inventario/productos/${productoId}/ubicacion`;
  }

  function asignar(token: string, productoId: number, cuerpo: object) {
    return request(app.getHttpServer())
      .put(rutaUbicacion(productoId))
      .set('Authorization', `Bearer ${token}`)
      .send(cuerpo);
  }

  function quitar(token: string, productoId: number) {
    return request(app.getHttpServer())
      .delete(rutaUbicacion(productoId))
      .set('Authorization', `Bearer ${token}`);
  }

  async function listarUbicaciones() {
    const respuesta = await request(app.getHttpServer())
      .get(RUTA_UBICACIONES)
      .set('Authorization', `Bearer ${tokenEmpacador}`)
      .expect(200);
    return respuesta.body as UbicacionConConteo[];
  }

  function buscarUbicacion(ubicaciones: UbicacionConConteo[], cuarto: string, caja: string) {
    return ubicaciones.find(function (ubicacion) {
      return ubicacion.cuarto === cuarto && ubicacion.caja === caja;
    });
  }

  function listarProductos(consulta: Record<string, string>) {
    return request(app.getHttpServer())
      .get('/api/inventario/productos')
      .query(consulta)
      .set('Authorization', `Bearer ${tokenEmpacador}`);
  }

  function codigos(cuerpo: unknown): string[] {
    return (cuerpo as ProductoResumen[]).map(function (producto) {
      return producto.codigo;
    });
  }

  function contarUbicaciones(cuarto: string, caja: string) {
    return prisma.ubicacion.count({
      where: {
        cuarto: { equals: cuarto, mode: 'insensitive' },
        caja: { equals: caja, mode: 'insensitive' },
      },
    });
  }

  beforeAll(async function () {
    const moduloPrueba: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduloPrueba.createNestApplication<NestExpressApplication>();
    configurarAplicacion(app);
    await app.init();
    prisma = clientePropietario();
    tokenEmpacador = await entrar('3000000002');
    tokenDistribuidor = await entrar('3000000003');
    tokenCliente = await entrar('3000000004');

    for (const producto of await prisma.producto.findMany()) {
      ubicacionesProductos.set(producto.id, producto.ubicacionId);
    }
    for (const ubicacion of await prisma.ubicacion.findMany()) {
      idsUbicacionesIniciales.push(ubicacion.id);
    }
    idCortina = (
      await prisma.producto.findUniqueOrThrow({
        where: { empresaId_codigo: { empresaId: EMPRESA_INICIAL_ID, codigo: 'P-006' } },
      })
    ).id;
    idEscoba = (
      await prisma.producto.findUniqueOrThrow({
        where: { empresaId_codigo: { empresaId: EMPRESA_INICIAL_ID, codigo: 'P-001' } },
      })
    ).id;
  });

  afterAll(async function () {
    for (const [id, ubicacionId] of ubicacionesProductos) {
      await prisma.producto.update({ where: { id }, data: { ubicacionId } });
    }
    await prisma.ubicacion.deleteMany({ where: { id: { notIn: idsUbicacionesIniciales } } });
    await app.close();
  });

  it('el listado trae las 4 ubicaciones de la semilla en orden y con su conteo', async function () {
    const ubicaciones = await listarUbicaciones();

    expect(
      ubicaciones.map(function (ubicacion) {
        return [ubicacion.cuarto, ubicacion.caja, ubicacion.productos];
      }),
    ).toEqual([
      ['Cuarto 1', 'Caja 1', 2],
      ['Cuarto 1', 'Caja 2', 2],
      ['Cuarto 2', 'Caja 1', 2],
      ['Cuarto 2', 'Caja 2', 1],
    ]);
  });

  it('el empacador asigna Cuarto 1 / Caja 2 a la cortina, la ficha la muestra y el conteo sube', async function () {
    const antes = buscarUbicacion(await listarUbicaciones(), 'Cuarto 1', 'Caja 2');

    const respuesta = await asignar(tokenEmpacador, idCortina, {
      cuarto: 'Cuarto 1',
      caja: 'Caja 2',
    }).expect(200);

    expect((respuesta.body as ProductoResumen).ubicacion).toEqual({
      id: antes?.id,
      cuarto: 'Cuarto 1',
      caja: 'Caja 2',
    });
    const ficha = await request(app.getHttpServer())
      .get(`/api/inventario/productos/${idCortina}`)
      .set('Authorization', `Bearer ${tokenEmpacador}`)
      .expect(200);
    expect((ficha.body as ProductoDetalle).ubicacion).toMatchObject({
      cuarto: 'Cuarto 1',
      caja: 'Caja 2',
    });
    const despues = buscarUbicacion(await listarUbicaciones(), 'Cuarto 1', 'Caja 2');
    expect(despues?.productos).toBe((antes?.productos ?? 0) + 1);
  });

  it('" cuarto 1 " / "CAJA 2" reutiliza la misma ubicación sin crear otra', async function () {
    const cantidadAntes = await prisma.ubicacion.count();

    const respuesta = await asignar(tokenEmpacador, idCortina, {
      cuarto: ' cuarto 1 ',
      caja: 'CAJA 2',
    }).expect(200);

    expect((respuesta.body as ProductoResumen).ubicacion).toMatchObject({
      cuarto: 'Cuarto 1',
      caja: 'Caja 2',
    });
    expect(await prisma.ubicacion.count()).toBe(cantidadAntes);
  });

  it('Cuarto 3 / Caja 1 crea una ubicación nueva', async function () {
    const cantidadAntes = await prisma.ubicacion.count();

    const respuesta = await asignar(tokenEmpacador, idCortina, {
      cuarto: 'Cuarto   3',
      caja: 'Caja 1',
    }).expect(200);

    expect((respuesta.body as ProductoResumen).ubicacion).toMatchObject({
      cuarto: 'Cuarto 3',
      caja: 'Caja 1',
    });
    expect(await prisma.ubicacion.count()).toBe(cantidadAntes + 1);
    expect(buscarUbicacion(await listarUbicaciones(), 'Cuarto 3', 'Caja 1')?.productos).toBe(1);
  });

  it('filtra por ubicacionId', async function () {
    const nueva = buscarUbicacion(await listarUbicaciones(), 'Cuarto 3', 'Caja 1');

    const respuesta = await listarProductos({ ubicacionId: String(nueva?.id) }).expect(200);

    expect(codigos(respuesta.body)).toEqual(['P-006']);
  });

  it('quitar la ubicación deja ubicacion null y la ubicación vacía no se borra', async function () {
    const respuesta = await quitar(tokenEmpacador, idCortina).expect(200);

    expect((respuesta.body as ProductoResumen).ubicacion).toBeNull();
    expect(buscarUbicacion(await listarUbicaciones(), 'Cuarto 3', 'Caja 1')?.productos).toBe(0);
  });

  it('filtra los productos sin ubicación', async function () {
    const respuesta = await listarProductos({ sinUbicacion: 'true' }).expect(200);

    expect(codigos(respuesta.body)).toEqual(['P-006']);
  });

  it('ubicacionId y sinUbicacion juntos responden 400', async function () {
    const respuesta = await listarProductos({ ubicacionId: '1', sinUbicacion: 'true' }).expect(400);

    expect((respuesta.body as { message: string }).message).toBe(
      'Filtra por ubicacionId o por sinUbicacion, no por los dos',
    );
  });

  it('2 asignaciones simultáneas a una ubicación nueva idéntica crean una sola ubicación', async function () {
    const respuestas = await Promise.all([
      asignar(tokenEmpacador, idCortina, { cuarto: 'Cuarto 9', caja: 'Caja 9' }),
      asignar(tokenEmpacador, idEscoba, { cuarto: 'Cuarto 9', caja: 'Caja 9' }),
    ]);

    expect(
      respuestas.map(function (respuesta) {
        return respuesta.status;
      }),
    ).toEqual([200, 200]);
    expect(await contarUbicaciones('Cuarto 9', 'Caja 9')).toBe(1);
    const [primera, segunda] = respuestas.map(function (respuesta) {
      return (respuesta.body as ProductoResumen).ubicacion?.id;
    });
    expect(primera).toBe(segunda);
  });

  it('distribuidor y cliente reciben 403', async function () {
    for (const token of [tokenDistribuidor, tokenCliente]) {
      await request(app.getHttpServer())
        .get(RUTA_UBICACIONES)
        .set('Authorization', `Bearer ${token}`)
        .expect(403);
      await asignar(token, idCortina, { cuarto: 'Cuarto 1', caja: 'Caja 1' }).expect(403);
      await quitar(token, idCortina).expect(403);
    }
  });

  it('un producto inexistente responde 404', async function () {
    await asignar(tokenEmpacador, 999999, { cuarto: 'Cuarto 1', caja: 'Caja 1' }).expect(404);
    await quitar(tokenEmpacador, 999999).expect(404);
  });

  it.each([
    [{ cuarto: '', caja: 'Caja 1' }, 'El cuarto es obligatorio'],
    [{ cuarto: '    ', caja: 'Caja 1' }, 'El cuarto es obligatorio'],
    [{ caja: 'Caja 1' }, 'El cuarto es obligatorio'],
    [{ cuarto: 'Cuarto 1', caja: 'x'.repeat(41) }, 'La caja debe tener entre 1 y 40 caracteres'],
  ])('%j responde 400', async function (cuerpo: object, esperado: string) {
    const respuesta = await asignar(tokenEmpacador, idCortina, cuerpo).expect(400);

    expect((respuesta.body as { message: string[] }).message).toEqual([esperado]);
  });
});
