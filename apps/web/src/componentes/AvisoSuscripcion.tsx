import { useQuery } from '@tanstack/react-query';
import { TriangleAlert } from 'lucide-react';
import type { AvisoSuscripcionPanel } from '@almacenity/tipos';
import { obtenerAvisoSuscripcion } from '../api/suscripcion';
import { formatearDia } from '../paginas/reportes/formato';
import { useSesion } from '../sesion/useSesion';
import { TAMANO_ICONO } from './iconos';

const TITULOS: Record<AvisoSuscripcionPanel['tipo'], string> = {
  vencimiento: 'Hoy vence tu suscripción a Almacenity',
  inicio_gracia: 'Tu suscripción a Almacenity está vencida',
  fin_gracia: 'Se acaba el plazo para pagar tu suscripción a Almacenity',
  suspension: 'El servicio se suspendió por falta de pago',
};

function explicar({ tipo, periodoDesde, graciaHasta }: AvisoSuscripcionPanel): string {
  if (tipo === 'suspension') {
    return `No se registró el pago del periodo que empezó el ${formatearDia(periodoDesde)}. El servicio se reactiva al registrar un pago que ponga la suscripción al día.`;
  }
  return `Falta el pago del periodo que empieza el ${formatearDia(periodoDesde)}. El plazo es hasta el ${formatearDia(graciaHasta)}; después, el servicio se suspende.`;
}

export function AvisoSuscripcion() {
  const { usuario } = useSesion();
  const { data } = useQuery({
    queryKey: ['aviso-suscripcion', usuario?.id],
    queryFn: obtenerAvisoSuscripcion,
    enabled: usuario?.clase === 'dueno',
  });
  const aviso = data?.aviso;
  if (!aviso) {
    return null;
  }
  return (
    <section
      role="status"
      aria-labelledby="titulo-aviso-suscripcion"
      className="mb-4 flex items-start gap-3 rounded-lg bg-advertencia-suave p-4 text-advertencia-texto md:mb-6 print:hidden"
    >
      <TriangleAlert size={TAMANO_ICONO.nav} className="mt-0.5 shrink-0" aria-hidden="true" />
      <div className="flex min-w-0 flex-col gap-1">
        <h2 id="titulo-aviso-suscripcion" className="text-cuerpo-destacado font-semibold">
          {TITULOS[aviso.tipo]}
        </h2>
        <p className="text-cuerpo">{explicar(aviso)}</p>
      </div>
    </section>
  );
}
