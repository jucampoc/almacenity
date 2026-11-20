import type { PagoEnRevision, PagosEnRevision } from '@almacenity/tipos';
import { useQuery } from '@tanstack/react-query';
import { TriangleAlert } from 'lucide-react';
import { MensajeError } from '../../componentes/MensajeError';
import { TAMANO_ICONO } from '../../componentes/iconos';
import { formatearFechaHora } from '../../utilidades/fechas';
import { formatearPesos } from '../../utilidades/formato';

interface PropiedadesBandejaPagosEnRevision {
  id: string;
  titulo: string;
  descripcion: string;
  claveConsulta: readonly unknown[];
  consultar: () => Promise<PagosEnRevision>;
}

function TarjetaPagoEnRevision({ pago }: { pago: PagoEnRevision }) {
  return (
    <li
      aria-label={`Pago en revisión de la factura #${pago.factura.numero}`}
      className="flex flex-col gap-2 rounded-lg border border-advertencia bg-superficie p-4"
    >
      <div className="flex items-start justify-between gap-3">
        <h3 className="min-w-0 break-words text-cuerpo-destacado font-semibold text-texto">
          Factura #{pago.factura.numero} · Pedido #{pago.pedido.numero}
        </h3>
        <span className="shrink-0 font-semibold text-texto tabular-nums">
          {formatearPesos(pago.monto)}
        </span>
      </div>
      <span className="break-words text-cuerpo text-texto">{pago.cliente.nombre}</span>
      <span className="break-words text-cuerpo-pequeno text-texto-suave">
        Recibido por {pago.recibidoPor.nombre} · {formatearFechaHora(pago.fecha)}
      </span>
      <p className="flex items-center gap-2 rounded-md bg-advertencia-suave px-3 py-2 text-cuerpo-pequeno text-advertencia-texto">
        <TriangleAlert size={TAMANO_ICONO.etiqueta} className="shrink-0" aria-hidden="true" />
        {pago.motivo}
      </p>
    </li>
  );
}

export function BandejaPagosEnRevision({
  id,
  titulo,
  descripcion,
  claveConsulta,
  consultar,
}: PropiedadesBandejaPagosEnRevision) {
  const consulta = useQuery({ queryKey: claveConsulta, queryFn: consultar });

  if (consulta.isPending || (consulta.isSuccess && consulta.data.pagos.length === 0)) {
    return null;
  }

  return (
    <section aria-labelledby={id} className="@container flex min-w-0 flex-col gap-4">
      <div className="flex flex-col gap-1">
        <h2 id={id} className="text-subtitulo font-semibold text-texto">
          {titulo}
        </h2>
        <p className="text-cuerpo-pequeno text-texto-suave">{descripcion}</p>
      </div>
      {consulta.isError ? (
        <MensajeError
          error={consulta.error}
          alReintentar={function () {
            void consulta.refetch();
          }}
        />
      ) : (
        <ul aria-label={titulo} className="grid gap-3 @3xl:grid-cols-2 @6xl:grid-cols-3">
          {consulta.data.pagos.map(function (pago) {
            return <TarjetaPagoEnRevision key={pago.id} pago={pago} />;
          })}
        </ul>
      )}
    </section>
  );
}
