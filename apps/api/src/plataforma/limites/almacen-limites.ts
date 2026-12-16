export const ALMACEN_LIMITES_PLATAFORMA = Symbol('ALMACEN_LIMITES_PLATAFORMA');

export interface FallosRegistrados {
  fallos: number;
  inicio: number;
  ultimo: number;
}

export interface ConsultaFallos {
  registros: (FallosRegistrados | null)[];
  ahora: number;
}

export interface ConteoSolicitudes {
  total: number;
  restanteMs: number;
}

export interface AlmacenLimitesPlataforma {
  contar(clave: string, ventanaMs: number): Promise<ConteoSolicitudes>;
  consultar(claves: string[], ventanaMs: number): Promise<ConsultaFallos>;
  registrarFallos(claves: string[], ventanaMs: number): Promise<void>;
  borrar(clave: string): Promise<void>;
}
