import type { ConfigService } from '@nestjs/config';

export interface EstadoContador {
  bloqueado: boolean;
  segundosRestantes: number;
}

export function leerLimiteEntero(
  configuracion: ConfigService,
  variable: string,
  defecto: number,
): number {
  const valor = configuracion.get<string>(variable);
  return valor === undefined || valor === '' ? defecto : Number(valor);
}

export class ContadorVentana {
  private readonly eventos = new Map<string, number[]>();

  constructor(
    readonly limite: number,
    readonly ventanaMs: number,
  ) {}

  private vigentes(clave: string, ahora: number): number[] {
    const desde = ahora - this.ventanaMs;
    const vigentes = (this.eventos.get(clave) ?? []).filter(function (instante) {
      return instante > desde;
    });
    if (vigentes.length === 0) {
      this.eventos.delete(clave);
    } else {
      this.eventos.set(clave, vigentes);
    }
    return vigentes;
  }

  registrar(clave: string, ahora = Date.now()): void {
    this.eventos.set(clave, [...this.vigentes(clave, ahora), ahora]);
  }

  consultar(clave: string, ahora = Date.now()): EstadoContador {
    const vigentes = this.vigentes(clave, ahora);
    if (vigentes.length < this.limite) {
      return { bloqueado: false, segundosRestantes: 0 };
    }
    const liberacion = vigentes[vigentes.length - this.limite] + this.ventanaMs;
    return {
      bloqueado: true,
      segundosRestantes: Math.max(1, Math.ceil((liberacion - ahora) / 1000)),
    };
  }
}
