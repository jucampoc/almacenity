import type { PagoDeCuadre } from '@almacenity/tipos';
import { useQuery } from '@tanstack/react-query';
import { ErrorApi } from '../../api/cliente';
import { clavesFinanzas, obtenerCuadre } from '../../api/finanzas';
import { MensajeError } from '../../componentes/MensajeError';
import { formatearFechaHora } from '../../utilidades/fechas';
import { formatearPesos } from '../../utilidades/formato';

const ESTADO_INEXISTENTE = 404;

function PagoDelCuadre({ pago }: { pago: PagoDeCuadre }) {
  return (
    <li
      aria-label={`Pago de la factura #${pago.factura.numero}`}
      className="flex flex-col gap-1 border-t border-borde pt-2 first:border-t-0 first:pt-0"
    >
      <div className="flex items-start justify-between gap-3">
        <span className="min-w-0 break-words text-cuerpo text-texto">
          Factura #{pago.factura.numero} · Pedido #{pago.pedido.numero}
        </span>
        <span className="shrink-0 font-semibold text-texto tabular-nums">
          {formatearPesos(pago.monto)}
        </span>
      </div>
      <span className="break-words text-cuerpo-pequeno text-texto">{pago.cliente.nombre}</span>
      <span className="break-words text-cuerpo-pequeno text-texto-suave">
        Recibido por {pago.recibidoPor.nombre} · {formatearFechaHora(pago.fecha)}
      </span>
    </li>
  );
}

interface PropiedadesDetalleCuadre {
  id: number;
  idPanel: string;
}

export function DetalleCuadre({ id, idPanel }: PropiedadesDetalleCuadre) {
  const consulta = useQuery({
    queryKey: clavesFinanzas.cuadre(id),
    queryFn: function () {
      return obtenerCuadre(id);
    },
  });

  let contenido;
  if (consulta.isPending) {
    contenido = (
      <p role="status" className="py-4 text-center text-cuerpo text-texto-suave">
        Cargando detalle del cuadre…
      </p>
    );
  } else if (consulta.isError) {
    contenido =
      consulta.error instanceof ErrorApi && consulta.error.estado === ESTADO_INEXISTENTE ? (
        <p role="alert" className="py-4 text-center text-cuerpo text-texto-suave">
          Este cuadre ya no existe.
        </p>
      ) : (
        <MensajeError
          error={consulta.error}
          alReintentar={function () {
            void consulta.refetch();
          }}
        />
      );
  } else if (consulta.data.pagos.length === 0) {
    contenido = (
      <p className="py-4 text-center text-cuerpo text-texto-suave">
        Este cuadre no tiene pagos ligados.
      </p>
    );
  } else {
    contenido = (
      <ul aria-label={`Pagos del cuadre #${id}`} className="flex flex-col gap-2">
        {consulta.data.pagos.map(function (pago) {
          return <PagoDelCuadre key={pago.id} pago={pago} />;
        })}
      </ul>
    );
  }

  return (
    <div
      id={idPanel}
      role="region"
      aria-label={`Detalle del cuadre #${id}`}
      className="flex flex-col gap-2 rounded-md bg-fondo p-3"
    >
      {contenido}
    </div>
  );
}
