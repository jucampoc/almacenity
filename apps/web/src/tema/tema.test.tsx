import { readFileSync } from 'node:fs';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { CLAVE_TEMA, COLOR_BARRA_NAVEGADOR, SISTEMA_OSCURO } from './modoTema';

const SCRIPT_INICIAL = readFileSync('public/tema-inicial.js', 'utf8');
const RAIZ = document.documentElement;

function simularSistema({ oscuro = false, movimiento = false } = {}) {
  const oyentes = new Set<() => void>();
  const estado = { oscuro };
  vi.stubGlobal('matchMedia', function (consulta: string) {
    return {
      get matches() {
        return consulta === SISTEMA_OSCURO ? estado.oscuro : movimiento;
      },
      addEventListener: function (_tipo: string, oyente: () => void) {
        oyentes.add(oyente);
      },
      removeEventListener: function (_tipo: string, oyente: () => void) {
        oyentes.delete(oyente);
      },
    };
  });
  return function (siguiente: boolean) {
    estado.oscuro = siguiente;
    oyentes.forEach(function (oyente) {
      oyente();
    });
  };
}

async function renderizar() {
  vi.resetModules();
  const { ProveedorTema } = await import('./ProveedorTema');
  const { BotonTema } = await import('../componentes/BotonTema');
  render(
    <ProveedorTema>
      <BotonTema />
    </ProveedorTema>,
  );
  return userEvent.setup();
}

function colorBarra() {
  return document.querySelector('meta[name="theme-color"]')?.getAttribute('content');
}

describe('modo claro y oscuro', function () {
  beforeEach(function () {
    localStorage.clear();
    document.head.innerHTML = '<meta name="theme-color" content="#ffffff" />';
  });

  afterEach(function () {
    vi.unstubAllGlobals();
    Reflect.deleteProperty(document, 'startViewTransition');
    Reflect.deleteProperty(RAIZ, 'animate');
  });

  it('el botón cambia toda la app, guarda la elección y actualiza la barra del navegador', async function () {
    simularSistema();
    const usuario = await renderizar();
    expect(RAIZ).toHaveAttribute('data-theme', 'light');

    await usuario.click(screen.getByRole('button', { name: 'Cambiar a modo oscuro' }));
    expect(RAIZ).toHaveAttribute('data-theme', 'dark');
    expect(localStorage.getItem(CLAVE_TEMA)).toBe('oscuro');
    expect(colorBarra()).toBe(COLOR_BARRA_NAVEGADOR.oscuro);

    await usuario.click(screen.getByRole('button', { name: 'Cambiar a modo claro' }));
    expect(RAIZ).toHaveAttribute('data-theme', 'light');
    expect(localStorage.getItem(CLAVE_TEMA)).toBe('claro');
    expect(colorBarra()).toBe(COLOR_BARRA_NAVEGADOR.claro);
  });

  it('sin elección sigue al sistema, y la elección prevalece sobre él', async function () {
    const cambiarSistema = simularSistema({ oscuro: true });
    const usuario = await renderizar();
    expect(RAIZ).toHaveAttribute('data-theme', 'dark');

    act(function () {
      cambiarSistema(false);
    });
    expect(RAIZ).toHaveAttribute('data-theme', 'light');

    await usuario.click(screen.getByRole('button', { name: 'Cambiar a modo oscuro' }));
    act(function () {
      cambiarSistema(true);
      cambiarSistema(false);
    });
    expect(RAIZ).toHaveAttribute('data-theme', 'dark');
  });

  it('sigue el cambio hecho en otra pestaña', async function () {
    simularSistema();
    await renderizar();
    localStorage.setItem(CLAVE_TEMA, 'oscuro');
    act(function () {
      window.dispatchEvent(new StorageEvent('storage', { key: CLAVE_TEMA }));
    });
    expect(RAIZ).toHaveAttribute('data-theme', 'dark');
  });

  it('imprime siempre en claro y después vuelve al modo elegido', async function () {
    localStorage.setItem(CLAVE_TEMA, 'oscuro');
    simularSistema();
    await renderizar();
    expect(RAIZ).toHaveAttribute('data-theme', 'dark');

    act(function () {
      window.dispatchEvent(new Event('beforeprint'));
    });
    expect(RAIZ).toHaveAttribute('data-theme', 'light');
    act(function () {
      window.dispatchEvent(new Event('afterprint'));
    });
    expect(RAIZ).toHaveAttribute('data-theme', 'dark');
    expect(localStorage.getItem(CLAVE_TEMA)).toBe('oscuro');
  });

  function simularTransicion() {
    const circulo = { currentTime: 0, pause: vi.fn(), finish: vi.fn() };
    const animar = vi.fn().mockReturnValue(circulo);
    let terminar = function () {};
    const finished = new Promise<void>(function (resolver) {
      terminar = resolver;
    });
    circulo.finish.mockImplementation(terminar);
    const iniciar = vi.fn(function (aplicar: () => void) {
      aplicar();
      return { ready: Promise.resolve(), finished };
    });
    Object.defineProperty(document, 'startViewTransition', { configurable: true, value: iniciar });
    Object.defineProperty(RAIZ, 'animate', { configurable: true, value: animar });
    return { circulo, animar, iniciar };
  }

  it('con movimiento, GSAP abre el círculo desde el botón y termina la transición', async function () {
    simularSistema({ movimiento: true });
    const { circulo, animar, iniciar } = simularTransicion();
    const usuario = await renderizar();

    await usuario.click(screen.getByRole('button', { name: 'Cambiar a modo oscuro' }));
    expect(iniciar).toHaveBeenCalledOnce();
    expect(RAIZ).toHaveAttribute('data-theme', 'dark');
    expect(RAIZ).toHaveAttribute('data-cambiando-tema');
    await waitFor(function () {
      expect(animar).toHaveBeenCalledOnce();
    });
    expect(animar.mock.calls[0][1]).toMatchObject({
      pseudoElement: '::view-transition-new(root)',
    });
    expect(circulo.pause).toHaveBeenCalledOnce();

    await waitFor(
      function () {
        expect(circulo.finish).toHaveBeenCalledOnce();
      },
      { timeout: 3000 },
    );
    expect(circulo.currentTime).toBe(1000);
    await waitFor(function () {
      expect(RAIZ).not.toHaveAttribute('data-cambiando-tema');
    });
  });

  it('con movimiento reducido cambia sin animar', async function () {
    simularSistema({ movimiento: false });
    const { iniciar, animar } = simularTransicion();
    const usuario = await renderizar();

    await usuario.click(screen.getByRole('button', { name: 'Cambiar a modo oscuro' }));
    expect(RAIZ).toHaveAttribute('data-theme', 'dark');
    expect(iniciar).not.toHaveBeenCalled();
    expect(animar).not.toHaveBeenCalled();
  });

  it.each([
    [null, false, 'light'],
    [null, true, 'dark'],
    ['claro', true, 'light'],
    ['oscuro', false, 'dark'],
    ['otro', true, 'dark'],
  ])(
    'el script inicial y la app coinciden: guardado %s, sistema oscuro %s → %s',
    async function (guardado, oscuro, esperado) {
      if (guardado) {
        localStorage.setItem(CLAVE_TEMA, guardado);
      }
      simularSistema({ oscuro });
      RAIZ.setAttribute('data-theme', 'light');
      new Function(SCRIPT_INICIAL)();
      expect(RAIZ).toHaveAttribute('data-theme', esperado);
      const colorInicial = colorBarra();

      await renderizar();
      expect(RAIZ).toHaveAttribute('data-theme', esperado);
      expect(colorBarra()).toBe(colorInicial);
    },
  );
});
