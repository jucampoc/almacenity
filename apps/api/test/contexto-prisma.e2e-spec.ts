import 'dotenv/config';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import {
  ejecutarConContexto,
  EMPRESA_INICIAL_ID,
  fijarSesionEnContexto,
} from './../src/comun/contexto/contexto-peticion';
import { Prisma } from './../src/generated/prisma/client';
import {
  MENSAJE_SIN_CONTEXTO,
  MENSAJE_TRANSACCION_ANIDADA,
  type MotivoSinEmpresa,
  PrismaService,
} from './../src/prisma/prisma.service';
import { clientePropietario } from './propietario';

const PREFIJO = 'Contexto prisma e2e';
const SET_CONFIG =
  /^SELECT set_config\(\$1, \$2, true\),\s+set_config\('statement_timeout', \$3, true\)$/;
const DE_CONTROL = /^(BEGIN|COMMIT|ROLLBACK|SET TRANSACTION ISOLATION LEVEL)/;

interface Sentencia {
  pid: number;
  sql: string;
}

describe('Contexto de empresa en Prisma con enEmpresa (e2e)', function () {
  let servicio: PrismaService;
  const sentencias: Sentencia[] = [];

  function conEmpresa<T>(empresaId: number, operacion: () => Promise<T>): Promise<T> {
    return ejecutarConContexto(function () {
      fijarSesionEnContexto(1, empresaId);
      return operacion();
    });
  }

  function registrar<T>(operacion: () => Promise<T>): Promise<{ resultado: T; log: Sentencia[] }> {
    sentencias.length = 0;
    return operacion().then(function (resultado) {
      return { resultado, log: [...sentencias] };
    });
  }

  function sinControl(log: Sentencia[]): string[] {
    return log
      .map(function (sentencia) {
        return sentencia.sql;
      })
      .filter(function (sql) {
        return !DE_CONTROL.test(sql);
      });
  }

  function verificarTransaccionConContexto(log: Sentencia[], cierre: 'COMMIT' | 'ROLLBACK') {
    expect(log[0].sql).toBe('BEGIN');
    const indice = log[1].sql.startsWith('SET TRANSACTION ISOLATION LEVEL') ? 2 : 1;
    expect(log[indice].sql).toMatch(SET_CONFIG);
    expect(log[log.length - 1].sql).toBe(cierre);
    expect(
      new Set(
        log.map(function (sentencia) {
          return sentencia.pid;
        }),
      ).size,
    ).toBe(1);
    expect(
      log.filter(function (sentencia) {
        return sentencia.sql === 'BEGIN';
      }),
    ).toHaveLength(1);
  }

  async function nombresGuardados(): Promise<string[]> {
    const filas = await clientePropietario().categoria.findMany({
      where: { nombre: { startsWith: PREFIJO } },
      orderBy: { nombre: 'asc' },
    });
    return filas.map(function (fila) {
      return fila.nombre;
    });
  }

  async function valorEnConexion(): Promise<{ valor: string; pid: number }> {
    const [fila] = await servicio.$queryRaw<{ valor: string; pid: number }[]>`
      SELECT coalesce(current_setting('app.empresa_id', true), '') AS valor, pg_backend_pid() AS pid`;
    return fila;
  }

  beforeAll(async function () {
    const modulo = await Test.createTestingModule({
      imports: [ConfigModule.forRoot({ isGlobal: true })],
    }).compile();
    const configuracion = modulo.get(ConfigService);
    expect(configuracion.get('CONTEXTO_EMPRESA_ESTRICTO')).toBe('true');
    servicio = new PrismaService(configuracion);
    servicio.pool.on('connect', function (cliente) {
      const pid = (cliente as unknown as { processID: number }).processID;
      const original = cliente.query.bind(cliente) as (...argumentos: unknown[]) => unknown;
      (cliente as unknown as { query: unknown }).query = function (...argumentos: unknown[]) {
        const primero = argumentos[0] as string | { text: string };
        sentencias.push({
          pid,
          sql: (typeof primero === 'string' ? primero : primero.text).trim(),
        });
        return original(...argumentos);
      };
    });
    await clientePropietario().categoria.deleteMany({ where: { nombre: { startsWith: PREFIJO } } });
  });

  afterAll(async function () {
    await clientePropietario().categoria.deleteMany({ where: { nombre: { startsWith: PREFIJO } } });
    await servicio.onModuleDestroy();
  });

  it('una lectura normal corre en una transacción cuya primera sentencia es set_config con la empresa del contexto', async function () {
    const { resultado, log } = await registrar(function () {
      return conEmpresa(EMPRESA_INICIAL_ID, function () {
        return servicio.enEmpresa(async function (tx) {
          const empresa = await tx.empresa.findUnique({ where: { id: EMPRESA_INICIAL_ID } });
          const [fila] = await tx.$queryRaw<{ valor: string }[]>`
            SELECT current_setting('app.empresa_id', true) AS valor`;
          return { empresa, valor: fila.valor };
        });
      });
    });

    expect(resultado.empresa).toMatchObject({ id: EMPRESA_INICIAL_ID });
    expect(resultado.valor).toBe(String(EMPRESA_INICIAL_ID));
    verificarTransaccionConContexto(log, 'COMMIT');
  });

  it('el valor de set_config es el de la empresa del contexto, no uno fijo', async function () {
    const { resultado } = await registrar(function () {
      return conEmpresa(42, function () {
        return servicio.enEmpresa(async function (tx) {
          const [fila] = await tx.$queryRaw<{ valor: string }[]>`
            SELECT current_setting('app.empresa_id', true) AS valor`;
          return fila.valor;
        });
      });
    });

    expect(resultado).toBe('42');
  });

  it('escrituras y consultas raw parametrizadas usan la misma transacción y conexión', async function () {
    const nombre = `${PREFIJO} escritura`;
    const { resultado, log } = await registrar(function () {
      return conEmpresa(EMPRESA_INICIAL_ID, function () {
        return servicio.enEmpresa(async function (tx) {
          const creada = await tx.categoria.create({
            data: { empresaId: EMPRESA_INICIAL_ID, nombre },
          });
          const cambiadas = await tx.$executeRaw`
            UPDATE "categorias" SET "nombre" = ${`${nombre} editada`} WHERE "id" = ${creada.id}`;
          const leidas = await tx.$queryRaw<{ nombre: string }[]>`
            SELECT "nombre" FROM "categorias" WHERE "id" = ${creada.id}`;
          return { cambiadas, leidas };
        });
      });
    });

    expect(resultado).toEqual({ cambiadas: 1, leidas: [{ nombre: `${nombre} editada` }] });
    verificarTransaccionConContexto(log, 'COMMIT');
    expect(sinControl(log)).toHaveLength(4);
    expect(await nombresGuardados()).toContain(`${nombre} editada`);
  });

  it('un error dentro de la transacción interactiva revierte todo y el valor no queda en la conexión', async function () {
    const nombre = `${PREFIJO} revertida`;
    const { log } = await registrar(function () {
      return conEmpresa(EMPRESA_INICIAL_ID, function () {
        return servicio
          .enEmpresa(async function (tx) {
            await tx.categoria.create({ data: { empresaId: EMPRESA_INICIAL_ID, nombre } });
            throw new Error('falla simulada');
          })
          .catch(function (error: Error) {
            return error.message;
          });
      });
    });
    const pidTransaccion = log[0].pid;

    verificarTransaccionConContexto(log, 'ROLLBACK');
    expect(await nombresGuardados()).not.toContain(nombre);
    expect(await valorEnConexion()).toEqual({ valor: '', pid: pidTransaccion });
  });

  it('conserva RepeatableRead y el timeout de la transacción interactiva', async function () {
    const { resultado, log } = await registrar(function () {
      return conEmpresa(EMPRESA_INICIAL_ID, function () {
        return servicio.enEmpresa(
          async function (tx) {
            const [fila] = await tx.$queryRaw<{ aislamiento: string }[]>`
              SELECT current_setting('transaction_isolation') AS aislamiento`;
            return fila.aislamiento;
          },
          {
            isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead,
            maxWait: 10000,
            timeout: 15000,
          },
        );
      });
    });

    expect(resultado).toBe('repeatable read');
    expect(log[1].sql).toBe('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ');
    verificarTransaccionConContexto(log, 'COMMIT');

    await expect(
      conEmpresa(EMPRESA_INICIAL_ID, function () {
        return servicio.enEmpresa(
          async function (tx) {
            await tx.$executeRaw`SELECT pg_sleep(0.6)`;
            await tx.empresa.count();
          },
          { timeout: 200 },
        );
      }),
    ).rejects.toThrow();
  });

  it('un lote es una sola transacción: set_config primero, misma conexión y resultados sin set_config', async function () {
    const nombre = `${PREFIJO} lote`;
    const { resultado, log } = await registrar(function () {
      return conEmpresa(EMPRESA_INICIAL_ID, function () {
        return servicio.enEmpresaPorLotes(function (cliente) {
          return [
            cliente.categoria.create({ data: { empresaId: EMPRESA_INICIAL_ID, nombre } }),
            cliente.$queryRaw<{ valor: string }[]>`
              SELECT current_setting('app.empresa_id', true) AS valor`,
            cliente.categoria.count({ where: { nombre } }),
          ];
        });
      });
    });

    expect(resultado).toHaveLength(3);
    expect(resultado[0]).toMatchObject({ nombre });
    expect(resultado[1]).toEqual([{ valor: String(EMPRESA_INICIAL_ID) }]);
    expect(resultado[2]).toBe(1);
    verificarTransaccionConContexto(log, 'COMMIT');
  });

  it('un lote conserva RepeatableRead', async function () {
    const { resultado, log } = await registrar(function () {
      return conEmpresa(EMPRESA_INICIAL_ID, function () {
        return servicio.enEmpresaPorLotes(
          function (cliente) {
            return [
              cliente.$queryRaw<{ aislamiento: string }[]>`
                SELECT current_setting('transaction_isolation') AS aislamiento`,
            ];
          },
          { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
        );
      });
    });

    expect(resultado[0]).toEqual([{ aislamiento: 'repeatable read' }]);
    verificarTransaccionConContexto(log, 'COMMIT');
  });

  it('un error en un lote revierte todas sus operaciones', async function () {
    const nombre = `${PREFIJO} lote revertido`;
    const { log } = await registrar(function () {
      return conEmpresa(EMPRESA_INICIAL_ID, function () {
        return servicio
          .enEmpresaPorLotes(function (cliente) {
            return [
              cliente.categoria.create({ data: { empresaId: EMPRESA_INICIAL_ID, nombre } }),
              cliente.categoria.create({
                data: { empresaId: EMPRESA_INICIAL_ID, nombre: nombre.toUpperCase() },
              }),
            ];
          })
          .catch(function (error: Error) {
            return error.message;
          });
      });
    });

    verificarTransaccionConContexto(log, 'ROLLBACK');
    expect(await nombresGuardados()).not.toContain(nombre);
  });

  it('conTransaccion reutiliza el tx recibido sin abrir otra transacción', async function () {
    const { resultado, log } = await registrar(function () {
      return conEmpresa(EMPRESA_INICIAL_ID, function () {
        return servicio.enEmpresa(function (tx) {
          return servicio.conTransaccion(tx, function (mismo) {
            return Promise.resolve(mismo === tx);
          });
        });
      });
    });

    expect(resultado).toBe(true);
    verificarTransaccionConContexto(log, 'COMMIT');
  });

  it('modo estricto: una operación de empresa sin contexto falla con un mensaje claro y sin tocar la base', async function () {
    const { log } = await registrar(async function () {
      await expect(
        servicio.enEmpresa(function (tx) {
          return tx.categoria.count();
        }),
      ).rejects.toThrow(MENSAJE_SIN_CONTEXTO);
      await expect(
        ejecutarConContexto(function () {
          return servicio.enEmpresaPorLotes(function (cliente) {
            return [cliente.categoria.count()];
          });
        }),
      ).rejects.toThrow(MENSAJE_SIN_CONTEXTO);
    });

    expect(log).toEqual([]);
  });

  it('modo estricto: abrir otra transacción dentro de una en curso falla en vez de usar otra conexión', async function () {
    await expect(
      conEmpresa(EMPRESA_INICIAL_ID, function () {
        return servicio.enEmpresa(function () {
          return servicio.enEmpresa(function (otro) {
            return otro.categoria.count();
          });
        });
      }),
    ).rejects.toThrow(MENSAJE_TRANSACCION_ANIDADA);
    await expect(
      conEmpresa(EMPRESA_INICIAL_ID, function () {
        return servicio.enEmpresa(function () {
          return servicio.conTransaccion(undefined, function (otro) {
            return otro.categoria.count();
          });
        });
      }),
    ).rejects.toThrow(MENSAJE_TRANSACCION_ANIDADA);
    await expect(
      conEmpresa(EMPRESA_INICIAL_ID, function () {
        return servicio.enEmpresa(function () {
          return servicio.fueraDeEmpresa('salud', function (cliente) {
            return cliente.$queryRaw`SELECT 1`;
          });
        });
      }),
    ).rejects.toThrow(MENSAJE_TRANSACCION_ANIDADA);
  });

  it('fueraDeEmpresa solo admite motivos de la lista y no fija empresa', async function () {
    await expect(
      servicio.fueraDeEmpresa('otro' as MotivoSinEmpresa, function (cliente) {
        return cliente.$queryRaw`SELECT 1`;
      }),
    ).rejects.toThrow('Motivo sin empresa no permitido: otro');

    const { resultado, log } = await registrar(function () {
      return servicio.fueraDeEmpresa('salud', async function (cliente) {
        const [fila] = await cliente.$queryRaw<{ valor: string }[]>`
          SELECT coalesce(current_setting('app.empresa_id', true), '') AS valor`;
        return fila.valor;
      });
    });

    expect(resultado).toBe('');
    expect(
      log.some(function (sentencia) {
        return SET_CONFIG.test(sentencia.sql);
      }),
    ).toBe(false);
  });
});
