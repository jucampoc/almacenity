import type { AlmacenLimitesPlataforma, FallosRegistrados } from './almacen-limites';

export class AlmacenLimitesMemoria implements AlmacenLimitesPlataforma {
  private readonly claves = new Map<string, FallosRegistrados>();

  constructor(
    private readonly reloj: () => number = function () {
      return Date.now();
    },
  ) {}

  ahora(): number {
    return this.reloj();
  }

  private vigente(clave: string, ventanaMs: number, ahora: number): FallosRegistrados | null {
    const registro = this.claves.get(clave);
    if (!registro) {
      return null;
    }
    if (ahora >= registro.inicio + ventanaMs) {
      this.claves.delete(clave);
      return null;
    }
    return registro;
  }

  consultar(clave: string, ventanaMs: number): Promise<FallosRegistrados | null> {
    const registro = this.vigente(clave, ventanaMs, this.reloj());
    return Promise.resolve(registro ? { ...registro } : null);
  }

  registrarFallo(clave: string, ventanaMs: number): Promise<FallosRegistrados> {
    const ahora = this.reloj();
    const anterior = this.vigente(clave, ventanaMs, ahora);
    const registro = anterior
      ? { fallos: anterior.fallos + 1, inicio: anterior.inicio, ultimo: ahora }
      : { fallos: 1, inicio: ahora, ultimo: ahora };
    this.claves.set(clave, registro);
    return Promise.resolve({ ...registro });
  }

  borrar(clave: string): Promise<void> {
    this.claves.delete(clave);
    return Promise.resolve();
  }
}
