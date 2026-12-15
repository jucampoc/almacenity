import { Injectable, Logger, OnApplicationBootstrap, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { EnvioEnlacesService } from '../../seguridad/enlaces/envio-enlaces.service';
import { normalizarCorreoCuenta } from '../../seguridad/enlaces/vigencias-enlaces';
import { AvisosVinculoRepository, type AvisoTomado } from './avisos-vinculo.repository';
import {
  INTERVALO_AVISOS_MS,
  leerEsperasAvisos,
  MAXIMO_INTENTOS_AVISO,
  VARIABLE_ESPERAS_AVISOS,
} from './reglas-avisos-vinculo';

export const LOTE_AVISOS = 20;
export const VARIABLE_AVISOS_VINCULO = 'AVISOS_VINCULO';
export const AVISOS_VINCULO_DESACTIVADOS = 'desactivados';
export const MENSAJE_AVISOS_FALLIDOS =
  'No se pudieron procesar los avisos pendientes de vinculación.';
export const MENSAJE_AVISOS_SIN_CONFIGURAR = `Los avisos de vinculación quedan pendientes: falta ${VARIABLE_ESPERAS_AVISOS}.`;

@Injectable()
export class AvisosVinculoService implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly registro = new Logger('AvisosVinculo');
  private periodico: NodeJS.Timeout | null = null;
  private enCurso: Promise<void> | null = null;
  private readonly esperasMs: number[] | null;

  constructor(
    private readonly repositorio: AvisosVinculoRepository,
    private readonly envio: EnvioEnlacesService,
    private readonly configuracion: ConfigService,
  ) {
    this.esperasMs = leerEsperasAvisos(configuracion.get<string>(VARIABLE_ESPERAS_AVISOS));
  }

  onApplicationBootstrap(): void {
    if (this.configuracion.get<string>(VARIABLE_AVISOS_VINCULO) === AVISOS_VINCULO_DESACTIVADOS) {
      return;
    }
    if (!this.esperasMs) {
      this.registro.warn(MENSAJE_AVISOS_SIN_CONFIGURAR);
      return;
    }
    const procesar = this.procesar.bind(this);
    this.periodico = setInterval(function () {
      void procesar();
    }, INTERVALO_AVISOS_MS);
    this.periodico.unref();
  }

  async onModuleDestroy(): Promise<void> {
    if (this.periodico) {
      clearInterval(this.periodico);
      this.periodico = null;
    }
    await this.enCurso;
  }

  async procesar(): Promise<void> {
    if (!this.enCurso) {
      this.enCurso = this.procesarEmpresas();
    }
    try {
      await this.enCurso;
    } finally {
      this.enCurso = null;
    }
  }

  private async procesarEmpresas(): Promise<void> {
    const esperasMs = this.esperasMs;
    if (!esperasMs) {
      return;
    }
    let empresas: number[];
    try {
      empresas = await this.repositorio.empresasConPendientes();
    } catch {
      this.registro.warn(MENSAJE_AVISOS_FALLIDOS);
      return;
    }
    for (const empresaId of empresas) {
      try {
        await this.repositorio.cerrarAgotados(empresaId, MAXIMO_INTENTOS_AVISO);
        for (let entregados = 0; entregados < LOTE_AVISOS; entregados += 1) {
          const aviso = await this.repositorio.tomar(empresaId, esperasMs);
          if (!aviso) {
            break;
          }
          await this.entregar(aviso);
        }
      } catch {
        this.registro.warn(MENSAJE_AVISOS_FALLIDOS);
      }
    }
  }

  private async entregar(aviso: AvisoTomado): Promise<void> {
    if (!aviso.correo) {
      await this.repositorio.fallido(aviso, 'sin_correo_verificado', true);
      return;
    }
    try {
      await this.envio.avisar(
        aviso.primerVinculo ? 'perfil_vinculado' : aviso.tipo,
        normalizarCorreoCuenta(aviso.correo),
        aviso.identificador,
      );
    } catch {
      await this.repositorio.fallido(
        aviso,
        'envio_fallido',
        aviso.intentos >= MAXIMO_INTENTOS_AVISO,
      );
      return;
    }
    await this.repositorio.enviado(aviso);
  }
}
