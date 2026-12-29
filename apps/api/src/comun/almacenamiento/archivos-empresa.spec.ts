import express from 'express';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import request from 'supertest';
import { AlmacenamientoLocal, MENSAJE_CLAVE_INVALIDA } from './almacenamiento-local';
import { analizarClave, claveDeEmpresa } from './claves-archivos';
import {
  derivarLlaveFirma,
  FirmaArchivos,
  TRAMO_FIRMA_SEGUNDOS,
  VIGENCIA_FIRMA_SEGUNDOS,
} from './firma-archivos';
import { MENSAJE_ENLACE_ARCHIVO_INVALIDO, ServidorArchivos } from './servidor-archivos';

const UUID = '6f1c2d3e-4a5b-4c6d-8e7f-0a1b2c3d4e5f';
const OTRO_UUID = '7a2b3c4d-5e6f-4a7b-9c8d-1e2f3a4b5c6d';
const AHORA = Date.parse('2026-11-24T15:07:00.000Z');

function firmaEn(momento: number, secreto = 'secreto-de-prueba'): FirmaArchivos {
  return new FirmaArchivos(derivarLlaveFirma(secreto), function () {
    return momento;
  });
}

function partesFirmadas(url: string): { ruta: string; expira: string; firma: string } {
  const [ruta, consulta] = url.split('?');
  const parametros = new URLSearchParams(consulta);
  return {
    ruta,
    expira: parametros.get('expira') as string,
    firma: parametros.get('firma') as string,
  };
}

describe('analizarClave', function () {
  it.each([
    [`empresas/1/productos/5/${UUID}.webp`, 1, 'productos', 5],
    [`empresas/2/productos/5/${UUID}-miniatura.webp`, 2, 'productos', 5],
    [`empresas/7/devoluciones/9/${UUID}.webp`, 7, 'devoluciones', 9],
    [`empresas/7/logos/7/${UUID}.webp`, 7, 'logos', 7],
    [`productos/5/${UUID}.webp`, null, 'productos', 5],
    [`devoluciones/9/${UUID}.webp`, null, 'devoluciones', 9],
  ])('acepta %s', function (clave, empresaId, tipo, propietarioId) {
    expect(analizarClave(clave)).toEqual({
      clave,
      empresaId,
      tipo,
      propietarioId,
      archivo: clave.slice(clave.lastIndexOf('/') + 1),
    });
  });

  it.each([
    `empresas/1/productos/5/../../2/productos/5/${UUID}.webp`,
    `empresas/1/productos/5/..%2F..%2F${UUID}.webp`,
    `empresas/1/productos/5/%2e%2e/${UUID}.webp`,
    `/empresas/1/productos/5/${UUID}.webp`,
    `empresas/1\\productos/5/${UUID}.webp`,
    `empresas/0/productos/5/${UUID}.webp`,
    `empresas/01/productos/5/${UUID}.webp`,
    `empresas/2147483648/productos/5/${UUID}.webp`,
    `empresas/1/productos/0/${UUID}.webp`,
    `empresas/1/productos/5/${UUID.toUpperCase()}.webp`,
    `empresas/1/productos/5/${UUID}.png`,
    `empresas/1/productos/5/${UUID}.webp/extra`,
    `empresas/1/productos/5/.${UUID}.webp`,
    `empresas/1/devoluciones/5/${UUID}-miniatura.webp`,
    `empresas/1/logos/1/${UUID}-miniatura.webp`,
    `empresas/1/facturas/5/${UUID}.webp`,
    `empresas/1/productos/5/${UUID}.webp.tmp`,
    'pruebas/limites-e2e.webp',
    '../../etc/passwd',
    '',
  ])('rechaza %s', function (clave) {
    expect(analizarClave(clave)).toBeNull();
  });
});

describe('AlmacenamientoLocal', function () {
  let directorio: string;
  let almacenamiento: AlmacenamientoLocal;

  beforeEach(async function () {
    directorio = await mkdtemp(join(tmpdir(), 'almacenity-claves-'));
    almacenamiento = new AlmacenamientoLocal(directorio);
  });

  afterEach(async function () {
    await rm(directorio, { recursive: true, force: true });
  });

  it('guarda bajo la clave de empresa y devuelve su URL', async function () {
    const clave = claveDeEmpresa(3, 'productos', 4, `${UUID}.webp`);

    const url = await almacenamiento.guardar(clave, Buffer.from('a'));

    expect(url).toBe(`/api/archivos/empresas/3/productos/4/${UUID}.webp`);
    expect(await readFile(join(directorio, clave), 'utf8')).toBe('a');
    expect(almacenamiento.claveDesdeUrl(url)).toBe(clave);
  });

  it('no sobrescribe un archivo existente', async function () {
    const clave = claveDeEmpresa(1, 'productos', 4, `${UUID}.webp`);
    await almacenamiento.guardar(clave, Buffer.from('original'));

    await expect(almacenamiento.guardar(clave, Buffer.from('otro'))).rejects.toThrow(/EEXIST/);
    expect(await readFile(join(directorio, clave), 'utf8')).toBe('original');
  });

  it.each(['../fuera.webp', `empresas/1/productos/4/../../../../fuera-${UUID}.webp`])(
    'rechaza guardar con la clave %s sin escribir nada',
    async function (clave) {
      await expect(almacenamiento.guardar(clave, Buffer.from('x'))).rejects.toThrow(
        MENSAJE_CLAVE_INVALIDA,
      );
      expect(existsSync(join(directorio, '..', 'fuera.webp'))).toBe(false);
    },
  );

  it('ignora eliminar una clave inválida y no borra fuera de su directorio', async function () {
    const vecino = `${directorio}-vecino.webp`;
    await writeFile(vecino, 'vecino');

    await almacenamiento.eliminar(`../${vecino.slice(dirname(directorio).length + 1)}`);

    expect(existsSync(vecino)).toBe(true);
    await rm(vecino, { force: true });
  });

  it.each([
    'https://otro.ejemplo/api/archivos/empresas/1/productos/4/x.webp',
    '/demo/devoluciones/foto-demo-1.svg',
    `/api/archivos/empresas/1/productos/4/../../2/productos/4/${UUID}.webp`,
    '/api/archivos/privados/empresas/1/devoluciones/4/x.webp',
  ])('claveDesdeUrl devuelve null para %s', function (url) {
    expect(almacenamiento.claveDesdeUrl(url)).toBeNull();
  });
});

describe('FirmaArchivos', function () {
  const clave = `empresas/1/devoluciones/4/${UUID}.webp`;

  it('firma con vencimiento por tramos y acepta la propia firma', function () {
    const firma = firmaEn(AHORA);

    const url = firma.urlFirmada(clave);
    const { ruta, expira, firma: valor } = partesFirmadas(url);

    expect(ruta).toBe(`/api/archivos/privados/${clave}`);
    expect(Number(expira) % TRAMO_FIRMA_SEGUNDOS).toBe(0);
    expect(firma.urlFirmada(clave)).toBe(url);
    const restantes = firma.segundosRestantes(clave, expira, valor) as number;
    expect(restantes).toBeGreaterThan(VIGENCIA_FIRMA_SEGUNDOS);
    expect(restantes).toBeLessThanOrEqual(VIGENCIA_FIRMA_SEGUNDOS + TRAMO_FIRMA_SEGUNDOS);
  });

  it('rechaza otra clave, otro vencimiento, otra llave, vencida y valores mal formados', function () {
    const firma = firmaEn(AHORA);
    const { expira, firma: valor } = partesFirmadas(firma.urlFirmada(clave));
    const vencida = firmaEn(AHORA + (VIGENCIA_FIRMA_SEGUNDOS + TRAMO_FIRMA_SEGUNDOS + 1) * 1000);

    expect(firma.segundosRestantes(`empresas/2/devoluciones/4/${UUID}.webp`, expira, valor)).toBe(
      null,
    );
    expect(
      firma.segundosRestantes(`empresas/1/devoluciones/4/${OTRO_UUID}.webp`, expira, valor),
    ).toBe(null);
    expect(firma.segundosRestantes(clave, String(Number(expira) + 900), valor)).toBeNull();
    expect(firmaEn(AHORA, 'otro-secreto').segundosRestantes(clave, expira, valor)).toBeNull();
    expect(vencida.segundosRestantes(clave, expira, valor)).toBeNull();
    expect(firma.segundosRestantes(clave, [expira, expira], valor)).toBeNull();
    expect(firma.segundosRestantes(clave, expira, undefined)).toBeNull();
    expect(firma.segundosRestantes(clave, `${expira}.0`, valor)).toBeNull();
    expect(firma.segundosRestantes(clave, expira, `${valor}=`)).toBeNull();
  });

  it('rechaza un vencimiento más lejano que la vigencia aunque esté firmado', function () {
    const futura = firmaEn(AHORA + 3 * 3600 * 1000);
    const { expira, firma: valor } = partesFirmadas(futura.urlFirmada(clave));

    expect(firmaEn(AHORA).segundosRestantes(clave, expira, valor)).toBeNull();
  });
});

const HOST_CENTRAL = 'app.prueba';
const EMPRESAS_POR_HOST: Record<string, number> = { 'a.prueba': 1, 'b.prueba': 2, '127.0.0.1': 1 };

describe('ServidorArchivos', function () {
  let directorio: string;
  let aplicacion: express.Express;
  const firma = firmaEn(Date.now());
  const hostsConsultados: string[] = [];

  async function escribir(clave: string, contenido = clave): Promise<void> {
    await mkdir(dirname(join(directorio, clave)), { recursive: true });
    await writeFile(join(directorio, clave), contenido);
  }

  beforeAll(async function () {
    directorio = await mkdtemp(join(tmpdir(), 'almacenity-servidor-'));
    const servidor = new ServidorArchivos(
      directorio,
      firma,
      function (host) {
        hostsConsultados.push(host);
        if (host === 'falla.prueba') {
          return Promise.reject(new Error('Base no disponible'));
        }
        return Promise.resolve(EMPRESAS_POR_HOST[host] ?? null);
      },
      function (host) {
        return host === HOST_CENTRAL;
      },
    );
    aplicacion = express();
    aplicacion.use('/api/archivos', function (peticion, respuesta, siguiente) {
      servidor.manejar(peticion, respuesta, siguiente);
    });
    aplicacion.use(function (_peticion: express.Request, respuesta: express.Response) {
      respuesta.status(404).json({ statusCode: 404 });
    });
    await escribir(`empresas/1/productos/5/${UUID}.webp`);
    await escribir(`empresas/2/productos/5/${UUID}.webp`);
    await escribir(`empresas/1/devoluciones/9/${UUID}.webp`);
    await escribir(`empresas/2/devoluciones/9/${UUID}.webp`);
    await escribir(`productos/5/${UUID}.webp`);
    await escribir(`devoluciones/9/${UUID}.webp`);
    await writeFile(join(directorio, '..', `fuera-${UUID}.webp`), 'fuera');
  });

  afterAll(async function () {
    await rm(directorio, { recursive: true, force: true });
    await rm(join(directorio, '..', `fuera-${UUID}.webp`), { force: true });
  });

  it('en el dominio central sirve las fotos de producto de cualquier empresa, pero no las de devoluciones', async function () {
    for (const empresa of [1, 2]) {
      await request(aplicacion)
        .get(`/api/archivos/empresas/${empresa}/productos/5/${UUID}.webp`)
        .set('Host', HOST_CENTRAL)
        .expect(200);
      await request(aplicacion)
        .get(`/api/archivos/empresas/${empresa}/devoluciones/9/${UUID}.webp`)
        .set('Host', HOST_CENTRAL)
        .expect(404);
    }
  });

  it('sirve las fotos de producto de la empresa del catálogo con caché pública', async function () {
    const respuesta = await request(aplicacion)
      .get(`/api/archivos/empresas/1/productos/5/${UUID}.webp`)
      .expect(200);

    expect(respuesta.headers['cache-control']).toBe('public, max-age=31536000, immutable');
    expect(respuesta.headers['content-type']).toBe('image/webp');
  });

  it('no sirve fotos de producto de otra empresa aunque el archivo exista', async function () {
    await request(aplicacion).get(`/api/archivos/empresas/2/productos/5/${UUID}.webp`).expect(404);
  });

  it('cada subdominio sirve solo las fotos con el prefijo de su empresa', async function () {
    const deA = `/api/archivos/empresas/1/productos/5/${UUID}.webp`;
    const deB = `/api/archivos/empresas/2/productos/5/${UUID}.webp`;

    const enA = await request(aplicacion).get(deA).set('Host', 'a.prueba').expect(200);
    const enB = await request(aplicacion).get(deB).set('Host', 'b.prueba').expect(200);
    await request(aplicacion).get(deB).set('Host', 'a.prueba').expect(404);
    await request(aplicacion).get(deA).set('Host', 'b.prueba').expect(404);

    expect(Buffer.from(enA.body as Buffer).toString()).toBe(deA.slice('/api/archivos/'.length));
    expect(Buffer.from(enB.body as Buffer).toString()).toBe(deB.slice('/api/archivos/'.length));
  });

  it('un subdominio desconocido responde 404, exista o no el archivo', async function () {
    const existente = await request(aplicacion)
      .get(`/api/archivos/empresas/1/productos/5/${UUID}.webp`)
      .set('Host', 'desconocida.prueba')
      .expect(404);
    const inexistente = await request(aplicacion)
      .get(`/api/archivos/empresas/1/productos/5/${OTRO_UUID}.webp`)
      .set('Host', 'desconocida.prueba')
      .expect(404);

    expect(existente.body).toEqual(inexistente.body);
  });

  it('la empresa de la ruta no elige la empresa: encabezados y consulta no la cambian', async function () {
    await request(aplicacion)
      .get(`/api/archivos/empresas/2/productos/5/${UUID}.webp`)
      .query({ empresaId: 2 })
      .set('Host', 'a.prueba')
      .set('X-Forwarded-Host', 'b.prueba')
      .set('X-Empresa-Id', '2')
      .expect(404);
  });

  it('un error al resolver la empresa no se convierte en archivo servido ni en 404', async function () {
    await request(aplicacion)
      .get(`/api/archivos/empresas/1/productos/5/${UUID}.webp`)
      .set('Host', 'falla.prueba')
      .expect(500);
  });

  it('no consulta la empresa del host para rutas inválidas, antiguas o privadas', async function () {
    hostsConsultados.length = 0;

    await request(aplicacion).get('/api/archivos/empresas/1/productos/5/').set('Host', 'a.prueba');
    await request(aplicacion)
      .get(`/api/archivos/empresas/1/devoluciones/9/${UUID}.webp`)
      .set('Host', 'a.prueba');
    await request(aplicacion).get(`/api/archivos/productos/5/${UUID}.webp`).set('Host', 'a.prueba');
    await request(aplicacion)
      .get(firma.urlFirmada(`empresas/1/devoluciones/9/${UUID}.webp`))
      .set('Host', 'b.prueba');

    expect(hostsConsultados).toEqual([]);
  });

  it('no sirve fotos de devoluciones por la ruta pública', async function () {
    await request(aplicacion)
      .get(`/api/archivos/empresas/1/devoluciones/9/${UUID}.webp`)
      .expect(404);
  });

  it('sirve una foto privada con firma válida y caché privada', async function () {
    const url = firma.urlFirmada(`empresas/1/devoluciones/9/${UUID}.webp`);

    const respuesta = await request(aplicacion).get(url).expect(200);

    expect(respuesta.headers['cache-control']).toMatch(/^private, max-age=\d+$/);
    expect(Buffer.from(respuesta.body as Buffer).toString()).toBe(
      `empresas/1/devoluciones/9/${UUID}.webp`,
    );
  });

  it('rechaza con 403 una firma de otra empresa aplicada a la ruta de B', async function () {
    const { expira, firma: valor } = partesFirmadas(
      firma.urlFirmada(`empresas/1/devoluciones/9/${UUID}.webp`),
    );

    const respuesta = await request(aplicacion)
      .get(`/api/archivos/privados/empresas/2/devoluciones/9/${UUID}.webp`)
      .query({ expira, firma: valor })
      .expect(403);

    expect(respuesta.body).toEqual({
      statusCode: 403,
      message: MENSAJE_ENLACE_ARCHIVO_INVALIDO,
      error: 'Forbidden',
    });
  });

  it('rechaza con 403 la ruta privada sin firma', async function () {
    await request(aplicacion)
      .get(`/api/archivos/privados/empresas/1/devoluciones/9/${UUID}.webp`)
      .expect(403);
  });

  it('la ruta privada no sirve fotos de productos', async function () {
    await request(aplicacion)
      .get(firma.urlFirmada(`empresas/1/productos/5/${UUID}.webp`))
      .expect(404);
  });

  it('responde 404 si el archivo firmado no existe', async function () {
    await request(aplicacion)
      .get(firma.urlFirmada(`empresas/1/devoluciones/9/${OTRO_UUID}.webp`))
      .expect(404);
  });

  it('mantiene las rutas antiguas durante la transición, en cualquier host', async function () {
    for (const host of ['a.prueba', 'b.prueba', 'desconocida.prueba']) {
      await request(aplicacion)
        .get(`/api/archivos/productos/5/${UUID}.webp`)
        .set('Host', host)
        .expect(200)
        .expect('Cache-Control', 'public, max-age=31536000, immutable');
      await request(aplicacion)
        .get(`/api/archivos/devoluciones/9/${UUID}.webp`)
        .set('Host', host)
        .expect(200);
    }
  });

  it.each([
    `/api/archivos/empresas/1/productos/5/..%2F..%2F..%2F2%2Fproductos%2F5%2F${UUID}.webp`,
    `/api/archivos/empresas/1/productos/5/%2e%2e/%2e%2e/%2e%2e/%2e%2e/fuera-${UUID}.webp`,
    `/api/archivos/..%2Ffuera-${UUID}.webp`,
    `/api/archivos/privados/..%2Fempresas/1/devoluciones/9/${UUID}.webp`,
    `/api/archivos/empresas/1/productos/5/${UUID}.webp%00.png`,
    '/api/archivos/empresas/1/productos/5/',
    '/api/archivos/',
    '/api/archivos/pruebas/limites-e2e.webp',
  ])('responde 404 a la ruta inválida %s', async function (ruta) {
    await request(aplicacion).get(ruta).expect(404);
  });

  it('deja pasar los métodos distintos de GET y HEAD', async function () {
    await request(aplicacion).post(`/api/archivos/empresas/1/productos/5/${UUID}.webp`).expect(404);
    await request(aplicacion).head(`/api/archivos/empresas/1/productos/5/${UUID}.webp`).expect(200);
  });
});
