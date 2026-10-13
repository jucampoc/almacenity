export interface EstadoConAviso {
  aviso: string;
}

export interface LineaReposicion {
  varianteId: number;
  producto: { id: number; codigo: string; nombre: string };
  variante: string | null;
  stockActual: number;
  costoPromedio: number;
  cantidad: number;
}

export interface EstadoReposicion {
  reposicion: LineaReposicion[];
}

export interface EstadoDesdeCatalogo {
  busquedaCatalogo: string;
}
