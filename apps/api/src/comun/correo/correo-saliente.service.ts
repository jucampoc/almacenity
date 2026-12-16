import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  ambitoDePlazo,
  CORREO_TRANSACCIONAL,
  CorreoEnPausa,
  CorreoNoConfigurado,
  CorreoVencido,
  ErrorCorreoTransaccional,
  MENSAJE_PLAZO_SIN_COMPROBAR,
  plazoDelProveedorMs,
  type AmbitoPlazo,
  type CorreoTransaccional,
  type MensajeTransaccional,
  type ResultadoConsultaCorreo,
} from './correo-transaccional';
import { PlazosCorreoRepository } from './plazos-correo.repository';

export const MENSAJE_PLAZO_SIN_GUARDAR =
  'El proveedor de correo pidió esperar y no se pudo guardar el plazo compartido.';

function exigirVigente(venceEn: Date | undefined): void {
  if (venceEn && venceEn.getTime() <= Date.now()) {
    throw new CorreoVencido();
  }
}

@Injectable()
export class CorreoSalienteService {
  private readonly registro = new Logger('CorreoSaliente');

  constructor(
    @Inject(CORREO_TRANSACCIONAL) private readonly proveedor: CorreoTransaccional,
    private readonly plazos: PlazosCorreoRepository,
  ) {}

  disponible(): boolean {
    return !(this.proveedor instanceof CorreoNoConfigurado);
  }

  ambito(): AmbitoPlazo {
    return ambitoDePlazo(this.proveedor.ambito);
  }

  admiteConsulta(): boolean {
    return this.proveedor.consultar !== undefined;
  }

  async exigirSinPausa(): Promise<void> {
    if (!this.disponible()) {
      return;
    }
    let restanteMs: number | null;
    try {
      restanteMs = await this.plazos.restanteMs(this.ambito());
    } catch {
      throw new ErrorCorreoTransaccional(MENSAJE_PLAZO_SIN_COMPROBAR);
    }
    if (restanteMs !== null) {
      throw new CorreoEnPausa(Math.max(1, Math.ceil(restanteMs / 1000)));
    }
  }

  async enviar(mensaje: MensajeTransaccional, venceEn?: Date): Promise<void> {
    await this.exigirSinPausa();
    exigirVigente(venceEn);
    const proveedor = this.proveedor;
    await this.conPlazo(function () {
      return proveedor.enviar(mensaje);
    });
  }

  async consultar(claveIdempotencia: string): Promise<ResultadoConsultaCorreo> {
    const proveedor = this.proveedor;
    if (!proveedor.consultar) {
      return 'desconocido';
    }
    await this.exigirSinPausa();
    return this.conPlazo(function () {
      return (proveedor as Required<CorreoTransaccional>).consultar(claveIdempotencia);
    });
  }

  private async conPlazo<T>(operacion: () => Promise<T>): Promise<T> {
    try {
      return await operacion();
    } catch (error) {
      const esperaMs = plazoDelProveedorMs(
        error instanceof ErrorCorreoTransaccional ? error.reintentarEnSegundos : undefined,
      );
      if (esperaMs !== null) {
        await this.guardar(esperaMs);
      }
      throw error;
    }
  }

  private async guardar(esperaMs: number): Promise<void> {
    const plazos = this.plazos;
    const ambito = this.ambito();
    try {
      await plazos.registrar(ambito, esperaMs);
    } catch {
      try {
        await plazos.registrar(ambito, esperaMs);
      } catch {
        this.registro.warn(MENSAJE_PLAZO_SIN_GUARDAR);
      }
    }
  }
}
