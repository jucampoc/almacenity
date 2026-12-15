import { Injectable, Logger, OnApplicationBootstrap, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { EnvioEnlacesService } from '../../seguridad/enlaces/envio-enlaces.service';
import { normalizarCorreoCuenta } from '../../seguridad/enlaces/vigencias-enlaces';
import { AvisosVinculoRepository, type AvisoTomado } from './avisos-vinculo.repository';

const MINUTO_MS = 60 * 1000;

export const ESPERAS_AVISOS_MS = [5 * MINUTO_MS, 30 * MINUTO_MS, 120 * MINUTO_MS, 720 * MINUTO_MS];
export const MAXIMO_INTENTOS_AVISO = ESPERAS_AVISOS_MS.length + 1;
export const LOTE_AVISOS = 20;
export const INTERVALO_AVISOS_MS = MINUTO_MS;
export const VARIABLE_AVISOS_VINCULO = 'AVISOS_VINCULO';
export const AVISOS_VINCULO_DESACTIVADOS = 'desactivados';
export const MENSAJE_AVISOS_FALLIDOS =
  'No se pudieron procesar los avisos pendientes de correcciones de vínculos.';

@Injectable()
export class AvisosVinculoService implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly registro = new Logger('AvisosVinculo');
  private periodico: NodeJS.Timeout | null = null;
  private enCurso: Promise<void> | null = null;

  constructor(
    private readonly repositorio: AvisosVinculoRepository,
    private readonly envio: EnvioEnlacesService,
    private readonly configuracion: ConfigService,
  ) {}

  onApplicationBootstrap(): void {
    if (this.configuracion.get<string>(VARIABLE_AVISOS_VINCULO) === AVISOS_VINCULO_DESACTIVADOS) {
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
    let empresas: number[];
    try {
      empresas = await this.repositorio.empresasConPendientes();
    } catch {
      this.registro.warn(MENSAJE_AVISOS_FALLIDOS);
      return;
    }
    for (const empresaId of empresas) {
      try {
        for (let entregados = 0; entregados < LOTE_AVISOS; entregados += 1) {
          const aviso = await this.repositorio.tomar(empresaId, ESPERAS_AVISOS_MS);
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
      await this.envio.avisar(aviso.tipo, normalizarCorreoCuenta(aviso.correo));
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
