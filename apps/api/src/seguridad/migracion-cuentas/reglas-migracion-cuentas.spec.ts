import {
  contarSituaciones,
  situacionDe,
  tablasDistintas,
  type CuentaPorMigrar,
} from './reglas-migracion-cuentas';

function cuenta(cambios: Partial<CuentaPorMigrar> = {}): CuentaPorMigrar {
  return {
    id: 1,
    correo: 'ana@bodega.test',
    verificada: false,
    activo: true,
    activada: true,
    clienteId: null,
    conAceptaciones: false,
    invitacionVigente: false,
    ...cambios,
  };
}

describe('Reglas de la migración de cuentas (D147)', function () {
  it.each([
    ['invitable', {}],
    ['invitable', { correo: ' Ana@Bodega.TEST ' }],
    ['sin_correo', { correo: null }],
    ['sin_correo', { correo: '   ' }],
    ['correo_no_valido', { correo: 'sin-arroba' }],
    ['verificada', { verificada: true }],
    ['inactiva', { activo: false }],
    ['inactiva', { activo: false, correo: null }],
    ['pendiente_activacion', { activada: false, activo: false }],
  ] as const)('clasifica como %s la cuenta con %j', function (situacion, cambios) {
    expect(situacionDe(cuenta(cambios))).toBe(situacion);
  });

  it('cuenta todas las situaciones, también las que están en cero', function () {
    expect(contarSituaciones([cuenta(), cuenta({ correo: null }), cuenta()])).toEqual({
      invitable: 2,
      sin_correo: 1,
      correo_no_valido: 0,
      verificada: 0,
      inactiva: 0,
      pendiente_activacion: 0,
    });
  });

  it('señala las tablas cuyo total o huella cambió, o que faltan', function () {
    const inicial = ['usuarios', 'clientes', 'pedidos', 'pagos'].map(function (tabla) {
      return { tabla, maximo: 3, total: 3, huella: 'a' };
    });
    expect(tablasDistintas(inicial, inicial)).toEqual([]);
    expect(
      tablasDistintas(inicial, [
        inicial[0],
        { ...inicial[1], total: 2 },
        { ...inicial[2], huella: 'b' },
      ]),
    ).toEqual(['clientes', 'pedidos', 'pagos']);
  });
});
