export const ZONA_HORARIA = 'America/Bogota';

const PARTES_FECHA = new Intl.DateTimeFormat('en-CA', {
  timeZone: ZONA_HORARIA,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
});

const FECHA_LARGA = new Intl.DateTimeFormat('es-CO', {
  timeZone: ZONA_HORARIA,
  day: 'numeric',
  month: 'long',
  year: 'numeric',
});

function partesEnZona(instante: Date): Record<string, number> {
  const partes: Record<string, number> = {};
  for (const parte of PARTES_FECHA.formatToParts(instante)) {
    if (parte.type !== 'literal') {
      partes[parte.type] = Number(parte.value);
    }
  }
  return partes;
}

function desfaseEnZona(instante: Date): number {
  const partes = partesEnZona(instante);
  const relojComoUtc = Date.UTC(
    partes.year,
    partes.month - 1,
    partes.day,
    partes.hour,
    partes.minute,
    partes.second,
  );
  return relojComoUtc - Math.floor(instante.getTime() / 1000) * 1000;
}

export function fechaEnZona(instante: Date): string {
  const partes = partesEnZona(instante);
  return [
    String(partes.year).padStart(4, '0'),
    String(partes.month).padStart(2, '0'),
    String(partes.day).padStart(2, '0'),
  ].join('-');
}

export function inicioDelDia(fecha: string): Date {
  const [anio, mes, dia] = fecha.split('-').map(Number);
  const medianocheUtc = Date.UTC(anio, mes - 1, dia);
  const primerIntento = medianocheUtc - desfaseEnZona(new Date(medianocheUtc));
  const segundoDesfase = desfaseEnZona(new Date(primerIntento));
  return new Date(medianocheUtc - segundoDesfase);
}

export function inicioDeHoy(ahora: Date): Date {
  return inicioDelDia(fechaEnZona(ahora));
}

export function formatearFechaLarga(instante: Date): string {
  return FECHA_LARGA.format(instante);
}

export function sumarDias(fecha: string, dias: number): string {
  const [anio, mes, dia] = fecha.split('-').map(Number);
  return new Date(Date.UTC(anio, mes - 1, dia + dias)).toISOString().slice(0, 10);
}

export function diaSiguiente(fecha: string): string {
  return sumarDias(fecha, 1);
}

export function finDelDia(fecha: string): Date {
  return new Date(inicioDelDia(diaSiguiente(fecha)).getTime() - 1);
}

export function diasEntre(desde: string, hasta: string): number {
  const [anioDesde, mesDesde, diaDesde] = desde.split('-').map(Number);
  const [anioHasta, mesHasta, diaHasta] = hasta.split('-').map(Number);
  return Math.round(
    (Date.UTC(anioHasta, mesHasta - 1, diaHasta) - Date.UTC(anioDesde, mesDesde - 1, diaDesde)) /
      86_400_000,
  );
}
