import { ConfigService } from '@nestjs/config';
import pg from 'pg';
import {
  ConexionPlataformaService,
  MENSAJE_CONEXION_PLATAFORMA_CERRADA,
  MENSAJE_SIN_URL_PLATAFORMA,
  MENSAJE_URL_PLATAFORMA_INVALIDA,
  VARIABLE_URL_PLATAFORMA,
} from './conexion-plataforma.service';

const URL_APP = 'postgresql://rol_app:clave-app@localhost:5432/base_app';
const URL_MIGRACIONES = 'postgresql://rol_migraciones:clave-migraciones@localhost:5432/base_app';

describe('ConexionPlataformaService', function () {
  const original = process.env[VARIABLE_URL_PLATAFORMA];
  let crearPool: jest.SpyInstance;

  beforeEach(function () {
    delete process.env[VARIABLE_URL_PLATAFORMA];
    const PoolReal = pg.Pool;
    crearPool = jest.spyOn(pg, 'Pool').mockImplementation(function (opciones?: pg.PoolConfig) {
      return new PoolReal(opciones);
    });
  });

  afterEach(function () {
    crearPool.mockRestore();
    if (original === undefined) {
      delete process.env[VARIABLE_URL_PLATAFORMA];
    } else {
      process.env[VARIABLE_URL_PLATAFORMA] = original;
    }
  });

  function servicio(configuracion: Record<string, string>) {
    return new ConexionPlataformaService(new ConfigService(configuracion));
  }

  it('no abre ninguna conexión al construirse', function () {
    servicio({ DATABASE_URL: URL_APP });

    expect(crearPool).not.toHaveBeenCalled();
  });

  it('sin DATABASE_URL_PLATAFORMA falla al usarse y no recurre a DATABASE_URL ni a DATABASE_URL_MIGRACIONES', async function () {
    const operacion = jest.fn();
    const conexion = servicio({
      DATABASE_URL: URL_APP,
      DATABASE_URL_MIGRACIONES: URL_MIGRACIONES,
    });

    await expect(conexion.ejecutar(operacion)).rejects.toThrow(MENSAJE_SIN_URL_PLATAFORMA);
    expect(crearPool).not.toHaveBeenCalled();
    expect(operacion).not.toHaveBeenCalled();
  });

  it('con una URL inválida falla sin incluir la URL en el error', async function () {
    const invalida = 'no-es-una-url clave-secreta';
    const conexion = servicio({ [VARIABLE_URL_PLATAFORMA]: invalida, DATABASE_URL: URL_APP });

    const error: Error = await conexion
      .ejecutar(jest.fn<Promise<unknown>, [unknown]>())
      .then(function () {
        throw new Error('Debía fallar');
      })
      .catch(function (causa: Error) {
        return causa;
      });

    expect(error).toBeInstanceOf(Error);
    expect(error.message).toBe(MENSAJE_URL_PLATAFORMA_INVALIDA);
    expect(JSON.stringify(error)).not.toContain('clave-secreta');
    expect(error.cause).toBeUndefined();
    expect(crearPool).not.toHaveBeenCalled();
  });

  it('crea un solo pool con DATABASE_URL_PLATAFORMA y lo reutiliza', async function () {
    const urlPlataforma = 'postgresql://rol_plataforma:clave-plataforma@localhost:5432/base_app';
    const conexion = servicio({ [VARIABLE_URL_PLATAFORMA]: urlPlataforma, DATABASE_URL: URL_APP });

    const primero = await conexion.ejecutar(function (cliente) {
      return Promise.resolve(cliente);
    });
    const segundo = await conexion.ejecutar(function (cliente) {
      return Promise.resolve(cliente);
    });
    await conexion.onModuleDestroy();

    expect(crearPool).toHaveBeenCalledTimes(1);
    expect(crearPool).toHaveBeenCalledWith({
      connectionString: urlPlataforma,
      Client: expect.any(Function) as typeof pg.Client,
      connectionTimeoutMillis: 5000,
      statement_timeout: 15_000,
      keepAlive: true,
      keepAliveInitialDelayMillis: 10_000,
    });
    expect(segundo).toBe(primero);
  });

  it('al destruirse cierra el cliente y el pool, y después rechaza nuevos usos', async function () {
    const urlPlataforma = 'postgresql://rol_plataforma:clave-plataforma@localhost:5432/base_app';
    const conexion = servicio({ [VARIABLE_URL_PLATAFORMA]: urlPlataforma });
    const cliente = await conexion.ejecutar(function (actual) {
      return Promise.resolve(actual);
    });
    const pool = crearPool.mock.results[0].value as pg.Pool;
    const desconectar = jest.spyOn(cliente, '$disconnect');
    const terminar = jest.spyOn(pool, 'end');

    await conexion.onModuleDestroy();

    expect(desconectar).toHaveBeenCalledTimes(1);
    expect(terminar).toHaveBeenCalledTimes(1);
    expect(pool.ended).toBe(true);
    await expect(conexion.ejecutar(jest.fn())).rejects.toThrow(MENSAJE_CONEXION_PLATAFORMA_CERRADA);
  });

  it('cierra el pool aunque falle la desconexión del cliente', async function () {
    const urlPlataforma = 'postgresql://rol_plataforma:clave-plataforma@localhost:5432/base_app';
    const conexion = servicio({ [VARIABLE_URL_PLATAFORMA]: urlPlataforma });
    const cliente = await conexion.ejecutar(function (actual) {
      return Promise.resolve(actual);
    });
    const pool = crearPool.mock.results[0].value as pg.Pool;
    jest.spyOn(cliente, '$disconnect').mockRejectedValue(new Error('fallo al desconectar'));

    await expect(conexion.onModuleDestroy()).rejects.toThrow('fallo al desconectar');
    expect(pool.ended).toBe(true);
  });

  it('destruirse sin haberse usado no abre ninguna conexión', async function () {
    const conexion = servicio({ [VARIABLE_URL_PLATAFORMA]: 'postgresql://x:y@localhost/z' });

    await conexion.onModuleDestroy();

    expect(crearPool).not.toHaveBeenCalled();
  });
});
