import { registerSW } from 'virtual:pwa-register';
import { registrarTrabajadorServicio } from './registrar';

vi.mock('virtual:pwa-register', function () {
  return { registerSW: vi.fn() };
});

describe('registrarTrabajadorServicio', function () {
  it('registra el worker de inmediato, también en desarrollo', function () {
    registrarTrabajadorServicio();

    expect(registerSW).toHaveBeenCalledWith({ immediate: true });
  });
});
