import 'dotenv/config';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test, TestingModule } from '@nestjs/testing';
import { existsSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';
import request from 'supertest';
import type {
  Categoria,
  FotoProducto,
  ProductoDetalle,
  ProductoResumen,
  RespuestaInicioSesion,
} from '@almacenity/tipos';
import { AppModule } from './../src/app.module';
import { configurarAplicacion } from './../src/comun/configurar-aplicacion';
import type { PrismaClient } from './../src/generated/prisma/client';
import { clientePropietario } from './propietario';

const PREFIJO_CODIGO = 'E2EF-';
const RUTA_ARCHIVOS = '/api/archivos/';
const CONTRASENA_SEMILLA = process.env.SEMILLA_DUENO_CONTRASENA as string;

describe('Fotos de productos (e2e)', function () {
  let app: NestExpressApplication;
  let prisma: PrismaClient;
  let directorio: string;
  let tokenEncargada: string;
  let tokenEmpacador: string;
  let idProducto: number;
  let primera: FotoProducto;
  let segunda: FotoProducto;

  async function limpiarRegistros() {
    const filtro = { producto: { codigo: { startsWith: PREFIJO_CODIGO } } };
    await prisma.productoFoto.deleteMany({ where: filtro });
    await prisma.precio.deleteMany({ where: filtro });
    await prisma.variante.deleteMany({ where: filtro });
    await prisma.producto.deleteMany({ where: { codigo: { startsWith: PREFIJO_CODIGO } } });
  }

  async function entrar(telefono: string) {
    const respuesta = await request(app.getHttpServer())
      .post('/api/seguridad/iniciar-sesion')
      .send({ telefono, contrasena: CONTRASENA_SEMILLA })
      .expect(200);
    return (respuesta.body as RespuestaInicioSesion).tokenAcceso;
  }

  function como(token: string, metodo: 'get' | 'post' | 'patch' | 'delete', ruta: string) {
    return request(app.getHttpServer())[metodo](ruta).set('Authorization', `Bearer ${token}`);
  }

  function rutaArchivo(url: string): string {
    return join(directorio, url.slice(RUTA_ARCHIVOS.length));
  }

  function crearJpeg(ancho: number, alto: number) {
    return sharp({
      create: { width: ancho, height: alto, channels: 3, background: { r: 30, g: 90, b: 160 } },
    })
      .jpeg()
      .toBuffer();
  }

  function subir(token: string, contenido: Buffer, nombre = 'foto.jpg') {
    return como(token, 'post', `/api/inventario/productos/${idProducto}/fotos`).attach(
      'foto',
      contenido,
      nombre,
    );
  }

  beforeAll(async function () {
    directorio = await mkdtemp(join(tmpdir(), 'almacenity-fotos-'));
    process.env.ALMACENAMIENTO = 'local';
    process.env.ALMACENAMIENTO_DIRECTORIO = directorio;
    const moduloPrueba: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduloPrueba.createNestApplication<NestExpressApplication>();
    configurarAplicacion(app);
    await app.init();
    prisma = clientePropietario();
    await limpiarRegistros();

    tokenEncargada = await entrar('3000000001');
    tokenEmpacador = await entrar('3000000002');
    const categorias = await como(tokenEncargada, 'get', '/api/inventario/categorias').expect(200);
    const creado = await como(tokenEncargada, 'post', '/api/inventario/productos')
      .send({
        codigo: `${PREFIJO_CODIGO}001`,
        nombre: 'Producto con fotos E2E',
        categoriaId: (categorias.body as Categoria[])[0].id,
        precio: 1000,
        manejaVariantes: false,
        variantes: [{ costo: 500, stockMinimo: 0 }],
      })
      .expect(201);
    idProducto = (creado.body as ProductoDetalle).id;
  });

  afterAll(async function () {
    await limpiarRegistros();
    await app.close();
    await rm(directorio, { recursive: true, force: true });
    delete process.env.ALMACENAMIENTO_DIRECTORIO;
  });

  it('sube una foto, guarda los dos archivos y los sirve sin token como image/webp', async function () {
    const respuesta = await subir(tokenEncargada, await crearJpeg(2400, 1600)).expect(201);
    primera = respuesta.body as FotoProducto;

    expect(primera).toMatchObject({ principal: true, varianteId: null });
    expect(primera.url).toMatch(
      /^\/api\/archivos\/empresas\/1\/productos\/\d+\/[0-9a-f-]{36}\.webp$/,
    );
    expect(primera.urlMiniatura).toBe(primera.url.replace('.webp', '-miniatura.webp'));
    expect(existsSync(rutaArchivo(primera.url))).toBe(true);
    expect(existsSync(rutaArchivo(primera.urlMiniatura))).toBe(true);

    const archivo = await request(app.getHttpServer()).get(primera.url).expect(200);
    expect(archivo.headers['content-type']).toBe('image/webp');
    expect(archivo.headers['cache-control']).toBe('public, max-age=31536000, immutable');
    const metadatos = await sharp(archivo.body as Buffer).metadata();
    expect(metadatos).toMatchObject({ format: 'webp', width: 1200, height: 800 });
  });

  it('sube una segunda foto que no es principal', async function () {
    const respuesta = await subir(tokenEncargada, await crearJpeg(800, 600)).expect(201);
    segunda = respuesta.body as FotoProducto;

    expect(segunda.principal).toBe(false);
  });

  it('cambia la foto principal y el detalle la muestra primero', async function () {
    const respuesta = await como(
      tokenEncargada,
      'patch',
      `/api/inventario/productos/${idProducto}/fotos/${segunda.id}/principal`,
    ).expect(200);
    expect((respuesta.body as FotoProducto).principal).toBe(true);

    const detalle = await como(
      tokenEncargada,
      'get',
      `/api/inventario/productos/${idProducto}`,
    ).expect(200);
    const fotos = (detalle.body as ProductoDetalle).fotos;
    expect(
      fotos.map(function (foto) {
        return [foto.id, foto.principal];
      }),
    ).toEqual([
      [segunda.id, true],
      [primera.id, false],
    ]);
    const listado = await como(
      tokenEncargada,
      'get',
      `/api/inventario/productos?busqueda=${PREFIJO_CODIGO}001`,
    ).expect(200);
    expect((listado.body as ProductoResumen[])[0].fotoPrincipal).toEqual({
      url: segunda.url,
      urlMiniatura: segunda.urlMiniatura,
    });
  });

  it('borra la principal, promueve la otra y elimina sus archivos', async function () {
    await como(
      tokenEncargada,
      'delete',
      `/api/inventario/productos/${idProducto}/fotos/${segunda.id}`,
    ).expect(204);

    expect(existsSync(rutaArchivo(segunda.url))).toBe(false);
    expect(existsSync(rutaArchivo(segunda.urlMiniatura))).toBe(false);
    await request(app.getHttpServer()).get(segunda.url).expect(404);
    const detalle = await como(
      tokenEncargada,
      'get',
      `/api/inventario/productos/${idProducto}`,
    ).expect(200);
    expect((detalle.body as ProductoDetalle).fotos).toEqual([
      expect.objectContaining({ id: primera.id, principal: true }),
    ]);
  });

  it('responde 404 con una foto que no pertenece al producto', async function () {
    await como(
      tokenEncargada,
      'patch',
      `/api/inventario/productos/${idProducto}/fotos/999999/principal`,
    ).expect(404);
  });

  it('responde 400 si el archivo no es una imagen', async function () {
    const respuesta = await subir(
      tokenEncargada,
      Buffer.from('texto plano disfrazado de jpg'),
      'falsa.jpg',
    ).expect(400);

    expect((respuesta.body as { message: string }).message).toBe(
      'El archivo no es una imagen válida (JPEG, PNG o WebP)',
    );
  });

  it('responde 400 si la variante no pertenece al producto', async function () {
    const respuesta = await subir(tokenEncargada, await crearJpeg(100, 100))
      .field('varianteId', '1')
      .expect(400);

    expect((respuesta.body as { message: string }).message).toBe(
      'La variante no pertenece al producto',
    );
  });

  it('rechaza un archivo de más de 10 MB con mensaje en español', async function () {
    const respuesta = await subir(
      tokenEncargada,
      Buffer.alloc(10 * 1024 * 1024 + 1),
      'enorme.jpg',
    ).expect(413);

    expect((respuesta.body as { message: string }).message).toBe(
      'La foto no puede pesar más de 10 MB',
    );
  });

  it('el empacador recibe 403 al subir', async function () {
    await subir(tokenEmpacador, await crearJpeg(100, 100)).expect(403);
  });
});
