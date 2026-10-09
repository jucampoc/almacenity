import { registerSW } from 'virtual:pwa-register';

export function registrarTrabajadorServicio(): void {
  registerSW({ immediate: true });
}
