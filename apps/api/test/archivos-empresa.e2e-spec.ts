import 'dotenv/config';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test, TestingModule } from '@nestjs/testing';
import { createHash, randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import sharp from 'sharp';
import request from 'supertest';
import type {
  DetalleDevolucion,
  FotoProducto,
  ProductoCatalogoDetalle,
  RespuestaInicioSesion,
} from '@almacenity/tipos';
import { AppModule } from './../src/app.module';
import { EMPRESA_INICIAL_ID } from './../src/comun/contexto/contexto-peticion';
import { configurarAplicacion } from './../src/comun/configurar-aplicacion';
import { MENSAJE_ENLACE_ARCHIVO_INVALIDO } from './../src/comun/almacenamiento/servidor-archivos';
import type { PrismaClient } from './../src/generated/prisma/client';
import { copiarArchivosEmpresa, type ResultadoCopia } from './../prisma/copia-archivos-empresa';
import {
  HOST_EMPRESA_B,
  CONTRASENA_EMPRESA_B,
  limpiarEmpresaB,
  sembrarEmpresaB,
  type SemillaEmpresaB,
} from './aislamiento/semilla-empresa-b';
import { DOMINIO_E2E, hostDeEmpresa, hostDeToken } from './dominio-e2e';
import { numeroPedidoNuevo } from './numeracion-prueba';
import { clientePropietario, usuarioDeEmpresaInicial } from './propietario';

const RUTA_ARCHIVOS = '/api/archivos/';
const HOST_A = hostDeEmpresa('principal');
const HOSTS_DESCONOCIDOS = [`desconocida.${DOMINIO_E2E}`, DOMINIO_E2E, `otra.${HOST_A}`];
const CONTRASENA_SEMILLA = process.env.SEMILLA_DUENO_CONTRASENA as string;

function huella(contenido: Buffer | string): string {
  return createHash('sha256').update(contenido).digest('hex');
}

function partes(url: string): { ruta: string; expira: string; firma: string } {
  const [ruta, consulta] = url.split('?');
  const parametros = new URLSearchParams(consulta);
  return {
    ruta,
    expira: parametros.get('expira') as string,
    firma: parametros.get('firma') as string,
  };
}

describe('Archivos por empresa (e2e)', function () {
  let app: NestExpressApplication;
  let prisma: PrismaClient;
  let directorio: string;
  let semilla: SemillaEmpresaB;
  let tokenA: string;
  let tokenB: string;
  let productoA: number;
  let varianteA: number;
  let devolucionA: number;
  let devolucionB: number;
  let jpeg: Buffer;
  const pedidosA: number[] = [];
  const fotosProductoA: number[] = [];

  function servidor() {
    return request(app.getHttpServer());
  }

  async function entrar(telefono: string, contrasena: string, host?: string): Promise<string> {
    const peticion = servidor().post('/api/seguridad/iniciar-sesion');
    const respuesta = await (host ? peticion.set('Host', host) : peticion)
      .send({ telefono, contrasena })
      .expect(200);
    return (respuesta.body as RespuestaInicioSesion).tokenAcceso;
  }

  function ruta(clave: string): string {
    return join(directorio, clave);
  }

  async function escribir(clave: string, contenido: string): Promise<void> {
    await mkdir(dirname(ruta(clave)), { recursive: true });
    await writeFile(ruta(clave), contenido);
  }

  async function subirFotoProducto(token: string, productoId: number): Promise<FotoProducto> {
    const respuesta = await servidor()
      .post(`/api/inventario/productos/${productoId}/fotos`)
      .set('Authorization', `Bearer ${token}`)
      .set('Host', hostDeToken(token))
      .attach('foto', jpeg, 'foto.jpg')
      .expect(201);
    return respuesta.body as FotoProducto;
  }

  async function subirFotoDevolucion(token: string, id: number): Promise<DetalleDevolucion> {
    const respuesta = await servidor()
      .post(`/api/ventas/devoluciones/${id}/fotos`)
      .set('Authorization', `Bearer ${token}`)
      .set('Host', hostDeToken(token))
      .attach('foto', jpeg, 'foto.jpg')
      .expect(201);
    return respuesta.body as DetalleDevolucion;
  }

  async function detalleDevolucion(token: string, id: number): Promise<request.Response> {
    return servidor()
      .get(`/api/ventas/devoluciones/${id}`)
      .set('Authorization', `Bearer ${token}`)
      .set('Host', hostDeToken(token));
  }

  async function crearDevolucionA(): Promise<number> {
    const encargada = await prisma.usuario.findUniqueOrThrow({
      where: usuarioDeEmpresaInicial('3000000001'),
    });
    const cliente = await prisma.cliente.findFirstOrThrow({ where: { telefono: '3000000101' } });
    const pedido = await prisma.pedido.create({
      data: {
        empresaId: EMPRESA_INICIAL_ID,
        numero: await numeroPedidoNuevo(prisma),
        clienteId: cliente.id,
        creadoPorId: encargada.id,
        estado: 'entregado',
        total: 9900,
        detalles: {
          create: [
            { varianteId: varianteA, cantidad: 1, precioUnitario: 9900, costoUnitario: 5000 },
          ],
        },
      },
      include: { detalles: true },
    });
    pedidosA.push(pedido.id);
    const devolucion = await prisma.devolucion.create({
      data: {
        empresaId: EMPRESA_INICIAL_ID,
        pedidoDetalleId: pedido.detalles[0].id,
        cantidad: 1,
        motivo: 'Archivos e2e A',
      },
    });
    return devolucion.id;
  }

  async function crearDevolucionB(): Promise<number> {
    const detalle = await prisma.pedidoDetalle.findFirstOrThrow({
      where: { pedidoId: semilla.pedidoId },
    });
    const devolucion = await prisma.devolucion.create({
      data: {
        empresaId: semilla.empresaId,
        pedidoDetalleId: detalle.id,
        cantidad: 1,
        motivo: 'Archivos e2e B',
      },
    });
    return devolucion.id;
  }

  beforeAll(async function () {
    directorio = await mkdtemp(join(tmpdir(), 'almacenity-archivos-empresa-'));
    process.env.ALMACENAMIENTO = 'local';
    process.env.ALMACENAMIENTO_DIRECTORIO = directorio;
    const modulo: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = modulo.createNestApplication<NestExpressApplication>();
    configurarAplicacion(app);
    await app.init();
    prisma = clientePropietario();
    await limpiarEmpresaB(prisma);
    semilla = await sembrarEmpresaB(prisma);
    tokenA = await entrar('3000000001', CONTRASENA_SEMILLA);
    tokenB = await entrar(
      semilla.usuarios.encargada.telefono,
      CONTRASENA_EMPRESA_B,
      HOST_EMPRESA_B,
    );
    const variante = await prisma.variante.findFirstOrThrow({
      where: { producto: { codigo: 'P-001' } },
      orderBy: { id: 'asc' },
    });
    varianteA = variante.id;
    productoA = variante.productoId;
    devolucionA = await crearDevolucionA();
    devolucionB = await crearDevolucionB();
    jpeg = await sharp({
      create: { width: 40, height: 30, channels: 3, background: { r: 20, g: 90, b: 160 } },
    })
      .jpeg()
      .toBuffer();
  });

  afterAll(async function () {
    await prisma.productoFoto.deleteMany({ where: { id: { in: fotosProductoA } } });
    const devolucion = { pedidoDetalle: { pedidoId: { in: pedidosA } } };
    await prisma.devolucionFoto.deleteMany({ where: { devolucion } });
    await prisma.devolucion.deleteMany({ where: devolucion });
    await prisma.pedidoDetalle.deleteMany({ where: { pedidoId: { in: pedidosA } } });
    await prisma.pedido.deleteMany({ where: { id: { in: pedidosA } } });
    await limpiarEmpresaB(prisma);
    await app.close();
    await rm(directorio, { recursive: true, force: true });
    delete process.env.ALMACENAMIENTO_DIRECTORIO;
  });

  describe('fotos de productos', function () {
    let fotoA: FotoProducto;
    let fotoB: FotoProducto;

    beforeAll(async function () {
      fotoA = await subirFotoProducto(tokenA, productoA);
      fotosProductoA.push(fotoA.id);
      fotoB = await subirFotoProducto(tokenB, semilla.productoId);
    });

    it('guarda cada foto bajo el prefijo de la empresa del usuario', function () {
      expect(fotoA.url).toMatch(
        new RegExp(`^/api/archivos/empresas/1/productos/${productoA}/[0-9a-f-]{36}\\.webp$`),
      );
      expect(fotoB.url).toMatch(
        new RegExp(
          `^/api/archivos/empresas/${semilla.empresaId}/productos/${semilla.productoId}/[0-9a-f-]{36}\\.webp$`,
        ),
      );
      expect(existsSync(ruta(fotoA.url.slice(RUTA_ARCHIVOS.length)))).toBe(true);
      expect(existsSync(ruta(fotoB.urlMiniatura.slice(RUTA_ARCHIVOS.length)))).toBe(true);
    });

    it('sirve sin token las fotos de la empresa del catálogo', async function () {
      await servidor().get(fotoA.url).expect(200).expect('Content-Type', 'image/webp');
      await servidor().get(fotoA.urlMiniatura).expect(200);
    });

    it('no sirve las fotos de B aunque el archivo exista, ni con token de B', async function () {
      await servidor().get(fotoB.url).expect(404);
      await servidor().get(fotoB.url).set('Authorization', `Bearer ${tokenB}`).expect(404);
      await servidor().get(fotoB.urlMiniatura).expect(404);
    });

    it('cada subdominio sirve las fotos de su empresa', async function () {
      for (const url of [fotoA.url, fotoA.urlMiniatura]) {
        await servidor()
          .get(url)
          .set('Host', HOST_A)
          .expect(200)
          .expect('Content-Type', 'image/webp')
          .expect('Cache-Control', 'public, max-age=31536000, immutable');
      }
      for (const url of [fotoB.url, fotoB.urlMiniatura]) {
        await servidor().get(url).set('Host', HOST_EMPRESA_B).expect(200);
      }
    });

    it('A no sirve las fotos de B ni B las de A, aunque el archivo exista', async function () {
      for (const url of [fotoB.url, fotoB.urlMiniatura]) {
        await servidor().get(url).set('Host', HOST_A).expect(404);
      }
      for (const url of [fotoA.url, fotoA.urlMiniatura]) {
        await servidor().get(url).set('Host', HOST_EMPRESA_B).expect(404);
        await servidor()
          .get(url)
          .set('Host', HOST_EMPRESA_B)
          .set('Authorization', `Bearer ${tokenA}`)
          .expect(404);
      }
    });

    it('la ruta de otra empresa responde igual que un archivo inexistente', async function () {
      const ajena = await servidor().get(fotoB.url).set('Host', HOST_A).expect(404);
      const inexistente = await servidor()
        .get(fotoA.url.replace(/[0-9a-f-]{36}\.webp$/, `${randomUUID()}.webp`))
        .set('Host', HOST_A)
        .expect(404);

      expect(ajena.body).toEqual(inexistente.body);
    });

    it.each(HOSTS_DESCONOCIDOS)('%s responde 404 a las fotos de A y de B', async function (host) {
      for (const url of [fotoA.url, fotoB.url]) {
        await servidor().get(url).set('Host', host).expect(404);
      }
    });

    it('una empresa inactiva deja de servir sus fotos', async function () {
      await prisma.empresa.update({ where: { id: semilla.empresaId }, data: { activa: false } });
      try {
        await servidor().get(fotoB.url).set('Host', HOST_EMPRESA_B).expect(404);
      } finally {
        await prisma.empresa.update({ where: { id: semilla.empresaId }, data: { activa: true } });
      }
    });

    it('una empresa suspendida sigue sirviendo sus fotos públicas (15j)', async function () {
      await prisma.$executeRaw`
        UPDATE empresas SET estado_operativo = 'suspendida', version_estado = version_estado + 1
        WHERE id = ${semilla.empresaId}`;
      try {
        for (const url of [fotoB.url, fotoB.urlMiniatura]) {
          await servidor().get(url).set('Host', HOST_EMPRESA_B).expect(200);
        }
      } finally {
        await prisma.$executeRaw`
          UPDATE empresas SET estado_operativo = 'activa', version_estado = version_estado + 1
          WHERE id = ${semilla.empresaId}`;
      }
    });

    it('encabezados y consulta del cliente no cambian la empresa', async function () {
      await servidor()
        .get(`${fotoB.url}?empresaId=${semilla.empresaId}`)
        .set('Host', HOST_A)
        .set('X-Forwarded-Host', HOST_EMPRESA_B)
        .set('X-Empresa-Id', String(semilla.empresaId))
        .expect(404);
    });

    it('el catálogo de cada subdominio entrega URLs que ese subdominio sirve', async function () {
      const detalleB = (
        await servidor()
          .get(`/api/catalogo/productos/${semilla.productoId}`)
          .set('Host', HOST_EMPRESA_B)
          .expect(200)
      ).body as ProductoCatalogoDetalle;
      const detalleA = (
        await servidor().get(`/api/catalogo/productos/${productoA}`).set('Host', HOST_A).expect(200)
      ).body as ProductoCatalogoDetalle;

      const urlsB = detalleB.fotos.flatMap(function (foto) {
        return [foto.url, foto.urlMiniatura];
      });
      const urlsA = detalleA.fotos.flatMap(function (foto) {
        return [foto.url, foto.urlMiniatura];
      });
      expect(urlsB).toEqual(expect.arrayContaining([fotoB.url, fotoB.urlMiniatura]));
      expect(urlsA).toEqual(expect.arrayContaining([fotoA.url, fotoA.urlMiniatura]));
      for (const url of urlsB) {
        expect(url.startsWith(`/api/archivos/empresas/${semilla.empresaId}/`)).toBe(true);
        await servidor().get(url).set('Host', HOST_EMPRESA_B).expect(200);
      }
      for (const url of urlsA) {
        expect(url).not.toContain(`/empresas/${semilla.empresaId}/`);
      }
      await servidor().get(fotoA.url).set('Host', HOST_A).expect(200);
    });

    it('no encuentra una foto de B bajo el prefijo de A', async function () {
      const bajoA = fotoB.url.replace(`/empresas/${semilla.empresaId}/`, '/empresas/1/');

      await servidor().get(bajoA).expect(404);
    });

    it('la ruta privada no sirve fotos de productos', async function () {
      await servidor()
        .get(fotoA.url.replace('/api/archivos/', '/api/archivos/privados/'))
        .expect(404);
    });
  });

  describe('fotos de devoluciones', function () {
    let urlA: string;
    let urlB: string;
    let filaA: string;
    let filaB: string;

    beforeAll(async function () {
      urlA = (await subirFotoDevolucion(tokenA, devolucionA)).fotos[0].url;
      urlB = (await subirFotoDevolucion(tokenB, devolucionB)).fotos[0].url;
      filaA = (
        await prisma.devolucionFoto.findFirstOrThrow({ where: { devolucionId: devolucionA } })
      ).url;
      filaB = (
        await prisma.devolucionFoto.findFirstOrThrow({ where: { devolucionId: devolucionB } })
      ).url;
    });

    it('guarda bajo el prefijo de la empresa y responde una URL firmada', function () {
      expect(filaA).toMatch(
        new RegExp(`^/api/archivos/empresas/1/devoluciones/${devolucionA}/[0-9a-f-]{36}\\.webp$`),
      );
      expect(filaB).toMatch(
        new RegExp(
          `^/api/archivos/empresas/${semilla.empresaId}/devoluciones/${devolucionB}/[0-9a-f-]{36}\\.webp$`,
        ),
      );
      expect(partes(urlA).ruta).toBe(filaA.replace('/api/archivos/', '/api/archivos/privados/'));
      expect(partes(urlB).ruta).toBe(filaB.replace('/api/archivos/', '/api/archivos/privados/'));
    });

    it('cada empresa abre su foto con la URL firmada que recibió', async function () {
      const consultaA = await detalleDevolucion(tokenA, devolucionA);
      const consultaB = await detalleDevolucion(tokenB, devolucionB);

      for (const url of [
        (consultaA.body as DetalleDevolucion).fotos[0].url,
        (consultaB.body as DetalleDevolucion).fotos[0].url,
      ]) {
        const archivo = await servidor().get(url).expect(200);
        expect(archivo.headers['content-type']).toBe('image/webp');
        expect(archivo.headers['cache-control']).toMatch(/^private, max-age=\d+$/);
      }
    });

    it('A no obtiene el detalle ni una URL firmada de la devolución de B', async function () {
      const respuesta = await detalleDevolucion(tokenA, devolucionB);

      expect(respuesta.status).toBe(404);
      expect(respuesta.text).not.toContain(filaB.slice(RUTA_ARCHIVOS.length));
    });

    it('no sirve la URL guardada sin firma, ni por la ruta pública ni por la privada', async function () {
      await servidor().get(filaA).expect(404);
      await servidor()
        .get(filaA)
        .set('Authorization', `Bearer ${tokenA}`)
        .set('Host', hostDeToken(tokenA))
        .expect(404);
      await servidor()
        .get(filaB.replace('/api/archivos/', '/api/archivos/privados/'))
        .set('Authorization', `Bearer ${tokenA}`)
        .set('Host', hostDeToken(tokenA))
        .expect(403);
    });

    it('rechaza la firma de A aplicada a la foto de B y una firma alterada', async function () {
      const deA = partes(urlA);
      const deB = partes(urlB);

      const ajena = await servidor()
        .get(deB.ruta)
        .query({ expira: deA.expira, firma: deA.firma })
        .expect(403);
      expect((ajena.body as { message: string }).message).toBe(MENSAJE_ENLACE_ARCHIVO_INVALIDO);
      const alterada = `${deA.firma.slice(0, -1)}${deA.firma.endsWith('A') ? 'B' : 'A'}`;
      await servidor().get(deA.ruta).query({ expira: deA.expira, firma: alterada }).expect(403);
      await servidor()
        .get(deA.ruta)
        .query({ expira: String(Number(deA.expira) + 900), firma: deA.firma })
        .expect(403);
    });

    it('responde 404 si el archivo firmado ya no existe', async function () {
      await rm(ruta(filaA.slice(RUTA_ARCHIVOS.length)));
      try {
        await servidor().get(urlA).expect(404);
      } finally {
        await writeFile(ruta(filaA.slice(RUTA_ARCHIVOS.length)), 'restaurado');
      }
    });

    it('deja las URL que no son archivos propios sin firmar', async function () {
      const demo = await prisma.devolucionFoto.create({
        data: {
          empresaId: EMPRESA_INICIAL_ID,
          devolucionId: devolucionA,
          url: '/demo/devoluciones/foto-demo-1.svg',
        },
      });
      try {
        const detalle = (await detalleDevolucion(tokenA, devolucionA)).body as DetalleDevolucion;

        expect(detalle.fotos).toContainEqual({
          id: demo.id,
          url: '/demo/devoluciones/foto-demo-1.svg',
        });
      } finally {
        await prisma.devolucionFoto.delete({ where: { id: demo.id } });
      }
    });
  });

  describe('rutas antiguas durante la transición', function () {
    it('sirve los archivos que siguen en productos/ y devoluciones/', async function () {
      const archivo = `${randomUUID()}.webp`;
      await escribir(`productos/${productoA}/${archivo}`, 'antiguo producto');
      await escribir(`devoluciones/${devolucionA}/${archivo}`, 'antigua devolución');

      const producto = await servidor().get(`/api/archivos/productos/${productoA}/${archivo}`);
      const devolucion = await servidor().get(
        `/api/archivos/devoluciones/${devolucionA}/${archivo}`,
      );

      expect(producto.status).toBe(200);
      expect(devolucion.status).toBe(200);
      for (const host of [HOST_A, HOST_EMPRESA_B, ...HOSTS_DESCONOCIDOS]) {
        await servidor()
          .get(`/api/archivos/productos/${productoA}/${archivo}`)
          .set('Host', host)
          .expect(200);
        await servidor()
          .get(`/api/archivos/devoluciones/${devolucionA}/${archivo}`)
          .set('Host', host)
          .expect(200);
      }
    });

    it.each([
      '/api/archivos/productos/1/..%2F..%2F..%2Fetc%2Fpasswd',
      '/api/archivos/..%2F..%2Fpackage.json',
      '/api/archivos/empresas/1/productos/1/%2e%2e%2f%2e%2e%2fdevoluciones%2f1%2fx.webp',
      '/api/archivos/privados/empresas/1/devoluciones/1/x.webp?expira=1&firma=x',
      '/api/archivos/empresas/1/productos/1/',
      '/api/archivos/empresas/2/productos/1/..%2F..%2F..%2F1%2Fproductos%2F1%2Fx.webp',
      '/api/archivos/empresas/01/productos/1/00000000-0000-0000-0000-000000000000.webp',
      '/api/archivos/empresas/1/productos/1/00000000-0000-0000-0000-000000000000.webp/',
    ])('responde 404 a la ruta inválida %s', async function (direccion) {
      await servidor().get(direccion).expect(404);
      await servidor().get(direccion).set('Host', HOST_A).expect(404);
      await servidor().get(direccion).set('Host', HOST_EMPRESA_B).expect(404);
    });
  });

  describe('copia de archivos al prefijo de la empresa', function () {
    interface Caso {
      id: number;
      archivo: string;
    }
    let producto: Caso;
    let devolucion: Caso;
    let conflicto: Caso;
    let faltante: Caso;
    let manipulada: Caso;
    let interrumpida: Caso;
    let deB: Caso;

    function antigua(tipo: 'productos' | 'devoluciones', duenoId: number, archivo: string) {
      return `${tipo}/${duenoId}/${archivo}`;
    }

    function nueva(
      empresaId: number,
      tipo: 'productos' | 'devoluciones',
      duenoId: number,
      archivo: string,
    ) {
      return `empresas/${empresaId}/${tipo}/${duenoId}/${archivo}`;
    }

    async function fotoProductoAntigua(contenido: string | null): Promise<Caso> {
      const archivo = randomUUID();
      const url = `${RUTA_ARCHIVOS}${antigua('productos', productoA, `${archivo}.webp`)}`;
      const urlMiniatura = url.replace('.webp', '-miniatura.webp');
      if (contenido !== null) {
        await escribir(antigua('productos', productoA, `${archivo}.webp`), contenido);
        await escribir(
          antigua('productos', productoA, `${archivo}-miniatura.webp`),
          `${contenido}-m`,
        );
      }
      const fila = await prisma.productoFoto.create({
        data: {
          empresaId: EMPRESA_INICIAL_ID,
          productoId: productoA,
          url,
          urlMiniatura,
          principal: false,
        },
      });
      fotosProductoA.push(fila.id);
      return { id: fila.id, archivo };
    }

    function problemasDe(resultado: ResultadoCopia, tabla: string, id: number): string[] {
      return resultado.problemas.filter(function (problema) {
        return problema.startsWith(`${tabla} ${id}:`);
      });
    }

    async function urlsProducto(id: number) {
      return prisma.productoFoto.findUniqueOrThrow({
        where: { id },
        select: { url: true, urlMiniatura: true },
      });
    }

    async function urlDevolucion(id: number) {
      return (await prisma.devolucionFoto.findUniqueOrThrow({ where: { id } })).url;
    }

    function copiar(modo: 'copiar' | 'verificar' | 'revertir') {
      return copiarArchivosEmpresa(prisma, directorio, 1, modo);
    }

    beforeAll(async function () {
      producto = await fotoProductoAntigua('producto');
      faltante = await fotoProductoAntigua(null);
      conflicto = await fotoProductoAntigua('origen del conflicto');
      await escribir(nueva(1, 'productos', productoA, `${conflicto.archivo}.webp`), 'otro');
      interrumpida = await fotoProductoAntigua('interrumpida');
      await escribir(
        nueva(1, 'productos', productoA, `${interrumpida.archivo}.webp`),
        'interrumpida',
      );
      const archivoManipulado = randomUUID();
      await escribir(antigua('productos', semilla.productoId, `${archivoManipulado}.webp`), 'x');
      const filaManipulada = await prisma.productoFoto.create({
        data: {
          empresaId: EMPRESA_INICIAL_ID,
          productoId: productoA,
          url: `${RUTA_ARCHIVOS}productos/${semilla.productoId}/${archivoManipulado}.webp`,
          urlMiniatura: `${RUTA_ARCHIVOS}productos/${productoA}/../../${archivoManipulado}.webp`,
          principal: false,
        },
      });
      fotosProductoA.push(filaManipulada.id);
      manipulada = { id: filaManipulada.id, archivo: archivoManipulado };

      const archivoDevolucion = randomUUID();
      await escribir(
        antigua('devoluciones', devolucionA, `${archivoDevolucion}.webp`),
        'devolución',
      );
      const filaDevolucion = await prisma.devolucionFoto.create({
        data: {
          empresaId: EMPRESA_INICIAL_ID,
          devolucionId: devolucionA,
          url: `${RUTA_ARCHIVOS}${antigua('devoluciones', devolucionA, `${archivoDevolucion}.webp`)}`,
        },
      });
      devolucion = { id: filaDevolucion.id, archivo: archivoDevolucion };

      const archivoB = randomUUID();
      await escribir(antigua('devoluciones', devolucionB, `${archivoB}.webp`), 'de B');
      const filaB = await prisma.devolucionFoto.create({
        data: {
          empresaId: semilla.empresaId,
          devolucionId: devolucionB,
          url: `${RUTA_ARCHIVOS}${antigua('devoluciones', devolucionB, `${archivoB}.webp`)}`,
        },
      });
      deB = { id: filaB.id, archivo: archivoB };
    });

    it('verificar no escribe archivos ni cambia URLs y reporta lo pendiente', async function () {
      const antes = await urlsProducto(producto.id);

      const resultado = await copiar('verificar');

      expect(await urlsProducto(producto.id)).toEqual(antes);
      expect(existsSync(ruta(nueva(1, 'productos', productoA, `${producto.archivo}.webp`)))).toBe(
        false,
      );
      expect(resultado.productoFotos.pendientes).toBeGreaterThanOrEqual(2);
      expect(resultado.devolucionFotos.pendientes).toBeGreaterThanOrEqual(1);
      expect(problemasDe(resultado, 'producto_fotos', producto.id)).toEqual([]);
      expect(problemasDe(resultado, 'producto_fotos', faltante.id)).toEqual([
        `producto_fotos ${faltante.id}: falta el archivo de origen productos/${productoA}/${faltante.archivo}.webp`,
      ]);
    });

    it('copia, verifica el contenido, conserva el origen y actualiza las URLs', async function () {
      const resultado = await copiar('copiar');

      const destino = nueva(1, 'productos', productoA, `${producto.archivo}.webp`);
      expect(await readFile(ruta(destino), 'utf8')).toBe('producto');
      expect(
        await readFile(
          ruta(nueva(1, 'productos', productoA, `${producto.archivo}-miniatura.webp`)),
          'utf8',
        ),
      ).toBe('producto-m');
      expect(existsSync(ruta(antigua('productos', productoA, `${producto.archivo}.webp`)))).toBe(
        true,
      );
      expect(await urlsProducto(producto.id)).toEqual({
        url: `${RUTA_ARCHIVOS}${destino}`,
        urlMiniatura: `${RUTA_ARCHIVOS}${destino.replace('.webp', '-miniatura.webp')}`,
      });
      expect(await urlDevolucion(devolucion.id)).toBe(
        `${RUTA_ARCHIVOS}${nueva(1, 'devoluciones', devolucionA, `${devolucion.archivo}.webp`)}`,
      );
      expect(problemasDe(resultado, 'producto_fotos', producto.id)).toEqual([]);
      expect(resultado.archivosCopiados).toBeGreaterThanOrEqual(3);
    });

    it('sirve la foto copiada por la ruta nueva y la de devolución solo firmada', async function () {
      const { url } = await urlsProducto(producto.id);
      await servidor().get(url).expect(200);
      const filaDevolucion = await urlDevolucion(devolucion.id);
      await servidor().get(filaDevolucion).expect(404);

      const detalle = (await detalleDevolucion(tokenA, devolucionA)).body as DetalleDevolucion;
      const firmada = detalle.fotos.find(function (foto) {
        return foto.id === devolucion.id;
      }) as { url: string };
      const archivo = await servidor().get(firmada.url).expect(200);
      expect(Buffer.from(archivo.body as Buffer).toString()).toBe('devolución');
    });

    it('termina una copia interrumpida si el destino ya es idéntico', async function () {
      expect((await urlsProducto(interrumpida.id)).url).toBe(
        `${RUTA_ARCHIVOS}${nueva(1, 'productos', productoA, `${interrumpida.archivo}.webp`)}`,
      );
    });

    it('no sobrescribe un destino distinto y deja la fila sin cambios', async function () {
      const resultado = await copiar('copiar');

      expect(problemasDe(resultado, 'producto_fotos', conflicto.id)).toEqual([
        `producto_fotos ${conflicto.id}: el destino empresas/1/productos/${productoA}/${conflicto.archivo}.webp ya existe con otro contenido que productos/${productoA}/${conflicto.archivo}.webp; no se sobrescribe`,
      ]);
      expect(
        await readFile(ruta(nueva(1, 'productos', productoA, `${conflicto.archivo}.webp`)), 'utf8'),
      ).toBe('otro');
      expect((await urlsProducto(conflicto.id)).url).toBe(
        `${RUTA_ARCHIVOS}productos/${productoA}/${conflicto.archivo}.webp`,
      );
    });

    it('omite las URLs manipuladas sin copiar ni actualizar', async function () {
      const antes = await urlsProducto(manipulada.id);

      const resultado = await copiar('copiar');

      expect(problemasDe(resultado, 'producto_fotos', manipulada.id)).toEqual([
        `producto_fotos ${manipulada.id}: URL no reconocida o de otro propietario; se omite`,
      ]);
      expect(await urlsProducto(manipulada.id)).toEqual(antes);
      expect(
        existsSync(ruta(nueva(1, 'productos', semilla.productoId, `${manipulada.archivo}.webp`))),
      ).toBe(false);
    });

    it('no toca los archivos ni las filas de otra empresa', async function () {
      await copiar('copiar');

      expect(await urlDevolucion(deB.id)).toBe(
        `${RUTA_ARCHIVOS}devoluciones/${devolucionB}/${deB.archivo}.webp`,
      );
      expect(existsSync(ruta(nueva(1, 'devoluciones', devolucionB, `${deB.archivo}.webp`)))).toBe(
        false,
      );
      expect(
        existsSync(
          ruta(nueva(semilla.empresaId, 'devoluciones', devolucionB, `${deB.archivo}.webp`)),
        ),
      ).toBe(false);
    });

    it('al reintentar no copia de nuevo ni cambia los archivos ya migrados', async function () {
      const destino = ruta(nueva(1, 'productos', productoA, `${producto.archivo}.webp`));
      const antes = await stat(destino);
      const contenido = huella(await readFile(destino));

      const resultado = await copiar('copiar');

      expect(problemasDe(resultado, 'producto_fotos', producto.id)).toEqual([]);
      expect(problemasDe(resultado, 'devolucion_fotos', devolucion.id)).toEqual([]);
      expect(resultado.archivosCopiados).toBe(0);
      expect((await stat(destino)).mtimeMs).toBe(antes.mtimeMs);
      expect(huella(await readFile(destino))).toBe(contenido);
      const verificacion = await copiar('verificar');
      expect(problemasDe(verificacion, 'producto_fotos', producto.id)).toEqual([]);
      expect(verificacion.productoFotos.yaMigradas).toBeGreaterThanOrEqual(2);
    });

    it('verificar reporta un archivo migrado que falta', async function () {
      const destino = nueva(1, 'productos', productoA, `${interrumpida.archivo}-miniatura.webp`);
      const contenido = await readFile(ruta(destino));
      await rm(ruta(destino));
      try {
        const resultado = await copiar('verificar');

        expect(problemasDe(resultado, 'producto_fotos', interrumpida.id)).toEqual([
          `producto_fotos ${interrumpida.id}: falta el archivo ${destino}`,
        ]);
      } finally {
        await writeFile(ruta(destino), contenido);
      }
    });

    it('revertir restaura las URLs antiguas y se puede volver a copiar', async function () {
      const revertido = await copiar('revertir');

      expect(problemasDe(revertido, 'producto_fotos', producto.id)).toEqual([]);
      expect((await urlsProducto(producto.id)).url).toBe(
        `${RUTA_ARCHIVOS}productos/${productoA}/${producto.archivo}.webp`,
      );
      expect(await urlDevolucion(devolucion.id)).toBe(
        `${RUTA_ARCHIVOS}devoluciones/${devolucionA}/${devolucion.archivo}.webp`,
      );
      expect(
        await readFile(ruta(antigua('productos', productoA, `${producto.archivo}.webp`)), 'utf8'),
      ).toBe('producto');

      await copiar('copiar');

      expect((await urlsProducto(producto.id)).url).toBe(
        `${RUTA_ARCHIVOS}${nueva(1, 'productos', productoA, `${producto.archivo}.webp`)}`,
      );
    });
  });
});
