import { Prisma } from '../../generated/prisma/client';
import { camposRestriccionUnica } from './restriccion-unica';

function crearErrorPrisma(code: string, meta: Record<string, unknown>) {
  return new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
    code,
    clientVersion: '7.10.0',
    meta,
  });
}

function metaAdaptador(constraint: Record<string, unknown>) {
  return {
    driverAdapterError: {
      name: 'DriverAdapterError',
      cause: {
        originalCode: '23505',
        originalMessage: 'duplicate key value violates unique constraint "usuarios_telefono_key"',
        kind: 'UniqueConstraintViolation',
        constraint,
        table: 'usuarios',
      },
    },
    modelName: 'Usuario',
  };
}

describe('camposRestriccionUnica', function () {
  it('extrae el campo del índice con la forma real de Prisma 7 y el adapter de PostgreSQL', function () {
    const error = crearErrorPrisma('P2002', metaAdaptador({ index: 'usuarios_telefono_key' }));

    expect(camposRestriccionUnica(error)).toEqual(['telefono']);
  });

  it('extrae el campo correo', function () {
    const error = crearErrorPrisma('P2002', metaAdaptador({ index: 'usuarios_correo_key' }));

    expect(camposRestriccionUnica(error)).toEqual(['correo']);
  });

  it('usa la lista de campos cuando el adaptador la entrega', function () {
    const error = crearErrorPrisma('P2002', metaAdaptador({ fields: ['cuarto', 'caja'] }));

    expect(camposRestriccionUnica(error)).toEqual(['cuarto', 'caja']);
  });

  it('devuelve una lista vacía si el P2002 no identifica la restricción', function () {
    expect(camposRestriccionUnica(crearErrorPrisma('P2002', {}))).toEqual([]);
  });

  it('devuelve null con otro código de Prisma', function () {
    expect(camposRestriccionUnica(crearErrorPrisma('P2025', {}))).toBeNull();
  });

  it('devuelve null con un error que no es de Prisma', function () {
    expect(camposRestriccionUnica(new Error('otro error'))).toBeNull();
  });
});
