import { act, renderHook, waitFor } from '@testing-library/react';
import { activarPushDesdeGesto, evaluarPush, retirarPushDelDispositivo } from './push';
import { useCoordinadorPush } from './useCoordinadorPush';

vi.mock('./push', async function (importarOriginal) {
  const original = await importarOriginal<typeof import('./push')>();
  return {
    ...original,
    evaluarPush: vi.fn(),
    activarPushDesdeGesto: vi.fn(),
    retirarPushDelDispositivo: vi.fn(),
  };
});

const evaluar = vi.mocked(evaluarPush);
const activar = vi.mocked(activarPushDesdeGesto);
const retirar = vi.mocked(retirarPushDelDispositivo);

describe('useCoordinadorPush', function () {
  beforeEach(function () {
    evaluar.mockReset();
    evaluar.mockResolvedValue('requiere-gesto');
    activar.mockReset();
    activar.mockReturnValue(new Promise(function () {}));
    retirar.mockReset();
    retirar.mockResolvedValue(undefined);
  });

  it('evalúa una sola vez por cuenta aunque se pida varias veces', async function () {
    const { result } = renderHook(useCoordinadorPush);

    act(function () {
      result.current.evaluar(4, true);
      result.current.evaluar(4, true);
      result.current.evaluar(4, false);
    });

    await waitFor(function () {
      expect(result.current.valor.estado).toBe('requiere-gesto');
    });
    expect(evaluar).toHaveBeenCalledTimes(1);
  });

  it('después de reiniciar vuelve a evaluar para la cuenta siguiente', async function () {
    const { result } = renderHook(useCoordinadorPush);
    act(function () {
      result.current.evaluar(4, true);
    });
    await waitFor(function () {
      expect(result.current.valor.usuarioId).toBe(4);
    });

    act(function () {
      result.current.reiniciar('token-4');
    });
    expect(result.current.valor.estado).toBeNull();
    expect(retirar).toHaveBeenCalledWith('token-4');
    act(function () {
      result.current.evaluar(5, true);
    });

    await waitFor(function () {
      expect(result.current.valor.usuarioId).toBe(5);
    });
    expect(evaluar).toHaveBeenCalledTimes(2);
  });

  it('dos activaciones seguidas solo abren un diálogo', async function () {
    const { result } = renderHook(useCoordinadorPush);
    act(function () {
      result.current.evaluar(4, false);
    });
    await waitFor(function () {
      expect(result.current.valor.estado).toBe('requiere-gesto');
    });

    act(function () {
      result.current.valor.activar();
      result.current.valor.activar();
    });

    expect(activar).toHaveBeenCalledTimes(1);
    expect(result.current.valor.procesando).toBe(true);
  });
});
