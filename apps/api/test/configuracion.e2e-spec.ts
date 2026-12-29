import 'dotenv/config';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import type { ConfiguracionPublica } from '@almacenity/tipos';
import { AppModule } from './../src/app.module';
import { configurarAplicacion } from './../src/comun/configurar-aplicacion';
import { ORIGEN_CENTRAL_E2E } from './dominio-e2e';

describe('Configuración pública (e2e)', function () {
  let app: NestExpressApplication;
  const anterior = process.env.WHATSAPP_BODEGA;

  async function consultar() {
    const respuesta = await request(app.getHttpServer())
      .get('/api/configuracion/publica')
      .expect(200);
    return respuesta.body as ConfiguracionPublica;
  }

  beforeAll(async function () {
    const moduloPrueba: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduloPrueba.createNestApplication<NestExpressApplication>();
    configurarAplicacion(app);
    await app.init();
  });

  afterAll(async function () {
    if (anterior === undefined) {
      delete process.env.WHATSAPP_BODEGA;
    } else {
      process.env.WHATSAPP_BODEGA = anterior;
    }
    await app.close();
  });

  it('sin token devuelve el número de la bodega normalizado a dígitos', async function () {
    process.env.WHATSAPP_BODEGA = '+57 313 278 8496';

    expect(await consultar()).toEqual({
      whatsappBodega: '573132788496',
      comprasDisponibles: true,
      compraCentral: 'disponible',
      entradaCentral: `${ORIGEN_CENTRAL_E2E}/iniciar-sesion?empresa=principal`,
    });
  });

  it.each(['', '12345'])('con la variable "%s" devuelve null', async function (valor: string) {
    process.env.WHATSAPP_BODEGA = valor;

    expect(await consultar()).toEqual({
      whatsappBodega: null,
      comprasDisponibles: true,
      compraCentral: 'disponible',
      entradaCentral: `${ORIGEN_CENTRAL_E2E}/iniciar-sesion?empresa=principal`,
    });
  });
});
