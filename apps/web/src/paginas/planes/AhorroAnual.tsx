import { Aviso } from '../../componentes/Aviso';
import { formatearPesos } from '../../utilidades/formato';
import { formatearPorcentaje } from '../../utilidades/porcentajes';
import { calcularCobros } from './calculos';
import { MESES_DEL_ANIO, type PlanComercial } from './planes';

export function AhorroAnual({ plan }: { plan: PlanComercial }) {
  const { doceMensualidades, ahorroAnual, porcentajeAhorro } = calcularCobros(plan);
  return (
    <div className="flex flex-col gap-5">
      <Aviso variante="exito">
        <p className="text-titulo tabular-nums">Ahorras {formatearPesos(ahorroAnual)} al año</p>
        <p className="text-cuerpo font-medium">
          {formatearPorcentaje(porcentajeAhorro)} menos que pagar mes a mes.
        </p>
      </Aviso>
      <ul className="flex flex-col gap-4">
        <li className="flex flex-col gap-2">
          <p className="flex items-baseline justify-between gap-4 text-cuerpo text-texto-suave">
            <span>
              {MESES_DEL_ANIO} mensualidades de {formatearPesos(plan.precioMensual)}:
            </span>{' '}
            <span className="shrink-0 tabular-nums">{formatearPesos(doceMensualidades)}</span>
          </p>
          <div aria-hidden="true" className="h-3 rounded-sm bg-borde-interactivo" />
        </li>
        <li className="flex flex-col gap-2">
          <p className="flex items-baseline justify-between gap-4 text-cuerpo-destacado font-semibold text-texto">
            <span>Total del año, por adelantado:</span>{' '}
            <span className="shrink-0 tabular-nums">{formatearPesos(plan.precioAnual)}</span>
          </p>
          <div aria-hidden="true" className="flex h-3 gap-1">
            <span
              className="rounded-sm bg-primario"
              style={{ width: `${100 - porcentajeAhorro}%` }}
            />
            <span className="flex-1 rounded-sm border-2 border-dashed border-exito bg-exito-suave" />
          </div>
        </li>
      </ul>
    </div>
  );
}
