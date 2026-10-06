import { ErrorApi } from './cliente';
import { debeReintentar } from './consultas';

describe('debeReintentar', function () {
  it.each([400, 401, 403, 404])('no reintenta un %i', function (estado: number) {
    expect(debeReintentar(0, new ErrorApi(estado, ['error']))).toBe(false);
  });

  it('reintenta una sola vez otros errores', function () {
    expect(debeReintentar(0, new ErrorApi(500, ['error']))).toBe(true);
    expect(debeReintentar(0, new TypeError('Failed to fetch'))).toBe(true);
    expect(debeReintentar(1, new ErrorApi(500, ['error']))).toBe(false);
  });
});
