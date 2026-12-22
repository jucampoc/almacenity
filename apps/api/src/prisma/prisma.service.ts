import { AsyncLocalStorage } from 'node:async_hooks';
import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaPg } from '@prisma/adapter-pg';
import pg from 'pg';
import {
  ESPERA_TRANSACCION_MS,
  esperasDePool,
  leerEsperaConsulta,
} from '../comun/configuracion/esperas-postgresql';
import { empresaDelContexto } from '../comun/contexto/contexto-peticion';
import { Prisma, PrismaClient } from '../generated/prisma/client';

export type Transaccion = Prisma.TransactionClient;

export interface OpcionesTransaccion {
  maxWait?: number;
  timeout?: number;
  isolationLevel?: Prisma.TransactionIsolationLevel;
}

export type OpcionesLote = Pick<OpcionesTransaccion, 'isolationLevel'>;

export const MOTIVOS_SIN_EMPRESA = [
  'validacion-de-sesion',
  'salud',
  'ruta-publica-hasta-fase-13',
  'resolucion-de-empresa',
  'empresas-con-avisos-pendientes',
  'plazo-del-correo',
  'avisos-de-suscripcion',
  'archivos-por-eliminar',
] as const;

export type MotivoSinEmpresa = (typeof MOTIVOS_SIN_EMPRESA)[number];

export const MOTIVO_RUTA_PUBLICA = 'ruta-publica-hasta-fase-13';

export type MotivoRutaPublica = typeof MOTIVO_RUTA_PUBLICA;

export const PARAMETRO_EMPRESA = 'app.empresa_id';
export const MENSAJE_SIN_CONTEXTO =
  'Consulta de empresa sin contexto: usa enEmpresa dentro de una petición autenticada o fueraDeEmpresa con un motivo permitido.';
export const MENSAJE_TRANSACCION_ANIDADA =
  'Consulta fuera de la transacción en curso: pasa el tx recibido en vez de abrir otra transacción o usar el cliente global.';

type Resultados<P extends readonly unknown[]> = {
  [K in keyof P]: P[K] extends Prisma.PrismaPromise<infer R> ? R : never;
};

const transaccionActiva = new AsyncLocalStorage<true>();

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  readonly pool: pg.Pool;
  private readonly estricto: boolean;
  private readonly esperaConsultaMs: number;
  private readonly esperaConexionMs: number;
  private readonly registro = new Logger(PrismaService.name);

  constructor(configuracion: ConfigService) {
    const pool = new pg.Pool({
      connectionString: configuracion.getOrThrow<string>('DATABASE_URL'),
      ...esperasDePool(configuracion),
    });
    super({ adapter: new PrismaPg(pool) });
    this.pool = pool;
    this.esperaConsultaMs = leerEsperaConsulta(configuracion);
    this.esperaConexionMs = pool.options.connectionTimeoutMillis as number;
    this.estricto = configuracion.get<string>('CONTEXTO_EMPRESA_ESTRICTO') === 'true';
  }

  async onModuleInit(): Promise<void> {
    await this.$connect();
  }

  async onModuleDestroy(): Promise<void> {
    await this.$disconnect();
    await this.pool.end();
  }

  async enEmpresa<T>(
    operacion: (tx: Transaccion) => Promise<T>,
    opciones?: OpcionesTransaccion,
  ): Promise<T> {
    this.exigirFueraDeTransaccion();
    const empresaId = this.empresaExigida();
    return this.$transaction(async function (tx) {
      await prepararTransaccion(tx, opciones?.timeout ?? ESPERA_TRANSACCION_MS, empresaId);
      return transaccionActiva.run(true, function () {
        return operacion(tx);
      });
    }, opciones);
  }

  async enEmpresaPorLotes<P extends Prisma.PrismaPromise<unknown>[]>(
    construir: (cliente: Transaccion) => [...P],
    opciones?: OpcionesLote,
  ): Promise<Resultados<P>> {
    this.exigirFueraDeTransaccion();
    const empresaId = this.empresaExigida();
    const consultas = construir(this);
    const resultados = await this.$transaction(
      [prepararTransaccion(this, this.esperaConsultaMs, empresaId), ...consultas],
      opciones,
    );
    return resultados.slice(1) as Resultados<P>;
  }

  conTransaccion<T>(
    tx: Transaccion | undefined,
    operacion: (tx: Transaccion) => Promise<T>,
  ): Promise<T> {
    return tx ? operacion(tx) : this.enEmpresa(operacion);
  }

  async fueraDeEmpresa<T>(
    motivo: MotivoSinEmpresa,
    operacion: (cliente: Transaccion) => Promise<T>,
    esperaMs = this.esperaConsultaMs,
  ): Promise<T> {
    exigirMotivo(motivo);
    this.exigirFueraDeTransaccion();
    return this.$transaction(
      async function (tx) {
        await prepararTransaccion(tx, esperaMs, null);
        return operacion(tx);
      },
      { maxWait: this.esperaConexionMs, timeout: esperaMs },
    );
  }

  async enEmpresaPublica<T>(
    motivo: MotivoRutaPublica,
    empresaId: number,
    operacion: (tx: Transaccion) => Promise<T>,
  ): Promise<T> {
    if (motivo !== MOTIVO_RUTA_PUBLICA) {
      throw new Error(`Motivo de ruta pública no permitido: ${String(motivo)}`);
    }
    this.exigirFueraDeTransaccion();
    return this.$transaction(async function (tx) {
      await prepararTransaccion(tx, ESPERA_TRANSACCION_MS, empresaId);
      return transaccionActiva.run(true, function () {
        return operacion(tx);
      });
    });
  }

  async enEmpresaDeSesion<T>(
    empresaId: number,
    operacion: (tx: Transaccion) => Promise<T>,
  ): Promise<T> {
    this.exigirFueraDeTransaccion();
    return this.$transaction(async function (tx) {
      await prepararTransaccion(tx, ESPERA_TRANSACCION_MS, empresaId);
      return transaccionActiva.run(true, function () {
        return operacion(tx);
      });
    });
  }

  async enTransaccionFueraDeEmpresa<T>(
    motivo: MotivoSinEmpresa,
    operacion: (tx: Transaccion) => Promise<T>,
    opciones?: OpcionesTransaccion,
  ): Promise<T> {
    exigirMotivo(motivo);
    this.exigirFueraDeTransaccion();
    return this.$transaction(async function (tx) {
      await prepararTransaccion(tx, opciones?.timeout ?? ESPERA_TRANSACCION_MS, null);
      return transaccionActiva.run(true, function () {
        return operacion(tx);
      });
    }, opciones);
  }

  private exigirFueraDeTransaccion(): void {
    if (transaccionActiva.getStore() === undefined) {
      return;
    }
    if (this.estricto) {
      throw new Error(MENSAJE_TRANSACCION_ANIDADA);
    }
    this.registro.warn(MENSAJE_TRANSACCION_ANIDADA);
  }

  private empresaExigida(): number | null {
    const empresaId = empresaDelContexto();
    if (empresaId !== undefined) {
      return empresaId;
    }
    if (this.estricto) {
      throw new Error(MENSAJE_SIN_CONTEXTO);
    }
    this.registro.warn(MENSAJE_SIN_CONTEXTO);
    return null;
  }
}

function prepararTransaccion(
  tx: Transaccion,
  esperaMs: number,
  empresaId: number | null,
): Prisma.PrismaPromise<number> {
  return empresaId === null
    ? tx.$executeRaw`SELECT set_config('statement_timeout', ${String(esperaMs)}, true)`
    : tx.$executeRaw`SELECT set_config(${PARAMETRO_EMPRESA}, ${String(empresaId)}, true),
        set_config('statement_timeout', ${String(esperaMs)}, true)`;
}

function exigirMotivo(motivo: MotivoSinEmpresa): void {
  if (!MOTIVOS_SIN_EMPRESA.includes(motivo)) {
    throw new Error(`Motivo sin empresa no permitido: ${String(motivo)}`);
  }
}
