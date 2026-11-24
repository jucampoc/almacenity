import 'dotenv/config';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import type {
  PrecioHistorial,
  ProductoDetalle,
  ProductoResumen,
  RespuestaInicioSesion,
} from '@almacenity/tipos';
import { AppModule } from './../src/app.module';
import { configurarAplicacion } from './../src/comun/configurar-aplicacion';
import { fechaEnZona, inicioDelDia } from './../src/comun/fechas/zona-horaria';
import { EMPRESA_INICIAL_ID } from './../src/comun/contexto/contexto-peticion';
import type { PrismaClient } from './../src/generated/prisma/client';
import { clientePropietario } from './propietario';

const CONTRASENA_SEMILLA = process.env.SEMILLA_DUENO_CONTRASENA as string;

function sumarDias(fecha: string, dias: number): string {
  const instante = new Date(`${fecha}T12:00:00.000Z`);
  instante.setUTCDate(instante.getUTCDate() + dias);
  return instante.toISOString().slice(0, 10);
}

describe('Precios (e2e)', function () {
  let app: NestExpressApplication;
  let prisma: PrismaClient;
  let tokenEncargada: string;
  let idEncargada: number;
  let tokenEmpacador: string;
  let idCortina: number;
  let idCanasta: number;
  const hoy = fechaEnZona(new Date());
  const idsPrecios: number[] = [];

  async function entrar(telefono: string) {
    const respuesta = await request(app.getHttpServer())
      .post('/api/seguridad/iniciar-sesion')
      .send({ telefono, contrasena: CONTRASENA_SEMILLA })
      .expect(200);
    return respuesta.body as RespuestaInicioSesion;
  }

  function ruta(productoId: number, precioId?: number) {
    const base = `/api/inventario/productos/${productoId}/precios`;
    return precioId === undefined ? base : `${base}/${precioId}`;
  }

  function programar(token: string, productoId: number, cuerpo: object) {
    return request(app.getHttpServer())
      .post(ruta(productoId))
      .set('Authorization', `Bearer ${token}`)
      .send(cuerpo);
  }

  function historial(token: string, productoId: number) {
    return request(app.getHttpServer())
      .get(ruta(productoId))
      .set('Authorization', `Bearer ${token}`);
  }

  function cancelar(token: string, productoId: number, precioId: number) {
    return request(app.getHttpServer())
      .delete(ruta(productoId, precioId))
      .set('Authorization', `Bearer ${token}`);
  }

  async function detalle(productoId: number) {
    const respuesta = await request(app.getHttpServer())
      .get(`/api/inventario/productos/${productoId}`)
      .set('Authorization', `Bearer ${tokenEncargada}`)
      .expect(200);
    return respuesta.body as ProductoDetalle;
  }

  async function enListado(codigo: string) {
    const respuesta = await request(app.getHttpServer())
      .get('/api/inventario/productos')
      .query({ busqueda: codigo })
      .set('Authorization', `Bearer ${tokenEncargada}`)
      .expect(200);
    return (respuesta.body as ProductoResumen[]).find(function (producto) {
      return producto.codigo === codigo;
    }) as ProductoResumen;
  }

  async function crear(productoId: number, cuerpo: object): Promise<PrecioHistorial> {
    const respuesta = await programar(tokenEncargada, productoId, cuerpo).expect(201);
    const precio = respuesta.body as PrecioHistorial;
    idsPrecios.push(precio.id);
    return precio;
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
    const encargada = await entrar('3000000001');
    tokenEncargada = encargada.tokenAcceso;
    idEncargada = encargada.usuario.id;
    tokenEmpacador = (await entrar('3000000002')).tokenAcceso;
    idCortina = (
      await prisma.producto.findUniqueOrThrow({
        where: { empresaId_codigo: { empresaId: EMPRESA_INICIAL_ID, codigo: 'P-006' } },
      })
    ).id;
    idCanasta = (
      await prisma.producto.findUniqueOrThrow({
        where: { empresaId_codigo: { empresaId: EMPRESA_INICIAL_ID, codigo: 'P-005' } },
      })
    ).id;
  });

  afterAll(async function () {
    await prisma.precio.deleteMany({ where: { id: { in: idsPrecios } } });
    await app.close();
  });

  it('el historial de un producto de la semilla tiene un único precio vigente', async function () {
    const respuesta = await historial(tokenEncargada, idCortina).expect(200);
    const precios = respuesta.body as PrecioHistorial[];

    expect(precios).toHaveLength(1);
    expect(precios[0]).toMatchObject({
      precio: 19900,
      estado: 'vigente',
      origen: 'persona',
      usuario: { id: idEncargada },
    });
  });

  it('un precio para hoy rige de inmediato en el listado y el detalle, y el anterior queda como anterior', async function () {
    const antes = await detalle(idCortina);
    expect(antes.precioVigente).toBe(19900);

    const precio = await crear(idCortina, { precio: 21500.5, vigenteDesde: hoy });

    expect(precio).toMatchObject({
      precio: 21500.5,
      estado: 'vigente',
      origen: 'persona',
      usuario: { id: idEncargada },
    });
    expect(Date.now() - new Date(precio.vigenteDesde).getTime()).toBeLessThan(60_000);
    expect((await detalle(idCortina)).precioVigente).toBe(21500.5);
    expect((await enListado('P-006')).precioVigente).toBe(21500.5);

    const precios = (await historial(tokenEncargada, idCortina).expect(200))
      .body as PrecioHistorial[];
    expect(
      precios.map(function (registro) {
        return [registro.precio, registro.estado];
      }),
    ).toEqual([
      [21500.5, 'vigente'],
      [19900, 'anterior'],
    ]);
    expect(precios[1].usuario.id).toBe(idEncargada);
    expect(precios[1].usuario.nombre).not.toBe('');
  });

  it('el mismo precio que el vigente con fecha de hoy responde 400', async function () {
    const respuesta = await programar(tokenEncargada, idCortina, {
      precio: 21500.5,
      vigenteDesde: hoy,
    }).expect(400);

    expect(mensaje(respuesta.body)).toBe('El precio nuevo es igual al vigente');
  });

  it('cancelar el precio vigente responde 400', async function () {
    const vigente = (
      (await historial(tokenEncargada, idCortina).expect(200)).body as PrecioHistorial[]
    )[0];

    const respuesta = await cancelar(tokenEncargada, idCortina, vigente.id).expect(400);

    expect(mensaje(respuesta.body)).toBe('Solo se pueden cancelar precios programados');
  });

  it('un precio futuro no cambia el vigente, aparece en precioProgramado y se puede cancelar', async function () {
    const fecha = sumarDias(hoy, 7);
    const vigenteAntes = (await detalle(idCanasta)).precioVigente;

    const precio = await crear(idCanasta, { precio: 16000, vigenteDesde: fecha });

    expect(precio).toMatchObject({
      precio: 16000,
      estado: 'programado',
      vigenteDesde: inicioDelDia(fecha).toISOString(),
    });
    const conProgramado = await detalle(idCanasta);
    expect(conProgramado.precioVigente).toBe(vigenteAntes);
    expect(conProgramado.precioProgramado).toEqual({
      id: precio.id,
      precio: 16000,
      vigenteDesde: inicioDelDia(fecha).toISOString(),
    });
    const precios = (await historial(tokenEncargada, idCanasta).expect(200))
      .body as PrecioHistorial[];
    expect(precios[0]).toMatchObject({ id: precio.id, estado: 'programado' });
    expect(precios[1]).toMatchObject({ estado: 'vigente' });

    await cancelar(tokenEncargada, idCanasta, precio.id).expect(204);

    expect(await prisma.precio.findUnique({ where: { id: precio.id } })).toBeNull();
    expect((await detalle(idCanasta)).precioProgramado).toBeNull();
  });

  it('la misma fecha futura dos veces responde 409', async function () {
    const fecha = sumarDias(hoy, 10);
    await crear(idCanasta, { precio: 16000, vigenteDesde: fecha });

    const respuesta = await programar(tokenEncargada, idCanasta, {
      precio: 16500,
      vigenteDesde: fecha,
    }).expect(409);

    expect(mensaje(respuesta.body)).toMatch(
      /^Ya hay un precio que inicia el .+; cancélalo para programar otro$/,
    );
  });

  it('una fecha pasada responde 400', async function () {
    const respuesta = await programar(tokenEncargada, idCanasta, {
      precio: 16000,
      vigenteDesde: sumarDias(hoy, -1),
    }).expect(400);

    expect(mensaje(respuesta.body)).toBe('La fecha de inicio no puede ser anterior a hoy');
  });

  it.each([
    ['2026-02-30', 'La fecha de inicio no es una fecha válida'],
    ['mañana', 'La fecha de inicio debe tener el formato AAAA-MM-DD'],
    ['2026-10-14T10:00:00Z', 'La fecha de inicio debe tener el formato AAAA-MM-DD'],
  ])('la fecha %s responde 400', async function (vigenteDesde: string, esperado: string) {
    const respuesta = await programar(tokenEncargada, idCanasta, {
      precio: 16000,
      vigenteDesde,
    }).expect(400);

    expect(mensaje(respuesta.body)).toEqual([esperado]);
  });

  it.each([
    [-1, 'El precio no puede ser negativo'],
    [10.555, 'El precio debe ser un número con máximo 2 decimales'],
  ])('el precio %s responde 400', async function (precio: number, esperado: string) {
    const respuesta = await programar(tokenEncargada, idCanasta, {
      precio,
      vigenteDesde: sumarDias(hoy, 3),
    }).expect(400);

    expect(mensaje(respuesta.body)).toEqual([esperado]);
  });

  it('el empacador recibe 403 en las tres rutas', async function () {
    await historial(tokenEmpacador, idCanasta).expect(403);
    await programar(tokenEmpacador, idCanasta, {
      precio: 16000,
      vigenteDesde: sumarDias(hoy, 3),
    }).expect(403);
    await cancelar(tokenEmpacador, idCanasta, 1).expect(403);
  });

  it('un producto inexistente responde 404', async function () {
    await historial(tokenEncargada, 999999).expect(404);
    await programar(tokenEncargada, 999999, {
      precio: 16000,
      vigenteDesde: sumarDias(hoy, 3),
    }).expect(404);
    await cancelar(tokenEncargada, 999999, 1).expect(404);
  });
});
