import { Heading } from '@astryxdesign/core/Heading';
import { useQuery } from '@tanstack/react-query';
import type { AvisoSuscripcionPanel } from '@almacenity/tipos';
import { Aviso } from './Aviso';
import { obtenerAvisoSuscripcion } from '../api/suscripcion';
import { formatearDia } from '../paginas/reportes/formato';
import { useSesion } from '../sesion/useSesion';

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
    <Aviso
      role="status"
      aria-labelledby="titulo-aviso-suscripcion"
      variante="advertencia"
      className="mb-4 md:mb-6 print:hidden"
    >
      <div className="flex min-w-0 flex-col gap-1">
        <Heading
          level={2}
          id="titulo-aviso-suscripcion"
          className="text-cuerpo-destacado font-semibold"
        >
          {TITULOS[aviso.tipo]}
        </Heading>
        <p className="text-cuerpo">{explicar(aviso)}</p>
      </div>
    </Aviso>
  );
}
