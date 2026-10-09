import 'dotenv/config';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from './../src/app.module';
import sharp from 'sharp';
import {
  ALMACENAMIENTO_ARCHIVOS,
  type AlmacenamientoArchivos,
} from './../src/comun/almacenamiento/almacenamiento-archivos';
import { configurarAplicacion } from './../src/comun/configurar-aplicacion';

const VARIABLES = {
  CONFIAR_PROXY: '1',
  LIMITE_PETICIONES_POR_MINUTO: '300',
  LIMITE_INTENTOS_POR_TELEFONO: '5',
  LIMITE_INTENTOS_POR_IP: '20',
};
const PATRON_429 = /^Demasiados intentos\. Intenta de nuevo en \d+ segundos?\.$/;

describe('Límites de intentos y encabezados de seguridad (e2e)', function () {
  let app: NestExpressApplication;
  let almacenamiento: AlmacenamientoArchivos;
  const CLAVE_FOTO = 'pruebas/limites-e2e.webp';
  const anteriores: Record<string, string | undefined> = {};

  function intentar(ip: string, telefono: string) {
    return request(app.getHttpServer())
      .post('/api/seguridad/iniciar-sesion')
      .set('X-Forwarded-For', ip)
      .send({ telefono, contrasena: 'contrasena-incorrecta' });
  }

  function mensaje(cuerpo: unknown) {
    return (cuerpo as { message: string }).message;
  }

  beforeAll(async function () {
    for (const [variable, valor] of Object.entries(VARIABLES)) {
      anteriores[variable] = process.env[variable];
      process.env[variable] = valor;
    }
    const moduloPrueba: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduloPrueba.createNestApplication<NestExpressApplication>();
    configurarAplicacion(app);
    await app.init();
    almacenamiento = app.get<AlmacenamientoArchivos>(ALMACENAMIENTO_ARCHIVOS);
  });

  afterAll(async function () {
    await almacenamiento.eliminar(CLAVE_FOTO);
    for (const [variable, valor] of Object.entries(anteriores)) {
      if (valor === undefined) {
        delete process.env[variable];
      } else {
        process.env[variable] = valor;
      }
    }
    await app.close();
  });

  describe('inicio de sesión', function () {
    it('5 intentos fallidos del mismo teléfono dan 401 y el sexto 429 con Retry-After', async function () {
      for (let intento = 0; intento < 5; intento += 1) {
        await intentar('203.0.113.1', '3000000001').expect(401);
      }

      const respuesta = await intentar('203.0.113.1', ' 300 000 0001 ').expect(429);

      expect(mensaje(respuesta.body)).toMatch(PATRON_429);
      const espera = Number(respuesta.headers['retry-after']);
      expect(espera).toBeGreaterThan(0);
      expect(espera).toBeLessThanOrEqual(60);
      expect(mensaje(respuesta.body)).toBe(
        `Demasiados intentos. Intenta de nuevo en ${espera} ${espera === 1 ? 'segundo' : 'segundos'}.`,
      );
    });

    it('otro teléfono desde la misma IP todavía puede intentar', async function () {
      await intentar('203.0.113.1', '3000000002').expect(401);
    });

    it('el mismo teléfono desde otra IP todavía puede intentar', async function () {
      await intentar('203.0.113.2', '3000000001').expect(401);
    });

    it('tras 20 intentos de una IP con teléfonos distintos, el siguiente responde 429', async function () {
      for (let intento = 0; intento < 20; intento += 1) {
        await intentar('203.0.113.3', `30100000${String(intento).padStart(2, '0')}`).expect(401);
      }

      const respuesta = await intentar('203.0.113.3', '3019999999').expect(429);

      expect(mensaje(respuesta.body)).toMatch(PATRON_429);
      expect(Number(respuesta.headers['retry-after'])).toBeGreaterThan(60);
      expect(Number(respuesta.headers['retry-after'])).toBeLessThanOrEqual(900);
    });

    it('los límites de intentos no se aplican a otras rutas', async function () {
      for (let intento = 0; intento < 8; intento += 1) {
        await request(app.getHttpServer())
          .get('/api/salud')
          .set('X-Forwarded-For', '203.0.113.4')
          .expect(200);
      }
    });
  });

  describe('encabezados de seguridad', function () {
    function verificarEncabezados(encabezados: Record<string, string>) {
      expect(encabezados['x-powered-by']).toBeUndefined();
      expect(encabezados['content-security-policy']).toBe(
        "default-src 'none';frame-ancestors 'none'",
      );
      expect(encabezados['x-content-type-options']).toBe('nosniff');
      expect(encabezados['strict-transport-security']).toBe('max-age=31536000; includeSubDomains');
      expect(encabezados['cross-origin-resource-policy']).toBe('same-origin');
      expect(encabezados['x-frame-options']).toBe('SAMEORIGIN');
      expect(encabezados['referrer-policy']).toBe('no-referrer');
    }

    it('GET /api/salud trae los encabezados de helmet y no X-Powered-By', async function () {
      const respuesta = await request(app.getHttpServer()).get('/api/salud').expect(200);

      verificarEncabezados(respuesta.headers);
    });

    it('GET /api/archivos/<foto> trae los encabezados de helmet y no X-Powered-By', async function () {
      const imagen = await sharp({
        create: { width: 4, height: 4, channels: 3, background: '#336699' },
      })
        .webp()
        .toBuffer();
      const url = await almacenamiento.guardar(CLAVE_FOTO, imagen, 'image/webp');

      const respuesta = await request(app.getHttpServer()).get(url).expect(200);

      expect(respuesta.headers['content-type']).toBe('image/webp');
      verificarEncabezados(respuesta.headers);
    });
  });
});
