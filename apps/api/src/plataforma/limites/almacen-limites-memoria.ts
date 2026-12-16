import type {
  AlmacenLimitesPlataforma,
  ConsultaFallos,
  ConteoSolicitudes,
  FallosRegistrados,
} from './almacen-limites';

export class AlmacenLimitesMemoria implements AlmacenLimitesPlataforma {
  private readonly claves = new Map<string, FallosRegistrados>();

  constructor(
    private readonly reloj: () => number = function () {
      return Date.now();
    },
  ) {}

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

  consultar(claves: string[], ventanaMs: number): Promise<ConsultaFallos> {
    const ahora = this.reloj();
    const vigente = this.vigente.bind(this);
    return Promise.resolve({
      registros: claves.map(function (clave) {
        const registro = vigente(clave, ventanaMs, ahora);
        return registro ? { ...registro } : null;
      }),
      ahora,
    });
  }

  contar(clave: string, ventanaMs: number): Promise<ConteoSolicitudes> {
    void this.registrarFallos([clave], ventanaMs);
    const { fallos, inicio, ultimo } = this.claves.get(clave) as FallosRegistrados;
    return Promise.resolve({ total: fallos, restanteMs: inicio + ventanaMs - ultimo });
  }

  registrarFallos(claves: string[], ventanaMs: number): Promise<void> {
    const ahora = this.reloj();
    for (const clave of new Set(claves)) {
      const anterior = this.vigente(clave, ventanaMs, ahora);
      this.claves.set(
        clave,
        anterior
          ? { fallos: anterior.fallos + 1, inicio: anterior.inicio, ultimo: ahora }
          : { fallos: 1, inicio: ahora, ultimo: ahora },
      );
    }
    return Promise.resolve();
  }

  borrar(clave: string): Promise<void> {
    this.claves.delete(clave);
    return Promise.resolve();
  }
}
