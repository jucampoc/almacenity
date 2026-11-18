import type { EfectivoPendienteRepartidor, PagoEfectivoPendiente } from '@almacenity/tipos';
import { useQuery } from '@tanstack/react-query';
import { clavesFinanzas, obtenerEfectivoPendiente } from '../../api/finanzas';
import { EstadoVacio } from '../../componentes/EstadoVacio';
import { MensajeError } from '../../componentes/MensajeError';
import { formatearFechaHora } from '../../utilidades/fechas';
import { formatearPesos } from '../../utilidades/formato';

function describirPagos(cantidad: number): string {
  return cantidad === 1 ? '1 pago' : `${cantidad} pagos`;
}

function PagoPendiente({ pago }: { pago: PagoEfectivoPendiente }) {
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
      <span className="text-cuerpo-pequeno text-texto-suave">{formatearFechaHora(pago.fecha)}</span>
    </li>
  );
}

function TarjetaRepartidor({ grupo }: { grupo: EfectivoPendienteRepartidor }) {
  return (
    <li
      aria-label={`Efectivo de ${grupo.repartidor.nombre}`}
      className="flex flex-col gap-3 rounded-lg border border-borde bg-superficie p-4"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex min-w-0 flex-col gap-1">
          <h3 className="break-words text-cuerpo-destacado font-semibold text-texto">
            {grupo.repartidor.nombre}
          </h3>
          <span className="text-cuerpo-pequeno text-texto-suave">
            {describirPagos(grupo.cantidadPagos)}
          </span>
        </div>
        <div className="flex flex-col items-end">
          <span className="text-cuerpo-pequeno text-texto-suave">Monto esperado</span>
          <span className="text-precio font-bold text-texto tabular-nums">
            {formatearPesos(grupo.montoEsperado)}
          </span>
        </div>
      </div>
      <ul
        aria-label={`Pagos en efectivo de ${grupo.repartidor.nombre}`}
        className="flex flex-col gap-2 rounded-md bg-fondo p-3"
      >
        {grupo.pagos.map(function (pago) {
          return <PagoPendiente key={pago.id} pago={pago} />;
        })}
      </ul>
    </li>
  );
}

export function BandejaEfectivo() {
  const consulta = useQuery({
    queryKey: clavesFinanzas.efectivoPendiente,
    queryFn: obtenerEfectivoPendiente,
  });

  let contenido;
  if (consulta.isPending) {
    contenido = (
      <p role="status" className="py-8 text-center text-cuerpo text-texto-suave">
        Cargando efectivo pendiente…
      </p>
    );
  } else if (consulta.isError) {
    contenido = (
      <MensajeError
        error={consulta.error}
        alReintentar={function () {
          void consulta.refetch();
        }}
      />
    );
  } else if (consulta.data.repartidores.length === 0) {
    contenido = <EstadoVacio mensaje="No hay efectivo pendiente de cuadre" />;
  } else {
    contenido = (
      <ul aria-label="Efectivo pendiente por repartidor" className="flex flex-col gap-3">
        {consulta.data.repartidores.map(function (grupo) {
          return <TarjetaRepartidor key={grupo.repartidor.id} grupo={grupo} />;
        })}
      </ul>
    );
  }

  return (
    <section aria-labelledby="titulo-efectivo-pendiente" className="flex flex-col gap-4">
      <h2 id="titulo-efectivo-pendiente" className="text-subtitulo font-semibold text-texto">
        Efectivo pendiente de cuadre
      </h2>
      {contenido}
    </section>
  );
}
