export const ALMACEN_LIMITES_PLATAFORMA = Symbol('ALMACEN_LIMITES_PLATAFORMA');

export interface FallosRegistrados {
  fallos: number;
  inicio: number;
  ultimo: number;
}

export interface AlmacenLimitesPlataforma {
  ahora(): number;
  consultar(clave: string, ventanaMs: number): Promise<FallosRegistrados | null>;
  registrarFallo(clave: string, ventanaMs: number): Promise<FallosRegistrados>;
  borrar(clave: string): Promise<void>;
}
