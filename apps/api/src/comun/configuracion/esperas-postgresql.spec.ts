import { ConfigService } from '@nestjs/config';
import {
  esperasDeLimites,
  esperasDePlataforma,
  esperasDePool,
  leerEsperaRed,
} from './esperas-postgresql';

describe('esperas de PostgreSQL (D218, D222)', function () {
  it('el corte por red muerta debe ser mayor que la consulta y la transacción más largas', function () {
    for (const [consulta, red] of [
      ['10000', '15000'],
      ['20000', '20000'],
    ]) {
      expect(function () {
        leerEsperaRed(
          new ConfigService({ POSTGRES_ESPERA_CONSULTA_MS: consulta, POSTGRES_ESPERA_RED_MS: red }),
        );
      }).toThrow('POSTGRES_ESPERA_RED_MS debe ser mayor');
    }
  });

  it('en desarrollo son finitas sin configurar nada, y solo los límites cortan consultas', function () {
    const configuracion = new ConfigService({ NODE_ENV: 'development' });
    expect(esperasDePool(configuracion)).toEqual({
      Client: expect.any(Function) as unknown,
      connectionTimeoutMillis: 5000,
      keepAlive: true,
      keepAliveInitialDelayMillis: 10_000,
    });
    expect(esperasDePlataforma(configuracion).statement_timeout).toBe(15_000);
    expect(esperasDeLimites(configuracion)).toMatchObject({
      connectionTimeoutMillis: 2000,
      statement_timeout: 2000,
      query_timeout: 2000,
    });
  });

  it.each([
    'POSTGRES_ESPERA_CONEXION_MS',
    'POSTGRES_ESPERA_CONSULTA_MS',
    'POSTGRES_ESPERA_RED_MS',
    'LIMITES_ESPERA_OPERACION_MS',
  ])('en producción %s es obligatoria, y ningún valor es infinito', function (variable) {
    const valores: Record<string, string> = {
      NODE_ENV: 'production',
      POSTGRES_ESPERA_CONEXION_MS: '3000',
      POSTGRES_ESPERA_CONSULTA_MS: '10000',
      POSTGRES_ESPERA_RED_MS: '20000',
      LIMITES_ESPERA_OPERACION_MS: '1000',
    };
    expect(esperasDeLimites(new ConfigService(valores)).query_timeout).toBe(1000);
    for (const valor of ['', '0', '-1', '99', '60001', 'infinito']) {
      expect(function () {
        esperasDeLimites(new ConfigService({ ...valores, [variable]: valor }));
        esperasDePlataforma(new ConfigService({ ...valores, [variable]: valor }));
      }).toThrow(variable);
    }
  });
});
