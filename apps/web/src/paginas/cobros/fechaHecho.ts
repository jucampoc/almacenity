import { ZONA_HORARIA } from '../../utilidades/fechas';

const DESFASE_BOGOTA = '-05:00';
const PATRON_CAMPO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;
const TOLERANCIA_FUTURA_MS = 60_000;

const FORMATO_CAMPO = new Intl.DateTimeFormat('en-CA', {
  timeZone: ZONA_HORARIA,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

export const MENSAJE_FECHA_OBLIGATORIA = 'Indica la fecha y hora del hecho';
export const MENSAJE_FECHA_FUTURA = 'La fecha del hecho no puede ser futura';
export const MENSAJE_FECHA_ANTERIOR = 'La fecha del hecho no puede ser anterior a la anulación';

export function valorCampoFechaHora(fecha: Date): string {
  const partes: Record<string, string> = {};
  for (const parte of FORMATO_CAMPO.formatToParts(fecha)) {
    partes[parte.type] = parte.value;
  }
  return `${partes.year}-${partes.month}-${partes.day}T${partes.hour}:${partes.minute}`;
}

function diasDelMes(anio: number, mes: number): number {
  return new Date(Date.UTC(anio, mes, 0)).getUTCDate();
}

function existeFechaHora(valor: string): boolean {
  const [anio, mes, dia, hora, minuto] = valor.split(/[-T:]/).map(Number);
  return (
    mes >= 1 &&
    mes <= 12 &&
    dia >= 1 &&
    dia <= diasDelMes(anio, mes) &&
    hora >= 0 &&
    hora <= 23 &&
    minuto >= 0 &&
    minuto <= 59
  );
}

export function instanteDeCampo(valor: string, ahora: Date): string | null {
  if (!PATRON_CAMPO.test(valor) || !existeFechaHora(valor)) {
    return null;
  }
  if (valor === valorCampoFechaHora(ahora)) {
    return ahora.toISOString();
  }
  const instante = new Date(`${valor}:00${DESFASE_BOGOTA}`);
  return Number.isNaN(instante.getTime()) ? null : instante.toISOString();
}

export function errorFechaHecho(valor: string, abiertaEn: string, ahora: Date): string | null {
  const instante = instanteDeCampo(valor, ahora);
  if (instante === null) {
    return MENSAJE_FECHA_OBLIGATORIA;
  }
  const milisegundos = new Date(instante).getTime();
  if (milisegundos > ahora.getTime() + TOLERANCIA_FUTURA_MS) {
    return MENSAJE_FECHA_FUTURA;
  }
  if (milisegundos < new Date(abiertaEn).getTime()) {
    return MENSAJE_FECHA_ANTERIOR;
  }
  return null;
}
