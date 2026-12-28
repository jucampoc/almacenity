import { Heading } from '@astryxdesign/core/Heading';
import type { CobroFactura } from '@almacenity/tipos';
import { formatearPesos } from '../../utilidades/formato';

export function EncabezadoCobro({ cobro }: { cobro: CobroFactura }) {
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <Heading level={2} className="break-words text-subtitulo font-semibold">
        {cobro.cliente.nombre}
      </Heading>
      <p className="text-cuerpo-pequeno text-texto-suave">
        Pedido #{cobro.pedido.numero} · Factura #{cobro.numero}
      </p>
    </div>
  );
}

export function ResumenPrincipal({ cobro }: { cobro: CobroFactura }) {
  return (
    <dl aria-label="Resumen del cobro" className="grid grid-cols-2 gap-2">
      <div className="flex min-w-0 flex-col gap-1 rounded-md bg-primario-suave px-3 py-3">
        <dt className="text-cuerpo-pequeno font-semibold text-texto">Saldo pendiente</dt>
        <dd className="break-words text-titulo font-bold text-texto tabular-nums">
          {formatearPesos(cobro.saldo)}
        </dd>
      </div>
      <div className="flex min-w-0 flex-col gap-1 rounded-md bg-exito-suave px-3 py-3">
        <dt className="text-cuerpo-pequeno font-semibold text-texto">Ya pagado</dt>
        <dd className="break-words text-titulo font-bold text-texto tabular-nums">
          {formatearPesos(cobro.totalAbonado)}
        </dd>
      </div>
    </dl>
  );
}

export function DetalleCobro({ cobro }: { cobro: CobroFactura }) {
  return (
    <dl
      aria-label="Detalle del cobro"
      className="grid grid-cols-[1fr_auto] gap-x-3 gap-y-1 rounded-md border border-borde px-3 py-2 text-cuerpo-pequeno"
    >
      <dt className="text-texto-suave">Pagos pendientes</dt>
      <dd className="text-right text-texto tabular-nums">
        {formatearPesos(cobro.pagosPendientes)}
      </dd>
      <dt className="text-texto-suave">Disponible para cobrar</dt>
      <dd className="text-right font-semibold text-texto tabular-nums">
        {formatearPesos(cobro.disponible)}
      </dd>
    </dl>
  );
}
