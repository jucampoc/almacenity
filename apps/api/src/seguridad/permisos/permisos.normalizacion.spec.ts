import { ACCION_POR_ESTADO, calcularAjusteNormalizado } from './permisos.normalizacion';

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
