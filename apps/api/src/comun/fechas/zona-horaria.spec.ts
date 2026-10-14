import {
  diasEntre,
  finDelDia,
  sumarDias,
  diaSiguiente,
  fechaEnZona,
  formatearFechaLarga,
  inicioDeHoy,
  inicioDelDia,
  ZONA_HORARIA,
} from './zona-horaria';

describe('zona horaria', function () {
  it('usa la zona de Colombia', function () {
    expect(ZONA_HORARIA).toBe('America/Bogota');
  });

  it('inicioDelDia da las 00:00 de ese día en Bogotá', function () {
    expect(inicioDelDia('2026-10-14').toISOString()).toBe('2026-10-14T05:00:00.000Z');
    expect(inicioDelDia('2024-02-29').toISOString()).toBe('2024-02-29T05:00:00.000Z');
    expect(inicioDelDia('2027-01-01').toISOString()).toBe('2027-01-01T05:00:00.000Z');
  });

  it('cerca de la medianoche UTC la fecha local sigue siendo el día anterior', function () {
    const instante = new Date('2026-10-07T00:30:00.000Z');

    expect(fechaEnZona(instante)).toBe('2026-10-06');
    expect(inicioDeHoy(instante).toISOString()).toBe('2026-10-06T05:00:00.000Z');
  });

  it('cambia de día justo a las 05:00 UTC', function () {
    expect(fechaEnZona(new Date('2026-10-07T04:59:59.999Z'))).toBe('2026-10-06');
    expect(fechaEnZona(new Date('2026-10-07T05:00:00.000Z'))).toBe('2026-10-07');
    expect(inicioDeHoy(new Date('2026-10-07T05:00:00.000Z')).toISOString()).toBe(
      '2026-10-07T05:00:00.000Z',
    );
  });

  it('el 31 de diciembre a las 23:59 UTC sigue siendo ese día en Bogotá', function () {
    const instante = new Date('2026-12-31T23:59:00.000Z');

    expect(fechaEnZona(instante)).toBe('2026-12-31');
    expect(inicioDeHoy(instante).toISOString()).toBe('2026-12-31T05:00:00.000Z');
  });

  it('formatea la fecha larga en español en la zona', function () {
    expect(formatearFechaLarga(new Date('2026-10-14T05:00:00.000Z'))).toBe('14 de octubre de 2026');
  });

  it.each([
    ['2026-10-06', '2026-10-07'],
    ['2026-10-31', '2026-11-01'],
    ['2026-12-31', '2027-01-01'],
    ['2028-02-28', '2028-02-29'],
    ['2027-02-28', '2027-03-01'],
  ])('diaSiguiente de %s es %s', function (fecha: string, esperado: string) {
    expect(diaSiguiente(fecha)).toBe(esperado);
  });
});

describe('sumarDias, finDelDia y diasEntre', function () {
  it.each([
    ['2026-10-14', 30, '2026-11-13'],
    ['2026-12-31', 1, '2027-01-01'],
    ['2028-02-28', 1, '2028-02-29'],
    ['2026-10-14', 365, '2027-10-14'],
  ])('sumarDias(%s, %i) es %s', function (fecha: string, dias: number, esperado: string) {
    expect(sumarDias(fecha, dias)).toBe(esperado);
    expect(diasEntre(fecha, esperado)).toBe(dias);
  });

  it('finDelDia es el último milisegundo del día en Bogotá', function () {
    expect(finDelDia('2026-11-13').toISOString()).toBe('2026-11-14T04:59:59.999Z');
  });
});
