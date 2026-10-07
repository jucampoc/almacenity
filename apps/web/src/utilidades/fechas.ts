export const ZONA_HORARIA = 'America/Bogota';

const FORMATO_DIA = new Intl.DateTimeFormat('en-CA', {
  timeZone: ZONA_HORARIA,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

const FORMATO_HORA = new Intl.DateTimeFormat('en-GB', {
  timeZone: ZONA_HORARIA,
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
});

const FORMATO_FECHA = new Intl.DateTimeFormat('es-CO', {
  dateStyle: 'medium',
  timeZone: ZONA_HORARIA,
});

const FORMATO_FECHA_HORA = new Intl.DateTimeFormat('es-CO', {
  dateStyle: 'medium',
  timeStyle: 'short',
  timeZone: ZONA_HORARIA,
});

const FORMATO_FECHA_LARGA = new Intl.DateTimeFormat('es-CO', {
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  timeZone: ZONA_HORARIA,
});

export function fechaEnZona(fecha: string | Date): string {
  const partes: Record<string, string> = {};
  for (const parte of FORMATO_DIA.formatToParts(new Date(fecha))) {
    partes[parte.type] = parte.value;
  }
  return `${partes.year}-${partes.month}-${partes.day}`;
}

export function hoyEnZona(): string {
  return fechaEnZona(new Date());
}

export function iniciaAMedianoche(fecha: string | Date): boolean {
  const instante = new Date(fecha);
  return instante.getUTCMilliseconds() === 0 && FORMATO_HORA.format(instante) === '00:00:00';
}

export function formatearFecha(fecha: string | Date): string {
  return FORMATO_FECHA.format(new Date(fecha));
}

export function formatearFechaHora(fecha: string | Date): string {
  return FORMATO_FECHA_HORA.format(new Date(fecha));
}

export function formatearFechaLarga(fecha: string | Date): string {
  return FORMATO_FECHA_LARGA.format(new Date(fecha));
}
