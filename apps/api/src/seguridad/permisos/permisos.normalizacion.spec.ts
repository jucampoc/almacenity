import {
  ACCION_POR_ESTADO,
  ajusteSigueVigente,
  calcularAjusteNormalizado,
} from './permisos.normalizacion';

describe('calcularAjusteNormalizado', function () {
  it.each([
    ['concedido', false, 'concedido'],
    ['concedido', true, null],
    ['quitado', true, 'quitado'],
    ['quitado', false, null],
    ['por_defecto', true, null],
    ['por_defecto', false, null],
  ] as const)(
    'estado %s con permiso por defecto %s deja el ajuste %s',
    function (estado, vienePorDefecto, esperado) {
      expect(calcularAjusteNormalizado(estado, vienePorDefecto)).toBe(esperado);
    },
  );

  it('cada estado tiene su acción de historial', function () {
    expect(ACCION_POR_ESTADO).toEqual({
      concedido: 'conceder',
      quitado: 'quitar',
      por_defecto: 'restablecer',
    });
  });
});

describe('ajusteSigueVigente', function () {
  it.each([
    [
      'concedido de un permiso que el rol nuevo no trae',
      'costos.ver',
      'concedido',
      'empacador',
      true,
    ],
    ['quitado de un permiso que el rol nuevo trae', 'costos.ver', 'quitado', 'encargada', true],
    ['concedido de un permiso que el rol nuevo ya trae', 'costos.ver', 'concedido', 'dueno', false],
    ['quitado de un permiso que el rol nuevo no trae', 'costos.ver', 'quitado', 'empacador', false],
    ['exclusivo del cliente en otro rol', 'mis_pedidos.ver', 'quitado', 'encargada', false],
    [
      'exclusivo del desarrollador en otro rol',
      'permisos.administrar',
      'concedido',
      'dueno',
      false,
    ],
    ['exclusivo del cliente en el cliente', 'mis_pedidos.ver', 'quitado', 'cliente', true],
    ['código que no existe', 'inventado.todo', 'concedido', 'encargada', false],
    ['concedido en el desarrollador', 'costos.ver', 'concedido', 'desarrollador', false],
    ['quitado en el desarrollador', 'costos.ver', 'quitado', 'desarrollador', false],
  ] as const)('%s: %s %s para %s se conserva %s', function (_caso, permiso, tipo, rol, esperado) {
    expect(ajusteSigueVigente({ permiso, tipo }, rol)).toBe(esperado);
  });
});
