import type { PaginaFacturasCompletadas, PaginaFacturasPorCobrar } from '@almacenity/tipos';
import type { ReactNode } from 'react';
import { formatearPesos } from '../../utilidades/formato';

function Metrica({ etiqueta, valor }: { etiqueta: string; valor: string }) {
  return (
    <div className="flex min-w-0 flex-col gap-1 rounded-lg border border-borde bg-superficie p-4">
      <dt className="text-cuerpo-pequeno text-texto-suave">{etiqueta}</dt>
      <dd className="break-words text-titulo font-bold text-texto tabular-nums">{valor}</dd>
    </div>
  );
}

export function AreaResumen({ metricas, buscador }: { metricas: ReactNode; buscador: ReactNode }) {
  return (
    <div className="grid gap-3 @3xl:grid-cols-3">
      {metricas && <div className="min-w-0 @3xl:col-span-2">{metricas}</div>}
      <div className={`min-w-0 ${metricas ? '@3xl:col-start-3' : '@3xl:col-span-3'}`}>
        {buscador}
      </div>
    </div>
  );
}

export function ResumenFacturasPorCobrar({ pagina }: { pagina: PaginaFacturasPorCobrar }) {
  return (
    <dl aria-label="Resumen de facturas por cobrar" className="grid h-full grid-cols-2 gap-3">
      <Metrica etiqueta="Facturas pendientes" valor={String(pagina.total)} />
      <Metrica etiqueta="Total por cobrar" valor={formatearPesos(pagina.resumen.totalPorCobrar)} />
    </dl>
  );
}

export function ResumenFacturasCompletadas({ pagina }: { pagina: PaginaFacturasCompletadas }) {
  return (
    <dl aria-label="Resumen de facturas completadas" className="grid h-full grid-cols-2 gap-3">
      <Metrica etiqueta="Facturas completadas" valor={String(pagina.total)} />
      <Metrica etiqueta="Total abonado" valor={formatearPesos(pagina.resumen.totalAbonado)} />
    </dl>
  );
}
