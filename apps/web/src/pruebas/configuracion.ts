import '@testing-library/jest-dom/vitest';

globalThis.fetch = function () {
  return Promise.reject(new TypeError('Las pruebas no pueden hacer peticiones de red reales'));
};
