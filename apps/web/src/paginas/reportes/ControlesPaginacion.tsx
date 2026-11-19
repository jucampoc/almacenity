import { ChevronLeft, ChevronRight } from 'lucide-react';
import { TAMANO_ICONO } from '../../componentes/iconos';
import { CLASES_BOTON_SECUNDARIO } from '../../componentes/formulario/estilos';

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
      <button
        type="button"
        aria-label="Página anterior"
        disabled={pagina <= 1}
        onClick={function () {
          alCambiar(pagina - 1);
        }}
        className={`${CLASES_BOTON_SECUNDARIO} px-3`}
      >
        <ChevronLeft size={TAMANO_ICONO.control} aria-hidden="true" />
        <span className="hidden sm:inline">Anterior</span>
      </button>
      <p aria-live="polite" className="text-cuerpo-pequeno text-texto-suave tabular-nums">
        Página {pagina} de {total}
      </p>
      <button
        type="button"
        aria-label="Página siguiente"
        disabled={pagina >= total}
        onClick={function () {
          alCambiar(pagina + 1);
        }}
        className={`${CLASES_BOTON_SECUNDARIO} px-3`}
      >
        <span className="hidden sm:inline">Siguiente</span>
        <ChevronRight size={TAMANO_ICONO.control} aria-hidden="true" />
      </button>
    </nav>
  );
}
