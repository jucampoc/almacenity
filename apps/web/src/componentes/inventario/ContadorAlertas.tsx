import { useQuery } from '@tanstack/react-query';
import { clavesInventario, obtenerResumenAlertas } from '../../api/inventario';

const INTERVALO_RESUMEN_MS = 60_000;
const MAXIMO_VISIBLE = 99;

export function ContadorAlertas() {
  const consulta = useQuery({
    queryKey: clavesInventario.resumenAlertas,
    queryFn: obtenerResumenAlertas,
    refetchInterval: INTERVALO_RESUMEN_MS,
    refetchOnWindowFocus: true,
  });
  const total = consulta.data?.total ?? 0;
  if (total === 0) {
    return null;
  }
  return (
    <>
      <span
        aria-hidden="true"
        className="inline-flex h-[22px] min-w-[22px] items-center justify-center rounded-full bg-peligro px-1.5 text-etiqueta font-bold text-on-peligro tabular-nums"
      >
        {total > MAXIMO_VISIBLE ? `${MAXIMO_VISIBLE}+` : total}
      </span>
      <span className="sr-only">{`, ${total} ${total === 1 ? 'alerta' : 'alertas'} de stock`}</span>
    </>
  );
}
