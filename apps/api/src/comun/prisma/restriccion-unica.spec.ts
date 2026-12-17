import { Prisma } from '../../generated/prisma/client';
import {
  restriccionUnica,
  violaDireccionDeEmpresa,
  violaRestriccionUnica,
} from './restriccion-unica';

function crearErrorPrisma(code: string, meta: Record<string, unknown>) {
  return new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
    code,
    clientVersion: '7.10.0',
    meta,
  });
}

function metaAdaptador(tabla: string, constraint: Record<string, unknown>) {
  return {
    driverAdapterError: {
      name: 'DriverAdapterError',
      cause: {
        originalCode: '23505',
        originalMessage: 'duplicate key value violates unique constraint',
        kind: 'UniqueConstraintViolation',
        constraint,
        table: tabla,
      },
    },
    modelName: 'Modelo',
  };
}

describe('restriccionUnica', function () {
  it.each([
    ['usuarios', 'usuarios_telefono_key', ['telefono']],
    ['usuarios', 'usuarios_correo_key', ['correo']],
    ['productos', 'productos_codigo_key', ['codigo']],
    ['variantes', 'variantes_codigo_key', ['codigo']],
    ['categorias', 'categorias_nombre_key', ['nombre']],
    ['variantes', 'variantes_producto_id_nombre_key', ['producto_id_nombre']],
  ])(
    'en %s con el índice %s devuelve la tabla y los campos',
    function (tabla: string, indice: string, campos: string[]) {
      const error = crearErrorPrisma('P2002', metaAdaptador(tabla, { index: indice }));

      expect(restriccionUnica(error)).toEqual({ tabla, campos });
    },
  );

  it('usa la lista de campos cuando el adaptador la entrega', function () {
    const error = crearErrorPrisma(
      'P2002',
      metaAdaptador('ubicaciones', { fields: ['cuarto', 'caja'] }),
    );

    expect(restriccionUnica(error)).toEqual({ tabla: 'ubicaciones', campos: ['cuarto', 'caja'] });
  });

  it('devuelve tabla null y campos vacíos si el P2002 no identifica la restricción', function () {
    expect(restriccionUnica(crearErrorPrisma('P2002', {}))).toEqual({ tabla: null, campos: [] });
  });

  it('reconoce la misma restricción en una consulta directa, y no otro error de una consulta directa', function () {
    const meta = metaAdaptador('usuarios', { index: 'usuarios_correo_key' });
    expect(restriccionUnica(crearErrorPrisma('P2010', meta))).toEqual({
      tabla: 'usuarios',
      campos: ['correo'],
    });
    meta.driverAdapterError.cause.kind = 'postgres';
    expect(restriccionUnica(crearErrorPrisma('P2010', meta))).toBeNull();
    expect(restriccionUnica(crearErrorPrisma('P2010', {}))).toBeNull();
  });

  it('devuelve null con otro código de Prisma', function () {
    expect(restriccionUnica(crearErrorPrisma('P2025', {}))).toBeNull();
  });

  it('devuelve null con un error que no es de Prisma', function () {
    expect(restriccionUnica(new Error('otro error'))).toBeNull();
  });
});

describe('violaDireccionDeEmpresa', function () {
  it('solo reconoce la tabla de direcciones de la empresa', function () {
    const direccion = metaAdaptador('direcciones_correo_empresa', {
      index: 'direcciones_correo_empresa_pkey',
    });
    expect(violaDireccionDeEmpresa(restriccionUnica(crearErrorPrisma('P2002', direccion)))).toBe(
      true,
    );
    const usuario = metaAdaptador('usuarios', { index: 'usuarios_correo_key' });
    expect(violaDireccionDeEmpresa(restriccionUnica(crearErrorPrisma('P2002', usuario)))).toBe(
      false,
    );
    expect(violaDireccionDeEmpresa(null)).toBe(false);
  });
});

describe('violaRestriccionUnica', function () {
  it('distingue el código de productos del de variantes', function () {
    const producto = restriccionUnica(
      crearErrorPrisma('P2002', metaAdaptador('productos', { index: 'productos_codigo_key' })),
    );

    expect(violaRestriccionUnica(producto, 'productos', 'codigo')).toBe(true);
    expect(violaRestriccionUnica(producto, 'variantes', 'codigo')).toBe(false);
    expect(violaRestriccionUnica(null, 'productos', 'codigo')).toBe(false);
  });
});
