import { ConfigService } from '@nestjs/config';
import { esperasDeLimites, esperasDePool } from './esperas-postgresql';

describe('esperas de PostgreSQL (D218)', function () {
  it('en desarrollo son finitas sin configurar nada, y solo los límites cortan consultas', function () {
    const configuracion = new ConfigService({ NODE_ENV: 'development' });
    expect(esperasDePool(configuracion)).toEqual({
      connectionTimeoutMillis: 5000,
      keepAlive: true,
      keepAliveInitialDelayMillis: 10_000,
    });
    expect(esperasDeLimites(configuracion)).toMatchObject({
      connectionTimeoutMillis: 2000,
      statement_timeout: 2000,
      query_timeout: 2000,
    });
  });

  it.each(['POSTGRES_ESPERA_CONEXION_MS', 'LIMITES_ESPERA_OPERACION_MS'])(
    'en producción %s es obligatoria, y ningún valor es infinito',
    function (variable) {
      const valores: Record<string, string> = {
        NODE_ENV: 'production',
        POSTGRES_ESPERA_CONEXION_MS: '3000',
        LIMITES_ESPERA_OPERACION_MS: '1000',
      };
      expect(esperasDeLimites(new ConfigService(valores)).query_timeout).toBe(1000);
      for (const valor of ['', '0', '-1', '99', '60001', 'infinito']) {
        expect(function () {
          esperasDeLimites(new ConfigService({ ...valores, [variable]: valor }));
        }).toThrow(variable);
      }
    },
  );
});
