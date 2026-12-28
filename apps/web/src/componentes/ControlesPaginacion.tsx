import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Boton } from './formulario/Boton';

interface PropiedadesControlesPaginacion {
  etiqueta: string;
  pagina: number;
  total: number;
  alCambiar: (pagina: number) => void;
}

export function ControlesPaginacion({
  etiqueta,
  pagina,
  total,
  alCambiar,
}: PropiedadesControlesPaginacion) {
  return (
    <nav aria-label={etiqueta} className="flex items-center justify-between gap-2">
      <Boton
        aria-label="Página anterior"
        disabled={pagina <= 1}
        onClick={function () {
          alCambiar(pagina - 1);
        }}
        variante="secundario"
        icono={ChevronLeft}
      >
        <span className="hidden sm:inline">Anterior</span>
      </Boton>
      <p aria-live="polite" className="text-cuerpo-pequeno text-texto-suave tabular-nums">
        Página {pagina} de {total}
      </p>
      <Boton
        aria-label="Página siguiente"
        disabled={pagina >= total}
        onClick={function () {
          alCambiar(pagina + 1);
        }}
        variante="secundario"
        iconoFinal={ChevronRight}
      >
        <span className="hidden sm:inline">Siguiente</span>
      </Boton>
    </nav>
  );
}
