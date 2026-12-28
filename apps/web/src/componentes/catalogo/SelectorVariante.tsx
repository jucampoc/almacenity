import type { VarianteCatalogo } from '@almacenity/tipos';

interface PropiedadesSelectorVariante {
  variantes: VarianteCatalogo[];
  seleccionada: number | null;
  alElegir: (varianteId: number) => void;
}

export function SelectorVariante({
  variantes,
  seleccionada,
  alElegir,
}: PropiedadesSelectorVariante) {
  return (
    <div role="group" aria-label="Variantes" className="flex flex-wrap gap-2">
      {variantes.map(function (variante) {
        const agotada = variante.disponible <= 0;
        const elegida = variante.id === seleccionada;
        return (
          <button
            key={variante.id}
            type="button"
            disabled={agotada}
            aria-pressed={elegida}
            onClick={function () {
              alElegir(variante.id);
            }}
            className={
              elegida
                ? 'flex min-h-control flex-col items-start rounded-md border-2 border-primario bg-primario-suave px-3 py-2 text-left text-on-primario-suave'
                : 'flex min-h-control flex-col items-start rounded-md border border-borde-interactivo bg-superficie px-3 py-2 text-left disabled:border-borde disabled:bg-fondo disabled:text-texto-deshabilitado'
            }
          >
            <span className="font-medium">{variante.nombre}</span>
            <span className="text-cuerpo-pequeno">
              {agotada ? 'Agotada' : `Disponible: ${variante.disponible}`}
            </span>
          </button>
        );
      })}
    </div>
  );
}
