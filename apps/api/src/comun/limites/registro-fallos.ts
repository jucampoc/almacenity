import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

export const VENTANA_FALLOS_MS = 15 * 60_000;
export const LIMITE_FALLOS_POR_DEFECTO = 30;

export interface EstadoFallos {
  bloqueado: boolean;
  segundosRestantes: number;
}

@Injectable()
export class RegistroFallos {
  private readonly fallos = new Map<string, number[]>();
  readonly limite: number;

  constructor(configuracion: ConfigService) {
    const valor = configuracion.get<string>('LIMITE_FALLOS_POR_IP');
    this.limite = valor === undefined || valor === '' ? LIMITE_FALLOS_POR_DEFECTO : Number(valor);
  }

  private vigentes(clave: string, ahora: number): number[] {
    const desde = ahora - VENTANA_FALLOS_MS;
    const vigentes = (this.fallos.get(clave) ?? []).filter(function (instante) {
      return instante > desde;
    });
    if (vigentes.length === 0) {
      this.fallos.delete(clave);
    } else {
      this.fallos.set(clave, vigentes);
    }
    return vigentes;
  }

  registrar(clave: string, ahora = Date.now()): void {
    this.fallos.set(clave, [...this.vigentes(clave, ahora), ahora]);
  }

  consultar(clave: string, ahora = Date.now()): EstadoFallos {
    const vigentes = this.vigentes(clave, ahora);
    if (vigentes.length < this.limite) {
      return { bloqueado: false, segundosRestantes: 0 };
    }
    const liberacion = vigentes[vigentes.length - this.limite] + VENTANA_FALLOS_MS;
    return {
      bloqueado: true,
      segundosRestantes: Math.max(1, Math.ceil((liberacion - ahora) / 1000)),
    };
  }
}
