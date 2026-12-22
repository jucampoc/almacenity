import { MESES_DE_DESCUENTO_ANUAL, MESES_DEL_ANIO, type PlanComercial } from './planes';

export const MODALIDADES = ['mensual', 'anual'] as const;

export type Modalidad = (typeof MODALIDADES)[number];

export const ETIQUETAS_MODALIDAD: Record<Modalidad, string> = {
  mensual: 'Mensual',
  anual: 'Anual',
};

export const MESES_PAGADOS_ANUAL = MESES_DEL_ANIO - MESES_DE_DESCUENTO_ANUAL;
export const PORCENTAJE_DESCUENTO_ANUAL = (MESES_DE_DESCUENTO_ANUAL / MESES_DEL_ANIO) * 100;

export interface CuentasDelPlan {
  doceMensualidades: number;
  descuentoAnual: number;
  totalAnual: number;
  equivalenteMensual: number;
}

export function calcularCobros({ precioMensual }: PlanComercial): CuentasDelPlan {
  const totalAnual = precioMensual * MESES_PAGADOS_ANUAL;
  return {
    doceMensualidades: precioMensual * MESES_DEL_ANIO,
    descuentoAnual: precioMensual * MESES_DE_DESCUENTO_ANUAL,
    totalAnual,
    equivalenteMensual: Math.round(totalAnual / MESES_DEL_ANIO),
  };
}
