import { Injectable, Logger, OnApplicationBootstrap, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { VARIABLE_URL_PLATAFORMA } from '../conexion/conexion-plataforma.service';
import { SuscripcionesPlataformaRepository } from './suscripciones-plataforma.repository';

export const ESPERA_PRIMERA_REVISION_IMPAGO_MS = 60 * 1000;
export const INTERVALO_REVISION_IMPAGO_MS = 60 * 60 * 1000;
export const VARIABLE_SUSPENSION_IMPAGO = 'SUSPENSION_IMPAGO';
export const SUSPENSION_IMPAGO_DESACTIVADA = 'desactivada';
export const MENSAJE_REVISION_IMPAGO_FALLIDA =
  'No se pudo revisar las suscripciones vencidas. Se intentará en la próxima revisión.';
export const MENSAJE_AVISOS_SIN_PROGRAMAR =
  'No se pudieron programar los avisos de suscripción. Se intentará en la próxima revisión.';

@Injectable()
export class SuspensionImpagoService implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly registro = new Logger('SuspensionImpago');
  private primera: NodeJS.Timeout | null = null;
  private periodica: NodeJS.Timeout | null = null;
  private enCurso: Promise<number> | null = null;

  constructor(
    private readonly repositorio: SuscripcionesPlataformaRepository,
    private readonly configuracion: ConfigService,
  ) {}

  onApplicationBootstrap(): void {
    if (
      !this.configuracion.get<string>(VARIABLE_URL_PLATAFORMA) ||
      this.configuracion.get<string>(VARIABLE_SUSPENSION_IMPAGO) === SUSPENSION_IMPAGO_DESACTIVADA
    ) {
      return;
    }
    const revisar = this.revisar.bind(this);
    function ejecutar() {
      void revisar();
    }
    this.primera = setTimeout(ejecutar, ESPERA_PRIMERA_REVISION_IMPAGO_MS);
    this.primera.unref();
    this.periodica = setInterval(ejecutar, INTERVALO_REVISION_IMPAGO_MS);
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
    await this.enCurso;
  }

  async revisar(): Promise<number> {
    if (this.enCurso) {
      return this.enCurso;
    }
    this.enCurso = this.suspender();
    try {
      return await this.enCurso;
    } finally {
      this.enCurso = null;
    }
  }

  private async suspender(): Promise<number> {
    try {
      await this.repositorio.programarAvisos();
    } catch {
      this.registro.warn(MENSAJE_AVISOS_SIN_PROGRAMAR);
    }
    try {
      const suspendidas = await this.repositorio.suspenderPorImpago();
      if (suspendidas > 0) {
        this.registro.log(`Empresas suspendidas automáticamente por impago: ${suspendidas}.`);
      }
      return suspendidas;
    } catch {
      this.registro.warn(MENSAJE_REVISION_IMPAGO_FALLIDA);
      return 0;
    }
  }
}
