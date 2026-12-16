import { randomBytes } from 'node:crypto';
import type { ConfigService } from '@nestjs/config';
import type { ConexionPlataformaService } from '../conexion/conexion-plataforma.service';
import { AlmacenLimitesMemoria } from './almacen-limites-memoria';
import { AlmacenLimitesPostgresql } from './almacen-limites-postgresql';
import {
  crearAlmacenLimites,
  MENSAJE_ALMACEN_INVALIDO,
  MENSAJE_MEMORIA_EN_PRODUCCION,
} from './almacen-limites.provider';
import { MENSAJE_CLAVE_LIMITES_INVALIDA, MENSAJE_CLAVE_LIMITES_OBLIGATORIA } from './huella-claves';

const CONEXION = {} as ConexionPlataformaService;

function configuracion(valores: Record<string, string | undefined>): ConfigService {
  return {
    get: function (variable: string) {
      return valores[variable];
    },
  } as unknown as ConfigService;
}

describe('crearAlmacenLimites', function () {
  it('usa PostgreSQL por omisión, también en producción', function () {
    expect(crearAlmacenLimites(configuracion({}), CONEXION)).toBeInstanceOf(
      AlmacenLimitesPostgresql,
    );
    expect(
      crearAlmacenLimites(
        configuracion({
          NODE_ENV: 'production',
          LIMITES_PLATAFORMA_ALMACEN: 'postgresql',
          LIMITES_CLAVE: randomBytes(32).toString('base64'),
        }),
        CONEXION,
      ),
    ).toBeInstanceOf(AlmacenLimitesPostgresql);
  });

  it('en producción exige la clave que protege las direcciones e identificadores (D215)', function () {
    expect(function () {
      crearAlmacenLimites(configuracion({ NODE_ENV: 'production' }), CONEXION);
    }).toThrow(MENSAJE_CLAVE_LIMITES_OBLIGATORIA);
    expect(function () {
      crearAlmacenLimites(configuracion({ LIMITES_CLAVE: 'corta' }), CONEXION);
    }).toThrow(MENSAJE_CLAVE_LIMITES_INVALIDA);
  });

  it('acepta el almacén en memoria fuera de producción', function () {
    expect(
      crearAlmacenLimites(
        configuracion({ NODE_ENV: 'test', LIMITES_PLATAFORMA_ALMACEN: 'memoria' }),
        CONEXION,
      ),
    ).toBeInstanceOf(AlmacenLimitesMemoria);
  });

  it('rechaza el almacén en memoria en producción', function () {
    expect(function () {
      crearAlmacenLimites(
        configuracion({ NODE_ENV: 'production', LIMITES_PLATAFORMA_ALMACEN: 'memoria' }),
        CONEXION,
      );
    }).toThrow(MENSAJE_MEMORIA_EN_PRODUCCION);
  });

  it('rechaza un valor desconocido', function () {
    expect(function () {
      crearAlmacenLimites(configuracion({ LIMITES_PLATAFORMA_ALMACEN: 'redis' }), CONEXION);
    }).toThrow(MENSAJE_ALMACEN_INVALIDO);
  });
});
