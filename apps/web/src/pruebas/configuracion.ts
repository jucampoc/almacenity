import '@testing-library/jest-dom/vitest';

const intentosExternos: string[] = [];

function destinoExterno(recurso: RequestInfo | URL): string | null {
  const direccion = new URL(
    recurso instanceof Request ? recurso.url : String(recurso),
    'http://localhost',
  );
  return direccion.hostname === 'localhost' ? null : direccion.hostname;
}

globalThis.fetch = function (recurso) {
  const destino = destinoExterno(recurso);
  if (destino) {
    intentosExternos.push(destino);
  }
  return Promise.reject(new TypeError('Las pruebas no pueden hacer peticiones de red reales'));
};

export function tomarPeticionesExternas(): string[] {
  return intentosExternos.splice(0);
}

afterEach(function () {
  expect(tomarPeticionesExternas(), 'peticiones a hosts externos').toEqual([]);
});
