import { ImagePlus, Tag, Users, type LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { Etiqueta } from '../../componentes/Etiqueta';
import { CLASES_BOTON_PRINCIPAL } from '../../componentes/formulario/estilos';
import { TAMANO_ICONO } from '../../componentes/iconos';
import { formatearPesos } from '../../utilidades/formato';
import { formatearPorcentaje } from '../../utilidades/porcentajes';
import { calcularCobros, type Modalidad } from './calculos';
import {
  ALMACENAMIENTO_EXIGIDO,
  MESES_DEL_ANIO,
  TRATAMIENTO_IMPUESTOS,
  type PlanComercial,
} from './planes';

const FORMATO_CANTIDAD = new Intl.NumberFormat('es-CO');

interface PropiedadesRenglon {
  concepto: string;
  monto: number;
  total?: boolean;
}

function Renglon({ concepto, monto, total = false }: PropiedadesRenglon) {
  return (
    <div
      className={`flex items-baseline justify-between gap-4 ${total ? 'border-t border-borde pt-2 text-cuerpo-destacado font-semibold text-texto' : 'text-cuerpo text-texto-suave'}`}
    >
      <dt>{concepto}</dt>
      <dd className="shrink-0 tabular-nums">{formatearPesos(monto)}</dd>
    </div>
  );
}

function ReciboMensual({ plan }: { plan: PlanComercial }) {
  return (
    <dl className="flex flex-col gap-2">
      <Renglon
        concepto={`Si lo usas ${MESES_DEL_ANIO} meses`}
        monto={calcularCobros(plan).doceMensualidades}
      />
      <Renglon concepto="Cobro de cada mes" monto={plan.precioMensual} total />
    </dl>
  );
}

function ReciboAnual({ plan }: { plan: PlanComercial }) {
  const { doceMensualidades, ahorroAnual, porcentajeAhorro } = calcularCobros(plan);
  return (
    <dl className="flex flex-col gap-2">
      <Renglon
        concepto={`${MESES_DEL_ANIO} mensualidades de ${formatearPesos(plan.precioMensual)}`}
        monto={doceMensualidades}
      />
      <Renglon
        concepto={`Ahorro al año (${formatearPorcentaje(porcentajeAhorro)})`}
        monto={-ahorroAnual}
      />
      <Renglon concepto="Cobro único por adelantado" monto={plan.precioAnual} total />
    </dl>
  );
}

interface PropiedadesLimite {
  icono: LucideIcon;
  children: ReactNode;
}

function Limite({ icono: Icono, children }: PropiedadesLimite) {
  return (
    <li className="flex gap-3 text-cuerpo text-texto">
      <Icono size={TAMANO_ICONO.nav} aria-hidden="true" className="shrink-0 text-texto-primario" />
      <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">{children}</span>
    </li>
  );
}

interface PropiedadesTarjetaPlan {
  plan: PlanComercial;
  modalidad: Modalidad;
  alSolicitar: () => void;
}

export function TarjetaPlan({ plan, modalidad, alSolicitar }: PropiedadesTarjetaPlan) {
  const esAnual = modalidad === 'anual';
  const valorMensual = esAnual ? calcularCobros(plan).equivalenteMensual : plan.precioMensual;
  return (
    <li
      data-entrada
      className="flex flex-col gap-6 rounded-lg border border-borde bg-superficie p-5 lg:p-8"
    >
      <div className="flex flex-col gap-2">
        <h3 className="text-titulo text-texto">{plan.nombre}</h3>
        <p className="text-cuerpo text-texto-suave">{plan.paraQuien}</p>
      </div>
      <div data-cobro className="flex flex-col gap-5">
        <div>
          <p className="flex flex-wrap items-baseline gap-x-2">
            <span className="text-portada text-primario-presionado tabular-nums">
              {formatearPesos(valorMensual)}
            </span>
            <span className="text-cuerpo-destacado text-texto">
              {esAnual ? 'por mes, equivalente' : 'al mes'}
            </span>
          </p>
          {esAnual && (
            <p className="text-cuerpo-destacado font-semibold text-texto">
              Se paga en un solo cobro anual de {formatearPesos(plan.precioAnual)}, por adelantado.
            </p>
          )}
          <p className="text-cuerpo text-texto-suave">{TRATAMIENTO_IMPUESTOS}</p>
        </div>
        <div className="border-y-2 border-dashed border-borde py-4">
          {esAnual ? <ReciboAnual plan={plan} /> : <ReciboMensual plan={plan} />}
        </div>
      </div>
      <ul className="flex flex-col gap-3">
        <Limite icono={Users}>
          Hasta {FORMATO_CANTIDAD.format(plan.cuentasPersonal)} cuentas activas del personal
        </Limite>
        <Limite icono={Tag}>
          Hasta {FORMATO_CANTIDAD.format(plan.productosActivos)} productos activos
        </Limite>
        <Limite icono={ImagePlus}>
          {FORMATO_CANTIDAD.format(plan.almacenamientoGb)} GB para las fotos de la empresa
          {!ALMACENAMIENTO_EXIGIDO && <Etiqueta variante="neutra">En propuesta</Etiqueta>}
        </Limite>
      </ul>
      <a href="#solicitar" onClick={alSolicitar} className={`${CLASES_BOTON_PRINCIPAL} mt-auto`}>
        Pedir información del plan {plan.nombre}
      </a>
    </li>
  );
}
