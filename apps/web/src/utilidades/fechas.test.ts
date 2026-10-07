import {
  fechaEnZona,
  formatearFecha,
  formatearFechaHora,
  formatearFechaLarga,
  hoyEnZona,
  iniciaAMedianoche,
} from './fechas';

function normalizarEspacios(texto: string): string {
  return texto.replace(/\s/g, ' ');
}

describe('fechas en America/Bogota', function () {
  afterEach(function () {
    vi.useRealTimers();
  });

  it('hoyEnZona da el día de Bogotá aunque en UTC ya sea el día siguiente', function () {
    vi.useFakeTimers({ now: new Date('2026-10-07T04:45:00.000Z') });

    expect(hoyEnZona()).toBe('2026-10-06');
  });

  it('hoyEnZona cambia de día a las 05:00 UTC', function () {
    vi.useFakeTimers({ now: new Date('2026-10-07T05:00:00.000Z') });

    expect(hoyEnZona()).toBe('2026-10-07');
  });

  it('fechaEnZona convierte un instante ISO', function () {
    expect(fechaEnZona('2026-12-31T23:59:00.000Z')).toBe('2026-12-31');
    expect(fechaEnZona('2027-01-01T04:59:59.999Z')).toBe('2026-12-31');
  });

  it('formatearFecha conserva el formato de antes y usa la zona de Bogotá', function () {
    expect(normalizarEspacios(formatearFecha('2026-10-06T17:00:00.000Z'))).toBe('6/10/2026');
    expect(normalizarEspacios(formatearFecha('2026-10-07T03:00:00.000Z'))).toBe('6/10/2026');
  });

  it('formatearFechaHora muestra la hora de Bogotá cerca de la medianoche UTC', function () {
    expect(normalizarEspacios(formatearFechaHora('2026-10-07T04:45:00.000Z'))).toBe(
      '6/10/2026, 11:45 p. m.',
    );
  });

  it('formatearFechaLarga escribe el mes en español', function () {
    expect(formatearFechaLarga('2026-10-13T05:00:00.000Z')).toBe('13 de octubre de 2026');
  });

  it('iniciaAMedianoche reconoce las 00:00 de Bogotá', function () {
    expect(iniciaAMedianoche('2026-10-13T05:00:00.000Z')).toBe(true);
    expect(iniciaAMedianoche('2026-10-13T00:00:00.000Z')).toBe(false);
    expect(iniciaAMedianoche('2026-10-07T04:45:14.796Z')).toBe(false);
    expect(iniciaAMedianoche('2026-10-13T05:00:00.001Z')).toBe(false);
  });
});
