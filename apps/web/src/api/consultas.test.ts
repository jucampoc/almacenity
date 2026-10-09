import { ErrorApi } from './cliente';
import { crearClienteConsultas, debeReintentar } from './consultas';

describe('debeReintentar', function () {
  it.each([400, 401, 403, 404, 429])('no reintenta un %i', function (estado: number) {
    expect(debeReintentar(0, new ErrorApi(estado, ['error']))).toBe(false);
  });

  it('reintenta una sola vez otros errores', function () {
    expect(debeReintentar(0, new ErrorApi(500, ['error']))).toBe(true);
    expect(debeReintentar(0, new TypeError('Failed to fetch'))).toBe(true);
    expect(debeReintentar(1, new ErrorApi(500, ['error']))).toBe(false);
  });

  it('una consulta que recibe 429 no se reintenta', async function () {
    const clienteConsultas = crearClienteConsultas();
    const consultar = vi.fn(function () {
      return Promise.reject(
        new ErrorApi(429, ['Demasiados intentos. Intenta de nuevo en 60 segundos.']),
      );
    });

    await expect(
      clienteConsultas.fetchQuery({ queryKey: ['prueba-429'], queryFn: consultar }),
    ).rejects.toMatchObject({ estado: 429 });
    expect(consultar).toHaveBeenCalledTimes(1);
  });
});
