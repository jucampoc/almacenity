import { BadRequestException } from '@nestjs/common';
import { codificarCursor, decodificarCursor, paginar, rangoFechas } from './historial';

function fila(id: number, fecha: string) {
  return { id, fecha: new Date(fecha) };
}

describe('cursor del historial', function () {
  it('codifica en base64url y decodifica la misma fecha e id', function () {
    const posicion = { fecha: new Date('2026-10-07T05:16:28.737Z'), id: 12 };

    const cursor = codificarCursor(posicion);

    expect(cursor).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(Buffer.from(cursor, 'base64url').toString('utf8')).toBe('2026-10-07T05:16:28.737Z|12');
    expect(decodificarCursor(cursor)).toEqual(posicion);
  });

  it.each([
    ['texto que no es base64', 'no-es-un-cursor!!'],
    ['sin id', Buffer.from('2026-10-07T05:16:28.737Z').toString('base64url')],
    ['id cero', Buffer.from('2026-10-07T05:16:28.737Z|0').toString('base64url')],
    ['id negativo', Buffer.from('2026-10-07T05:16:28.737Z|-3').toString('base64url')],
    ['fecha imposible', Buffer.from('2026-02-30T05:16:28.737Z|3').toString('base64url')],
    ['fecha sin milisegundos', Buffer.from('2026-10-07T05:16:28Z|3').toString('base64url')],
    ['vacío', ''],
  ])('rechaza un cursor %s', function (_caso: string, cursor: string) {
    expect(function () {
      decodificarCursor(cursor);
    }).toThrow(new BadRequestException('El cursor no es válido'));
  });
});

describe('paginar', function () {
  const filas = [
    fila(5, '2026-10-07T10:00:00.000Z'),
    fila(4, '2026-10-07T09:00:00.000Z'),
    fila(3, '2026-10-07T09:00:00.000Z'),
  ];

  it('con limite + 1 filas devuelve limite y el cursor del último incluido', function () {
    const resultado = paginar(filas, 2);

    expect(
      resultado.pagina.map(function (item) {
        return item.id;
      }),
    ).toEqual([5, 4]);
    expect(decodificarCursor(resultado.siguienteCursor as string)).toEqual({
      fecha: new Date('2026-10-07T09:00:00.000Z'),
      id: 4,
    });
  });

  it('sin filas de sobra no hay siguiente cursor', function () {
    expect(paginar(filas, 3)).toEqual({ pagina: filas, siguienteCursor: null });
    expect(paginar([], 50)).toEqual({ pagina: [], siguienteCursor: null });
  });
});

describe('rangoFechas', function () {
  it('desde empieza a las 00:00 de Bogotá y hasta incluye su día completo', function () {
    expect(rangoFechas('2026-10-06', '2026-10-06')).toEqual({
      gte: new Date('2026-10-06T05:00:00.000Z'),
      lt: new Date('2026-10-07T05:00:00.000Z'),
    });
  });

  it('hasta el último día del mes termina a las 00:00 del día siguiente en Bogotá', function () {
    expect(rangoFechas(undefined, '2026-12-31')).toEqual({
      lt: new Date('2027-01-01T05:00:00.000Z'),
    });
  });

  it('sin fechas no restringe', function () {
    expect(rangoFechas()).toEqual({});
  });

  it('desde posterior a hasta responde 400', function () {
    expect(function () {
      rangoFechas('2026-10-07', '2026-10-06');
    }).toThrow(new BadRequestException('La fecha desde no puede ser posterior a la fecha hasta'));
  });
});
