import { Injectable, Logger, OnApplicationBootstrap, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  ConexionPlataformaService,
  VARIABLE_URL_PLATAFORMA,
} from '../conexion/conexion-plataforma.service';
import { ALMACEN_MEMORIA, VARIABLE_ALMACEN_LIMITES } from './almacen-limites.provider';

export const LOTE_PURGA_LIMITES = 1000;
export const MAXIMO_LOTES_PURGA_LIMITES = 100;
export const ESPERA_PRIMERA_PURGA_LIMITES_MS = 60 * 1000;
export const INTERVALO_PURGA_LIMITES_MS = 60 * 60 * 1000;
export const VARIABLE_PURGA_LIMITES = 'PURGA_LIMITES_PLATAFORMA';
export const PURGA_LIMITES_DESACTIVADA = 'desactivada';
export const MENSAJE_PURGA_LIMITES_FALLIDA =
  'No se pudo purgar los contadores vencidos de los límites de plataforma.';

@Injectable()
export class PurgaLimitesPlataformaService implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly registro = new Logger('PurgaLimitesPlataforma');
  private primera: NodeJS.Timeout | null = null;
  private periodica: NodeJS.Timeout | null = null;
  private enCurso: Promise<number> | null = null;

  constructor(
    private readonly conexion: ConexionPlataformaService,
    private readonly configuracion: ConfigService,
  ) {}

  onApplicationBootstrap(): void {
    if (
      !this.configuracion.get<string>(VARIABLE_URL_PLATAFORMA) ||
      this.configuracion.get<string>(VARIABLE_ALMACEN_LIMITES)?.trim() === ALMACEN_MEMORIA ||
      this.configuracion.get<string>(VARIABLE_PURGA_LIMITES) === PURGA_LIMITES_DESACTIVADA
    ) {
      return;
    }
    const purgar = this.purgarSinFallar.bind(this);
    function ejecutar() {
      void purgar();
    }
    this.primera = setTimeout(ejecutar, ESPERA_PRIMERA_PURGA_LIMITES_MS);
    this.primera.unref();
    this.periodica = setInterval(ejecutar, INTERVALO_PURGA_LIMITES_MS);
    this.periodica.unref();
  }

  async onModuleDestroy(): Promise<void> {
    if (this.primera) {
      clearTimeout(this.primera);
      this.primera = null;
    }
    if (this.periodica) {
      clearInterval(this.periodica);
      this.periodica = null;
    }
    if (this.enCurso) {
      await this.enCurso.catch(function () {
        return 0;
      });
    }
  }

  async purgar(): Promise<number> {
    if (this.enCurso) {
      return this.enCurso;
    }
    this.enCurso = this.purgarPorLotes();
    try {
      return await this.enCurso;
    } finally {
      this.enCurso = null;
    }
  }

  private async purgarPorLotes(): Promise<number> {
    let total = 0;
    for (let lote = 0; lote < MAXIMO_LOTES_PURGA_LIMITES; lote += 1) {
      const filas = await this.conexion.ejecutar(function (cliente) {
        return cliente.$queryRaw<{ borradas: number }[]>`
          SELECT public.purgar_limites_plataforma(${LOTE_PURGA_LIMITES}::integer) AS "borradas"`;
      });
      const borradas = filas[0]?.borradas ?? 0;
      total += borradas;
      if (borradas < LOTE_PURGA_LIMITES) {
        break;
      }
    }
    return total;
  }

  async purgarSinFallar(): Promise<number> {
    try {
      return await this.purgar();
    } catch {
      this.registro.warn(MENSAJE_PURGA_LIMITES_FALLIDA);
      return 0;
    }
  }
}
