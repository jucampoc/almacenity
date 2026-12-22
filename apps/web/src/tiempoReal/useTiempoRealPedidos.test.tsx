import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook } from '@testing-library/react';
import { StrictMode, type ReactNode } from 'react';
import { crearSesion, type UsuarioDePrueba } from '../pruebas/sesion';
import { borrarEmpresaPestana, guardarEmpresaPestana } from '../sesion/almacenamiento';
import { ContextoSesion } from '../sesion/contexto';
import { abrirCanalEventos, type OpcionesCanal } from './canalEventos';
import { useTiempoRealPedidos } from './useTiempoRealPedidos';

vi.mock('./canalEventos', function () {
  return { abrirCanalEventos: vi.fn() };
});

const abrir = vi.mocked(abrirCanalEventos);
const ENCARGADA: UsuarioDePrueba = { id: 2, nombre: 'Encargada', rolPredeterminado: 'encargada' };
const DUENO: UsuarioDePrueba = { id: 1, nombre: 'Dueño', rolPredeterminado: 'dueno' };
const EMPACADOR: UsuarioDePrueba = { id: 4, nombre: 'Empacador', rolPredeterminado: 'empacador' };

describe('useTiempoRealPedidos', function () {
  let cierres: ReturnType<typeof vi.fn>[];
  let opciones: OpcionesCanal[];
  let clienteConsultas: QueryClient;

  beforeEach(function () {
    guardarEmpresaPestana('bodega');
    cierres = [];
    opciones = [];
    clienteConsultas = new QueryClient();
    abrir.mockReset();
    abrir.mockImplementation(function (recibidas) {
      const cerrar = vi.fn();
      cierres.push(cerrar);
      opciones.push(recibidas);
      return cerrar;
    });
  });

  afterEach(function () {
    borrarEmpresaPestana();
  });

  const actual = { usuario: ENCARGADA };

  function montar(usuario: UsuarioDePrueba, estricto = false) {
    return renderHook(
      function (propiedades: { usuario: UsuarioDePrueba }) {
        void propiedades;
        useTiempoRealPedidos();
      },
      {
        initialProps: { usuario },
        wrapper: function Envoltorio({ children }: { children: ReactNode }) {
          const contenido = (
            <QueryClientProvider client={clienteConsultas}>
              <ContextoSesion value={crearSesion({ usuario: actual.usuario })}>
                {children}
              </ContextoSesion>
            </QueryClientProvider>
          );
          return estricto ? <StrictMode>{contenido}</StrictMode> : contenido;
        },
      },
    );
  }

  it('abre el canal al montar y lo cierra al desmontar, sin fugas', function () {
    actual.usuario = ENCARGADA;
    const { unmount } = montar(ENCARGADA);

    expect(abrir).toHaveBeenCalledTimes(1);
    unmount();

    expect(cierres[0]).toHaveBeenCalledTimes(1);
  });

  it('en StrictMode queda una sola conexión abierta', function () {
    actual.usuario = ENCARGADA;
    montar(ENCARGADA, true);

    const abiertas = cierres.filter(function (cerrar) {
      return cerrar.mock.calls.length === 0;
    });
    expect(abiertas).toHaveLength(1);
  });

  it('al cambiar de usuario cierra el canal anterior y abre otro', function () {
    actual.usuario = ENCARGADA;
    const { rerender } = montar(ENCARGADA);

    actual.usuario = DUENO;
    rerender({ usuario: DUENO });

    expect(abrir).toHaveBeenCalledTimes(2);
    expect(cierres[0]).toHaveBeenCalledTimes(1);
    expect(cierres[1]).not.toHaveBeenCalled();
  });

  it('volver a renderizar con el mismo usuario no duplica la conexión', function () {
    actual.usuario = ENCARGADA;
    const { rerender } = montar(ENCARGADA);

    rerender({ usuario: ENCARGADA });
    rerender({ usuario: ENCARGADA });

    expect(abrir).toHaveBeenCalledTimes(1);
  });

  it('sin permiso para ver pedidos no abre el canal', function () {
    actual.usuario = EMPACADOR;
    montar(EMPACADOR);

    expect(abrir).not.toHaveBeenCalled();
  });

  it('cada aviso de pedidos invalida las listas de ventas y el contador, no los detalles', async function () {
    actual.usuario = ENCARGADA;
    const invalidar = vi.spyOn(clienteConsultas, 'invalidateQueries');
    montar(ENCARGADA);

    opciones[0].alEvento('pedidos');

    expect(invalidar).toHaveBeenCalledTimes(1);
    const filtro = invalidar.mock.calls[0][0] as {
      queryKey: readonly unknown[];
      predicate: (consulta: { queryKey: readonly unknown[] }) => boolean;
    };
    expect(filtro.queryKey).toEqual(['ventas']);
    expect(filtro.predicate({ queryKey: ['ventas', 'pedidos', 'resumen'] })).toBe(true);
    expect(filtro.predicate({ queryKey: ['ventas', 'pedidos', 'detalle', 3] })).toBe(false);
    await Promise.resolve();
  });
});
