import { MESES_DEL_ANIO, PLANES, type PlanComercial } from './planes';

export const MODALIDADES = ['mensual', 'anual'] as const;

export type Modalidad = (typeof MODALIDADES)[number];

export const ETIQUETAS_MODALIDAD: Record<Modalidad, string> = {
  mensual: 'Mensual',
  anual: 'Anual',
};

interface CobrosDelPlan {
  doceMensualidades: number;
  ahorroAnual: number;
  porcentajeAhorro: number;
  equivalenteMensual: number;
}

export function calcularCobros({ precioMensual, precioAnual }: PlanComercial): CobrosDelPlan {
  const doceMensualidades = precioMensual * MESES_DEL_ANIO;
  const ahorroAnual = doceMensualidades - precioAnual;
  return {
    doceMensualidades,
    ahorroAnual,
    porcentajeAhorro: (ahorroAnual / doceMensualidades) * 100,
    equivalenteMensual: Math.round(precioAnual / MESES_DEL_ANIO),
  };
}

export const PORCENTAJE_AHORRO_MAXIMO = Math.max(
  ...PLANES.map(function (plan) {
    return calcularCobros(plan).porcentajeAhorro;
  }),
);
