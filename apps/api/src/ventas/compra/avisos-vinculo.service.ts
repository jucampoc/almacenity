import { Injectable, Logger, OnApplicationBootstrap, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { BloqueoAvisos } from '@almacenity/tipos';
import type { AmbitoPlazo } from '../../comun/correo/correo-transaccional';
import { AvisoNoEnviado, EnvioEnlacesService } from '../../seguridad/enlaces/envio-enlaces.service';
import { normalizarCorreoCuenta } from '../../seguridad/enlaces/vigencias-enlaces';
import { AvisosVinculoRepository, type AvisoTomado } from './avisos-vinculo.repository';
import {
  bloqueoDeAvisos,
  claveDeEntrega,
  esperaDeReintentoMs,
  INTERVALO_AVISOS_MS,
  leerEsperasAvisos,
  maximoIntentosAviso,
  plazoDelProveedorMs,
  VARIABLE_ESPERAS_AVISOS,
} from './reglas-avisos-vinculo';

export const LOTE_AVISOS = 20;
export const VARIABLE_AVISOS_VINCULO = 'AVISOS_VINCULO';
export const AVISOS_VINCULO_DESACTIVADOS = 'desactivados';
export const MENSAJE_AVISOS_FALLIDOS =
  'No se pudieron procesar los avisos pendientes de vinculación.';
export const MENSAJE_BLOQUEO_AVISOS: Record<BloqueoAvisos, string> = {
  sin_calendario: `Los avisos de vinculación quedan pendientes: falta ${VARIABLE_ESPERAS_AVISOS}.`,
  sin_canal: 'Los avisos de vinculación quedan pendientes: falta el canal de correo de cuentas.',
};

function plazoDe(error: unknown): number | null {
  return plazoDelProveedorMs(
    error instanceof AvisoNoEnviado ? error.reintentarEnSegundos : undefined,
  );
}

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
    const bloqueo = bloqueoDeAvisos(this.esperasMs, this.envio.disponible());
    if (bloqueo) {
      this.registro.warn(MENSAJE_BLOQUEO_AVISOS[bloqueo]);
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
    if (!esperasMs || !this.envio.disponible()) {
      return;
    }
    let empresas: number[];
    try {
      empresas = await this.repositorio.empresasConPendientes();
    } catch {
      this.registro.warn(MENSAJE_AVISOS_FALLIDOS);
      return;
    }
    const ambito = this.envio.ambito();
    const consultable = this.envio.admiteConsulta();
    for (const empresaId of empresas) {
      try {
        await this.repositorio.marcarVencidos(empresaId, consultable);
        await this.repositorio.cerrarAgotados(empresaId, maximoIntentosAviso(esperasMs));
        if (consultable) {
          await this.reconciliar(empresaId, esperasMs, ambito);
        }
        await this.repositorio.aplazarPorAmbito(empresaId, ambito);
        for (let entregados = 0; entregados < LOTE_AVISOS; entregados += 1) {
          const aviso = await this.repositorio.tomar(empresaId, esperasMs, ambito);
          if (!aviso) {
            break;
          }
          await this.entregar(aviso, esperasMs, ambito);
        }
      } catch {
        this.registro.warn(MENSAJE_AVISOS_FALLIDOS);
      }
    }
  }

  private async reconciliar(
    empresaId: number,
    esperasMs: readonly number[],
    ambito: AmbitoPlazo,
  ): Promise<void> {
    for (let consultados = 0; consultados < LOTE_AVISOS; consultados += 1) {
      const aviso = await this.repositorio.tomarConsulta(empresaId, esperasMs, ambito);
      if (!aviso) {
        return;
      }
      try {
        const resultado = await this.envio.consultar(
          claveDeEntrega(aviso.identificador, aviso.generacion),
        );
        if (resultado === 'aceptado') {
          await this.repositorio.enviado(aviso);
        } else if (resultado === 'no_enviado') {
          await this.repositorio.rechazado(
            aviso,
            this.esperaSiguiente(aviso, esperasMs),
            null,
            ambito,
          );
        }
      } catch (error) {
        const plazoMs = plazoDe(error);
        if (plazoMs !== null) {
          await this.repositorio.aplazarAmbito(empresaId, ambito, plazoMs);
        }
      }
    }
  }

  private esperaSiguiente(aviso: AvisoTomado, esperasMs: readonly number[]): number | null {
    return aviso.intentos >= maximoIntentosAviso(esperasMs)
      ? null
      : esperaDeReintentoMs(esperasMs, aviso.intentos, Math.random());
  }

  private async entregar(
    aviso: AvisoTomado,
    esperasMs: readonly number[],
    ambito: AmbitoPlazo,
  ): Promise<void> {
    const repositorio = this.repositorio;
    const consultable = this.envio.admiteConsulta();
    const espera = this.esperaSiguiente(aviso, esperasMs);
    let guardar = function () {
      return repositorio.enviado(aviso);
    };
    try {
      await this.envio.avisar(
        aviso.primerVinculo ? 'perfil_vinculado' : aviso.tipo,
        normalizarCorreoCuenta(aviso.correo),
        claveDeEntrega(aviso.identificador, aviso.generacion),
      );
    } catch (error) {
      guardar = function () {
        return error instanceof AvisoNoEnviado
          ? repositorio.rechazado(aviso, espera, plazoDe(error), ambito)
          : repositorio.incierto(aviso, consultable);
      };
    }
    try {
      await guardar();
    } catch {
      try {
        await guardar();
      } catch {
        await repositorio.incierto(aviso, consultable);
      }
    }
  }
}
