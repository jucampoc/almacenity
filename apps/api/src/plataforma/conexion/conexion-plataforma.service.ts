import { Injectable, OnModuleDestroy, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaPg } from '@prisma/adapter-pg';
import pg, { type PoolConfig } from 'pg';
import { esperasDePlataforma } from '../../comun/configuracion/esperas-postgresql';
import { PrismaClient } from '../../generated/prisma/client';

export const VARIABLE_URL_PLATAFORMA = 'DATABASE_URL_PLATAFORMA';
export const MENSAJE_SIN_URL_PLATAFORMA =
  'La conexión de plataforma necesita DATABASE_URL_PLATAFORMA y no usa ninguna otra URL de base de datos.';
export const MENSAJE_URL_PLATAFORMA_INVALIDA =
  'DATABASE_URL_PLATAFORMA no es una URL de conexión válida.';
export const MENSAJE_CONEXION_PLATAFORMA_CERRADA = 'La conexión de plataforma ya se cerró.';

export type ClientePlataforma = PrismaClient;

interface Conexion {
  pool: pg.Pool;
  cliente: PrismaClient;
}

@Injectable()
export class ConexionPlataformaService implements OnModuleDestroy {
  private conexion: Conexion | null = null;
  private cerrada = false;

  constructor(
    private readonly configuracion: ConfigService,
    @Optional() private readonly esperas: PoolConfig = esperasDePlataforma(configuracion),
  ) {}

  async ejecutar<T>(operacion: (cliente: ClientePlataforma) => Promise<T>): Promise<T> {
    const { cliente } = this.abrir();
    return operacion(cliente);
  }

  async onModuleDestroy(): Promise<void> {
    this.cerrada = true;
    const conexion = this.conexion;
    this.conexion = null;
    if (!conexion) {
      return;
    }
    try {
      await conexion.cliente.$disconnect();
    } finally {
      await conexion.pool.end();
    }
  }

  private abrir(): Conexion {
    if (this.cerrada) {
      throw new Error(MENSAJE_CONEXION_PLATAFORMA_CERRADA);
    }
    if (this.conexion) {
      return this.conexion;
    }
    const url = this.configuracion.get<string>(VARIABLE_URL_PLATAFORMA);
    if (!url) {
      throw new Error(MENSAJE_SIN_URL_PLATAFORMA);
    }
    if (!URL.canParse(url)) {
      throw new Error(MENSAJE_URL_PLATAFORMA_INVALIDA);
    }
    const pool = new pg.Pool({ connectionString: url, ...this.esperas });
    this.conexion = { pool, cliente: new PrismaClient({ adapter: new PrismaPg(pool) }) };
    return this.conexion;
  }
}
