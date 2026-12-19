import { Injectable, Logger, OnApplicationBootstrap, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { CorreoSalienteService } from '../../comun/correo/correo-saliente.service';
import {
  ErrorCorreoTransaccional,
  plazoDelProveedorMs,
} from '../../comun/correo/correo-transaccional';
import {
  esperaDeReintentoMs,
  exigeRevision,
  INTERVALO_AVISOS_MS,
  leerAvisosPorMinuto,
  leerEsperasAvisos,
  maximoIntentosAviso,
  VARIABLE_AVISOS_POR_MINUTO,
  VARIABLE_ESPERAS_AVISOS,
} from '../../ventas/compra/reglas-avisos-vinculo';
import {
  AvisosSuscripcionRepository,
  type AvisoSuscripcionTomado,
} from './avisos-suscripcion.repository';
import { componerAvisoSuscripcion } from './mensajes-avisos-suscripcion';

export const VARIABLE_AVISOS_SUSCRIPCION = 'AVISOS_SUSCRIPCION';
export const AVISOS_SUSCRIPCION_DESACTIVADOS = 'desactivados';
export const MENSAJE_AVISOS_SUSCRIPCION_SIN_CANAL = `Los avisos de suscripción quedan pendientes: falta ${VARIABLE_ESPERAS_AVISOS} o el canal de correo de cuentas.`;
export const MENSAJE_AVISOS_SUSCRIPCION_FALLIDOS =
  'No se pudieron procesar los avisos de suscripción.';

@Injectable()
export class AvisosSuscripcionService implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly registro = new Logger('AvisosSuscripcion');
  private periodico: NodeJS.Timeout | null = null;
  private enCurso: Promise<void> | null = null;
  private readonly esperasMs: number[] | null;
  private readonly maximoPorRonda: number;

  constructor(
    private readonly repositorio: AvisosSuscripcionRepository,
    private readonly correo: CorreoSalienteService,
    private readonly configuracion: ConfigService,
  ) {
    this.esperasMs = leerEsperasAvisos(configuracion.get<string>(VARIABLE_ESPERAS_AVISOS));
    this.maximoPorRonda = leerAvisosPorMinuto(
      configuracion.get<string>(VARIABLE_AVISOS_POR_MINUTO),
    );
  }

  onApplicationBootstrap(): void {
    if (
      this.configuracion.get<string>(VARIABLE_AVISOS_SUSCRIPCION) ===
      AVISOS_SUSCRIPCION_DESACTIVADOS
    ) {
      return;
    }
    if (!this.esperasMs || !this.correo.disponible()) {
      this.registro.warn(MENSAJE_AVISOS_SUSCRIPCION_SIN_CANAL);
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
      this.enCurso = this.enviarPendientes();
    }
    try {
      await this.enCurso;
    } finally {
      this.enCurso = null;
    }
  }

  private async enviarPendientes(): Promise<void> {
    const esperasMs = this.esperasMs;
    if (!esperasMs || !this.correo.disponible()) {
      return;
    }
    const esperasSegundos = esperasMs.map(function (espera) {
      return espera / 1000;
    });
    try {
      for (let enviados = 0; enviados < this.maximoPorRonda; enviados += 1) {
        await this.correo.exigirSinPausa();
        const aviso = await this.repositorio.tomar(esperasSegundos);
        if (!aviso) {
          return;
        }
        await this.entregar(aviso, esperasMs);
      }
    } catch (error) {
      if (!(error instanceof ErrorCorreoTransaccional)) {
        this.registro.warn(MENSAJE_AVISOS_SUSCRIPCION_FALLIDOS);
      }
    }
  }

  private async entregar(
    aviso: AvisoSuscripcionTomado,
    esperasMs: readonly number[],
  ): Promise<void> {
    try {
      await this.correo.enviar(componerAvisoSuscripcion(aviso));
    } catch (error) {
      if (error instanceof ErrorCorreoTransaccional) {
        await this.repositorio.resolver(
          aviso,
          'rechazado',
          this.esperaSegundos(aviso, esperasMs, plazoDelProveedorMs(error.reintentarEnSegundos)),
        );
      } else {
        await this.repositorio.resolver(aviso, 'incierto', null);
      }
      return;
    }
    await this.repositorio.resolver(aviso, 'enviado', null);
  }

  private esperaSegundos(
    aviso: AvisoSuscripcionTomado,
    esperasMs: readonly number[],
    plazoMs: number | null,
  ): number | null {
    if (aviso.intento >= maximoIntentosAviso(esperasMs) || exigeRevision(plazoMs)) {
      return null;
    }
    const propia = esperaDeReintentoMs(esperasMs, aviso.intento, Math.random());
    return Math.ceil(Math.max(propia, plazoMs ?? 0) / 1000);
  }
}
