import type { EstadoPagoRegistrado, PagoDeCobro } from '@almacenity/tipos';
import { CircleCheck, Clock } from 'lucide-react';
import { EstadoVacio } from '../../componentes/EstadoVacio';
import { Etiqueta, type VarianteEtiqueta } from '../../componentes/Etiqueta';
import { formatearFechaHora } from '../../utilidades/fechas';
import { formatearPesos } from '../../utilidades/formato';
import { ETIQUETAS_ESTADO_PAGO, ETIQUETAS_MEDIO } from './textos';

const VARIANTES_ESTADO: Record<EstadoPagoRegistrado, VarianteEtiqueta> = {
  pendiente: 'advertencia',
  confirmado: 'exito',
  cuadrado: 'exito',
};

export function HistorialPagos({ pagos }: { pagos: PagoDeCobro[] }) {
  if (pagos.length === 0) {
    return <EstadoVacio mensaje="Esta factura aún no tiene pagos registrados" />;
  }
  return (
    <ol aria-label="Historial de pagos" className="flex flex-col gap-2">
      {pagos.map(function (pago) {
        return (
          <li
            key={pago.id}
            aria-label={`Pago de ${formatearPesos(pago.monto)}`}
            className="flex flex-col gap-2 rounded-md border border-borde p-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-cuerpo-destacado font-semibold text-texto tabular-nums">
                {formatearPesos(pago.monto)}
              </span>
              <Etiqueta
                variante={VARIANTES_ESTADO[pago.estado]}
                icono={pago.estado === 'pendiente' ? Clock : CircleCheck}
              >
                {ETIQUETAS_ESTADO_PAGO[pago.estado]}
              </Etiqueta>
            </div>
            <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-cuerpo-pequeno">
              <dt className="text-texto-suave">Medio</dt>
              <dd className="text-texto">{ETIQUETAS_MEDIO[pago.medio]}</dd>
              <dt className="text-texto-suave">Fecha</dt>
              <dd className="text-texto">{formatearFechaHora(pago.fecha)}</dd>
              <dt className="text-texto-suave">Recibió</dt>
              <dd className="break-words text-texto">{pago.recibidoPor.nombre}</dd>
              {pago.nota && (
                <>
                  <dt className="text-texto-suave">Nota</dt>
                  <dd className="break-words whitespace-pre-line text-texto">{pago.nota}</dd>
                </>
              )}
            </dl>
          </li>
        );
      })}
    </ol>
  );
}
