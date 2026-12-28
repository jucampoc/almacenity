export type ModoTema = 'claro' | 'oscuro';

export const CLAVE_TEMA = 'almacenity.tema';
export const SISTEMA_OSCURO = '(prefers-color-scheme: dark)';
export const COLOR_BARRA_NAVEGADOR: Record<ModoTema, string> = {
  claro: '#ffffff',
  oscuro: '#1a222d',
};

const oyentes = new Set<() => void>();
let elegido = leerElegido();

function leerElegido(): ModoTema | null {
  try {
    const guardado = localStorage.getItem(CLAVE_TEMA);
    return guardado === 'claro' || guardado === 'oscuro' ? guardado : null;
  } catch {
    return null;
  }
}

function consultaSistema(): MediaQueryList | null {
  return typeof window.matchMedia === 'function' ? window.matchMedia(SISTEMA_OSCURO) : null;
}

function avisar(): void {
  oyentes.forEach(function (oyente) {
    oyente();
  });
}

function alCambiarAlmacen(evento: StorageEvent): void {
  if (evento.key === CLAVE_TEMA || evento.key === null) {
    elegido = leerElegido();
    avisar();
  }
}

export function obtenerModo(): ModoTema {
  return elegido ?? (consultaSistema()?.matches ? 'oscuro' : 'claro');
}

function guardarElegido(modo: ModoTema): boolean {
  try {
    localStorage.setItem(CLAVE_TEMA, modo);
    return true;
  } catch {
    return false;
  }
}

export function fijarModo(modo: ModoTema): void {
  elegido = modo;
  guardarElegido(modo);
  avisar();
}

export function suscribirModo(oyente: () => void): () => void {
  const sistema = consultaSistema();
  oyentes.add(oyente);
  window.addEventListener('storage', alCambiarAlmacen);
  sistema?.addEventListener('change', oyente);
  return function () {
    oyentes.delete(oyente);
    sistema?.removeEventListener('change', oyente);
    if (oyentes.size === 0) {
      window.removeEventListener('storage', alCambiarAlmacen);
    }
  };
}
