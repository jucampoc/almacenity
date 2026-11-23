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

export function EtiquetaEstadoPago({ estado }: { estado: EstadoPagoRegistrado }) {
  return (
    <Etiqueta
      variante={VARIANTES_ESTADO[estado]}
      icono={estado === 'pendiente' ? Clock : CircleCheck}
    >
      {ETIQUETAS_ESTADO_PAGO[estado]}
    </Etiqueta>
  );
}

export function HistorialPagos({ pagos }: { pagos: PagoDeCobro[] }) {
  if (pagos.length === 0) {
    return <EstadoVacio mensaje="Esta factura aún no tiene pagos registrados" />;
  }
  return (
    <ol aria-label="Historial de pagos" className="flex flex-col divide-y divide-borde">
      {pagos.map(function (pago) {
        return (
          <li
            key={pago.id}
            aria-label={`Pago de ${formatearPesos(pago.monto)}`}
            className="flex flex-col gap-1 py-3 first:pt-0 last:pb-0"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-cuerpo-destacado font-semibold text-texto tabular-nums">
                {formatearPesos(pago.monto)}
              </span>
              <EtiquetaEstadoPago estado={pago.estado} />
            </div>
            <p className="text-cuerpo-pequeno text-texto-suave">
              {ETIQUETAS_MEDIO[pago.medio]} · {formatearFechaHora(pago.fecha)}
            </p>
            {pago.nota && (
              <p className="break-words whitespace-pre-line text-cuerpo-pequeno text-texto">
                {pago.nota}
              </p>
            )}
            {pago.motivo && (
              <p className="break-words whitespace-pre-line text-cuerpo-pequeno text-texto">
                <span className="font-semibold">Motivo:</span> {pago.motivo}
              </p>
            )}
            <p className="break-words text-cuerpo-pequeno text-texto-suave">
              Recibido por <span className="text-texto">{pago.recibidoPor.nombre}</span>
            </p>
          </li>
        );
      })}
    </ol>
  );
}
