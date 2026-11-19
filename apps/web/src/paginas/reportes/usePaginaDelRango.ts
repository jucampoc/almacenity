import type { FiltroReporteVentas } from '@almacenity/tipos';
import { useState } from 'react';

export function usePaginaDelRango(filtro: FiltroReporteVentas): [number, (pagina: number) => void] {
  const rango = `${filtro.desde}|${filtro.hasta}`;
  const [estado, asignarEstado] = useState({ rango, pagina: 1 });
  const pagina = estado.rango === rango ? estado.pagina : 1;

  function cambiarPagina(siguiente: number) {
    asignarEstado({ rango, pagina: siguiente });
  }

  return [pagina, cambiarPagina];
}
