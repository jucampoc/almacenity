import 'dotenv/config';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test, TestingModule } from '@nestjs/testing';
import type { Response } from 'supertest';
import { AppModule } from './../src/app.module';
import { configurarAplicacion } from './../src/comun/configurar-aplicacion';
import { BuzonLocalCorreo } from './../src/comun/correo/buzon-local-correo';
import { ambitoDePlazo, CORREO_TRANSACCIONAL } from './../src/comun/correo/correo-transaccional';
import { PlazosCorreoRepository } from './../src/comun/correo/plazos-correo.repository';
import { peticionCentral } from './cuentas-e2e';
import { clientePropietario, poolPropietario } from './propietario';

const VARIABLES = {
  CONFIAR_PROXY: '1',
  LIMITE_PETICIONES_POR_MINUTO: '10',
  ENLACES_EMISIONES_POR_EMPRESA: '1',
};
const PAUSA_S = 900;

describe('Respuesta pública durante la pausa del correo (D207, e2e)', function () {
  const anteriores: Record<string, string | undefined> = {};
  const buzon = new BuzonLocalCorreo('test');
  let app: NestExpressApplication;
  let codigoEmpresa: string;
  let correo: string;

  function pedir(ip: string, cuerpo: object): Promise<Response> {
    return Promise.resolve(
      peticionCentral(app, 'post', '/api/seguridad/restablecimiento')
        .set('X-Forwarded-For', ip)
        .send(cuerpo),
    );
  }

  async function terminarPausa(): Promise<void> {
    await poolPropietario().query(`
      DO $$ BEGIN
        ALTER TABLE plazos_proveedor_correo DISABLE TRIGGER USER;
        UPDATE plazos_proveedor_correo SET no_enviar_antes_de = now() - interval '1 second'
        WHERE no_enviar_antes_de > now();
        ALTER TABLE plazos_proveedor_correo ENABLE TRIGGER USER;
      END $$`);
  }

  beforeAll(async function () {
    for (const [variable, valor] of Object.entries(VARIABLES)) {
      anteriores[variable] = process.env[variable];
      process.env[variable] = valor;
    }
    const modulo: TestingModule = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(CORREO_TRANSACCIONAL)
      .useValue(buzon)
      .compile();
    app = modulo.createNestApplication<NestExpressApplication>();
    configurarAplicacion(app);
    await app.init();
    const prisma = clientePropietario();
    codigoEmpresa = (await prisma.empresa.findUniqueOrThrow({ where: { id: 1 } }))
      .codigoEmpresa as string;
    const rolId = (
      await prisma.rolEmpresa.findFirstOrThrow({
        where: { empresaId: 1, rolOrigen: 'encargada' },
      })
    ).id;
    correo = 'pausa.existente@ejemplo.test';
    const { id } = await prisma.usuario.create({
      data: {
        empresaId: 1,
        nombre: 'Cuenta ficticia en pausa',
        correo,
        contrasenaHash: 'sin-uso',
        clase: 'empleado',
        rolId,
      },
    });
    await prisma.usuario.update({
      where: { id },
      data: { correoVerificadoEn: new Date() },
    });
  });

  afterAll(async function () {
    await terminarPausa();
    await poolPropietario().query(`
      DO $$ BEGIN
        ALTER TABLE enlaces_cuenta DISABLE TRIGGER USER;
        DELETE FROM enlaces_cuenta WHERE usuario_id IN
          (SELECT id FROM usuarios WHERE correo = 'pausa.existente@ejemplo.test');
        ALTER TABLE enlaces_cuenta ENABLE TRIGGER USER;
        DELETE FROM usuarios WHERE correo = 'pausa.existente@ejemplo.test';
      END $$`);
    for (const [variable, valor] of Object.entries(anteriores)) {
      if (valor === undefined) {
        delete process.env[variable];
      } else {
        process.env[variable] = valor;
      }
    }
    await app.close();
  });

  it('responde lo mismo para una cuenta que existe y para otra que no, no gasta el límite propio y conserva el general', async function () {
    await app.get(PlazosCorreoRepository).registrar(ambitoDePlazo(buzon.ambito), PAUSA_S * 1000);
    const respuestas: Response[] = [];
    for (const cuerpo of [
      { codigoEmpresa, correo },
      { codigoEmpresa, correo: 'pausa.inexistente@ejemplo.test' },
      { codigoEmpresa: 'empresa-inexistente', correo },
    ]) {
      respuestas.push(await pedir('203.0.113.10', cuerpo));
    }
    const { rows } = await poolPropietario().query<{ restante: number }>(
      `SELECT extract(epoch FROM no_enviar_antes_de - now())::float8 AS restante
       FROM plazos_proveedor_correo WHERE ambito_hash = $1`,
      [ambitoDePlazo(buzon.ambito).huella],
    );
    for (const respuesta of respuestas) {
      expect(respuesta.status).toBe(503);
      expect(respuesta.body).toEqual(respuestas[0].body);
      const espera = Number(respuesta.headers['retry-after']);
      expect(espera).toBeGreaterThanOrEqual(Math.ceil(rows[0].restante));
      expect(espera).toBeLessThan(rows[0].restante + 5);
      expect(Object.keys(respuesta.headers).sort()).toEqual(
        Object.keys(respuestas[0].headers).sort(),
      );
    }

    const exceso: number[] = [];
    let ultima = respuestas[0];
    for (let intento = 0; intento < 8; intento += 1) {
      ultima = await pedir('203.0.113.10', { codigoEmpresa, correo });
      exceso.push(ultima.status);
    }
    expect(exceso).toEqual([503, 503, 503, 503, 503, 503, 503, 429]);
    expect(Number(ultima.headers['retry-after'])).toBeLessThanOrEqual(60);

    await terminarPausa();
    expect((await pedir('203.0.113.11', { codigoEmpresa, correo })).status).toBe(202);
    expect((await pedir('203.0.113.11', { codigoEmpresa, correo })).status).toBe(429);
  });
});
