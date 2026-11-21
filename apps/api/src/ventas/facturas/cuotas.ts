import {
  NUMERO_MAXIMO_CUOTAS,
  PERIODICIDADES_CUOTAS,
  type PeriodicidadCuotas,
} from '@almacenity/tipos';
import { fechaEnZona, finDelDia, sumarDias } from '../../comun/fechas/zona-horaria';
import { Prisma } from '../../generated/prisma/client';

const DIAS_QUINCENA = 15;
const PATRON_FECHA = /^(\d{4})-(\d{2})-(\d{2})$/;

export const MENSAJES_CUOTAS = {
  periodicidad: 'La periodicidad de las cuotas debe ser quincenal o mensual',
  numeroCuotas: `El número de cuotas debe ser un entero entre 1 y ${NUMERO_MAXIMO_CUOTAS}`,
  fechaInicio: 'La fecha de inicio de las cuotas debe ser una fecha válida con formato AAAA-MM-DD',
  instante: 'La fecha de inicio de las cuotas debe ser un instante válido',
  total: 'El total debe ser un valor no negativo con máximo 2 decimales',
};

export interface PlanCuotas {
  periodicidad: PeriodicidadCuotas;
  numeroCuotas: number;
  fechaInicio: string;
}

export interface CuotaCalculada {
  numero: number;
  fecha: string;
  vencimiento: Date;
  monto: Prisma.Decimal;
}

function diasDelMes(anio: number, mes: number): number {
  return new Date(Date.UTC(anio, mes, 0)).getUTCDate();
}

function partesDeFecha(fecha: string): [number, number, number] {
  const coincidencia = PATRON_FECHA.exec(fecha);
  if (!coincidencia) {
    throw new Error(MENSAJES_CUOTAS.fechaInicio);
  }
  const anio = Number(coincidencia[1]);
  const mes = Number(coincidencia[2]);
  const dia = Number(coincidencia[3]);
  if (mes < 1 || mes > 12 || dia < 1 || dia > diasDelMes(anio, mes)) {
    throw new Error(MENSAJES_CUOTAS.fechaInicio);
  }
  return [anio, mes, dia];
}

function formatearFecha(anio: number, mes: number, dia: number): string {
  return [
    String(anio).padStart(4, '0'),
    String(mes).padStart(2, '0'),
    String(dia).padStart(2, '0'),
  ].join('-');
}

function validarNumeroCuotas(numeroCuotas: number): void {
  if (!Number.isInteger(numeroCuotas) || numeroCuotas < 1 || numeroCuotas > NUMERO_MAXIMO_CUOTAS) {
    throw new Error(MENSAJES_CUOTAS.numeroCuotas);
  }
}

function validarPeriodicidad(periodicidad: string): void {
  if (!(PERIODICIDADES_CUOTAS as readonly string[]).includes(periodicidad)) {
    throw new Error(MENSAJES_CUOTAS.periodicidad);
  }
}

export function fechaInicioDeCuotas(instante: Date): string {
  if (Number.isNaN(instante.getTime())) {
    throw new Error(MENSAJES_CUOTAS.instante);
  }
  return fechaEnZona(instante);
}

export function fechasDeCuotas(plan: PlanCuotas): string[] {
  validarPeriodicidad(plan.periodicidad);
  validarNumeroCuotas(plan.numeroCuotas);
  const [anio, mes, dia] = partesDeFecha(plan.fechaInicio);
  const fechas: string[] = [];
  for (let indice = 0; indice < plan.numeroCuotas; indice += 1) {
    if (plan.periodicidad === 'quincenal') {
      fechas.push(sumarDias(plan.fechaInicio, DIAS_QUINCENA * indice));
    } else {
      const meses = mes - 1 + indice;
      const anioCuota = anio + Math.floor(meses / 12);
      const mesCuota = (meses % 12) + 1;
      fechas.push(
        formatearFecha(anioCuota, mesCuota, Math.min(dia, diasDelMes(anioCuota, mesCuota))),
      );
    }
  }
  return fechas;
}

export function montosDeCuotas(total: Prisma.Decimal, numeroCuotas: number): Prisma.Decimal[] {
  validarNumeroCuotas(numeroCuotas);
  if (!total.isFinite() || total.isNegative() || total.decimalPlaces() > 2) {
    throw new Error(MENSAJES_CUOTAS.total);
  }
  const centavos = total.times(100);
  const base = centavos.dividedToIntegerBy(numeroCuotas);
  const ultima = centavos.minus(base.times(numeroCuotas - 1));
  const montos: Prisma.Decimal[] = [];
  for (let indice = 0; indice < numeroCuotas - 1; indice += 1) {
    montos.push(base.dividedBy(100));
  }
  montos.push(ultima.dividedBy(100));
  return montos;
}

export function calcularCuotas(plan: PlanCuotas, total: Prisma.Decimal): CuotaCalculada[] {
  const fechas = fechasDeCuotas(plan);
  const montos = montosDeCuotas(total, plan.numeroCuotas);
  return fechas.map(function (fecha, indice) {
    return { numero: indice + 1, fecha, vencimiento: finDelDia(fecha), monto: montos[indice] };
  });
}

export type EstadoCuota =
  'pagada' | 'cubierta' | 'en_verificacion' | 'vencida' | 'parcial' | 'pendiente';

export interface CuotaPersistida {
  numero: number;
  fecha: Date;
  vencimiento: Date;
  monto: Prisma.Decimal;
}

export interface MovimientosDeCuotas {
  pagosConfirmados: Prisma.Decimal[];
  creditosAprobados: Prisma.Decimal[];
  transferenciasPendientes: Prisma.Decimal[];
}

export interface EstadoDeCuota {
  numero: number;
  fecha: Date;
  vencimiento: Date;
  monto: Prisma.Decimal;
  pagado: Prisma.Decimal;
  credito: Prisma.Decimal;
  enVerificacion: Prisma.Decimal;
  saldo: Prisma.Decimal;
  porCobrar: Prisma.Decimal;
  vencida: boolean;
  estado: EstadoCuota;
}

export interface CuotaDeReferencia {
  numero: number;
  porCobrar: Prisma.Decimal;
  saldo: Prisma.Decimal;
}

export interface EstadoDeCuotas {
  cuotas: EstadoDeCuota[];
  referencia: CuotaDeReferencia | null;
  sobrante: {
    pagado: Prisma.Decimal;
    credito: Prisma.Decimal;
    enVerificacion: Prisma.Decimal;
  };
}

function sumar(montos: Prisma.Decimal[]): Prisma.Decimal {
  return montos.reduce(function (suma, monto) {
    return suma.plus(monto);
  }, new Prisma.Decimal(0));
}

function estadoDe(
  pagado: Prisma.Decimal,
  credito: Prisma.Decimal,
  enVerificacion: Prisma.Decimal,
  saldo: Prisma.Decimal,
  porCobrar: Prisma.Decimal,
  vencida: boolean,
): EstadoCuota {
  if (saldo.isZero()) {
    return credito.isZero() ? 'pagada' : 'cubierta';
  }
  if (porCobrar.isZero()) {
    return 'en_verificacion';
  }
  if (vencida) {
    return 'vencida';
  }
  if (pagado.plus(credito).plus(enVerificacion).greaterThan(0)) {
    return 'parcial';
  }
  return 'pendiente';
}

export function calcularEstadoDeCuotas(
  cuotas: CuotaPersistida[],
  movimientos: MovimientosDeCuotas,
  instante: Date,
): EstadoDeCuotas {
  let pagos = sumar(movimientos.pagosConfirmados);
  let creditos = sumar(movimientos.creditosAprobados);
  let reservas = sumar(movimientos.transferenciasPendientes);
  const ordenadas = [...cuotas].sort(function (a, b) {
    return a.numero - b.numero;
  });
  const estados = ordenadas.map(function (cuota) {
    const pagado = Prisma.Decimal.min(pagos, cuota.monto);
    pagos = pagos.minus(pagado);
    const credito = Prisma.Decimal.min(creditos, cuota.monto.minus(pagado));
    creditos = creditos.minus(credito);
    const saldo = cuota.monto.minus(pagado).minus(credito);
    const enVerificacion = Prisma.Decimal.min(reservas, saldo);
    reservas = reservas.minus(enVerificacion);
    const porCobrar = saldo.minus(enVerificacion);
    const vencida = porCobrar.greaterThan(0) && instante.getTime() > cuota.vencimiento.getTime();
    return {
      numero: cuota.numero,
      fecha: cuota.fecha,
      vencimiento: cuota.vencimiento,
      monto: cuota.monto,
      pagado,
      credito,
      enVerificacion,
      saldo,
      porCobrar,
      vencida,
      estado: estadoDe(pagado, credito, enVerificacion, saldo, porCobrar, vencida),
    };
  });
  const primera = estados.find(function (cuota) {
    return cuota.porCobrar.greaterThan(0);
  });
  return {
    cuotas: estados,
    referencia: primera
      ? { numero: primera.numero, porCobrar: primera.porCobrar, saldo: primera.saldo }
      : null,
    sobrante: { pagado: pagos, credito: creditos, enVerificacion: reservas },
  };
}
