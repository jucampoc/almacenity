import type { PaginaFacturasCompletadas, PaginaFacturasPorCobrar } from '@almacenity/tipos';
import { formatearPesos } from '../../utilidades/formato';

const FORMATO_DIAS = new Intl.NumberFormat('es-CO', {
  minimumFractionDigits: 0,
  maximumFractionDigits: 1,
});

function describirAntiguedad(dias: number | null): string {
  if (dias === null) {
    return 'Sin datos suficientes';
  }
  return `${FORMATO_DIAS.format(dias)} ${dias === 1 ? 'día' : 'días'}`;
}

function Metrica({
  etiqueta,
  valor,
  claseExtra = '',
}: {
  etiqueta: string;
  valor: string;
  claseExtra?: string;
}) {
  return (
    <div
      className={`flex min-w-0 flex-col gap-1 rounded-lg border border-borde bg-superficie p-4 ${claseExtra}`}
    >
      <dt className="text-cuerpo-pequeno text-texto-suave">{etiqueta}</dt>
      <dd className="break-words text-titulo font-bold text-texto tabular-nums">{valor}</dd>
    </div>
  );
}

export function ResumenFacturasPorCobrar({ pagina }: { pagina: PaginaFacturasPorCobrar }) {
  return (
    <dl
      aria-label="Resumen de facturas por cobrar"
      className="grid grid-cols-2 gap-3 @3xl:grid-cols-3"
    >
      <Metrica etiqueta="Facturas pendientes" valor={String(pagina.total)} />
      <Metrica etiqueta="Total por cobrar" valor={formatearPesos(pagina.resumen.totalPorCobrar)} />
      <Metrica
        etiqueta="Antigüedad promedio"
        valor={describirAntiguedad(pagina.resumen.antiguedadPromedioDias)}
        claseExtra="col-span-2 @3xl:col-span-1"
      />
    </dl>
  );
}

export function ResumenFacturasCompletadas({ pagina }: { pagina: PaginaFacturasCompletadas }) {
  return (
    <dl
      aria-label="Resumen de facturas completadas"
      className="grid grid-cols-2 gap-3 @3xl:grid-cols-3"
    >
      <Metrica etiqueta="Facturas completadas" valor={String(pagina.total)} />
      <Metrica etiqueta="Total abonado" valor={formatearPesos(pagina.resumen.totalAbonado)} />
    </dl>
  );
}
