import type { ValorSesion } from '../sesion/contexto';

export function crearSesion(valores: Partial<ValorSesion> = {}): ValorSesion {
  return {
    usuario: null,
    cargando: false,
    iniciarSesion: vi.fn(),
    establecerSesion: vi.fn(),
    cerrarSesion: vi.fn(),
    refrescarSesion: vi.fn(),
    ...valores,
  };
}
