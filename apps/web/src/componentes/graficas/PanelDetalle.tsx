import { X } from 'lucide-react';
import { CLASES_BOTON_TEXTO } from '../formulario/estilos';
import { TAMANO_ICONO } from '../iconos';
import type { DetalleDato } from './seleccion';

interface PropiedadesPanelDetalle {
  id: string;
  titulo: string;
  clave: string | null;
  encabezado?: string;
  detalles?: DetalleDato[];
  fijado: boolean;
  indicacion: string;
  alCerrar: () => void;
}

export function PanelDetalle({
  id,
  titulo,
  clave,
  encabezado,
  detalles,
  fijado,
  indicacion,
  alCerrar,
}: PropiedadesPanelDetalle) {
  return (
    <div
      id={id}
      aria-live="polite"
      aria-label={`Detalle de ${titulo}`}
      role="region"
      className="min-w-0 rounded-md border border-borde bg-fondo px-3 py-2"
    >
      {clave === null || !detalles ? (
        <p className="text-cuerpo-pequeno text-texto-suave">{indicacion}</p>
      ) : (
        <div
          key={clave}
          className="flex flex-col gap-1 motion-safe:animate-aparecer motion-reduce:animate-none"
        >
          <div className="flex items-center justify-between gap-2">
            <p className="min-w-0 text-cuerpo font-semibold break-words text-texto">{encabezado}</p>
            {fijado && (
              <button
                type="button"
                onClick={alCerrar}
                className={`${CLASES_BOTON_TEXTO} min-h-12 shrink-0`}
              >
                <X size={TAMANO_ICONO.control} aria-hidden="true" />
                Cerrar detalle
              </button>
            )}
          </div>
          <dl className="grid grid-cols-2 gap-x-3 gap-y-1 text-cuerpo-pequeno sm:grid-cols-3">
            {detalles.map(function (detalle) {
              return (
                <div key={detalle.etiqueta} className="flex min-w-0 flex-col">
                  <dt className="text-texto-suave">{detalle.etiqueta}</dt>
                  <dd className="font-semibold break-words text-texto tabular-nums">
                    {detalle.valor}
                  </dd>
                </div>
              );
            })}
          </dl>
        </div>
      )}
    </div>
  );
}
