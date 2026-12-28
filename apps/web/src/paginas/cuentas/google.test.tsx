import { StrictMode } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider, useLocation } from 'react-router';
import {
  CODIGO_ACEPTACIONES_PENDIENTES,
  type EstadoMfaCuenta,
  type EstadoVinculoGoogle,
} from '@almacenity/tipos';
import { ErrorApi } from '../../api/cliente';
import * as google from '../../api/google';
import { EntrarConGoogle } from '../../componentes/cuentas/EntrarConGoogle';
import { FilaGoogle, TarjetaGoogle } from '../../componentes/cuentas/TarjetaGoogle';
import { crearSesion } from '../../pruebas/sesion';
import { ContextoSesion, type ValorSesion } from '../../sesion/contexto';
import { leerIntentoGoogle } from '../../sesion/intentoGoogle';
import { PaginaGoogle } from './PaginaGoogle';

vi.mock('../../api/google', async function (importarOriginal) {
  return {
    ...(await importarOriginal<typeof google>()),
    consultarDisponibilidadGoogle: vi.fn(),
    iniciarEntradaGoogle: vi.fn(),
    iniciarRegistroGoogle: vi.fn(),
    completarEntradaGoogle: vi.fn(),
    obtenerVinculoGoogle: vi.fn(),
    iniciarVinculoGoogle: vi.fn(),
    desvincularGoogle: vi.fn(),
    completarVinculoGoogle: vi.fn(),
  };
});

const CLAVE = 'almacenity.google';
const INTENTO = 'a'.repeat(32);
const INICIO = { url: 'https://accounts.google.com/o/oauth2/v2/auth?x=1', intento: INTENTO };
const ENTRADA = {
  proposito: 'entrada',
  intento: INTENTO,
  codigoEmpresa: 'bodega',
  origen: '/pedidos',
  regreso: '/iniciar-sesion',
};
const VINCULO = { proposito: 'vinculo', intento: INTENTO, regreso: '/perfil' };
const SIN_VINCULO: EstadoVinculoGoogle = { disponible: true, vinculadaEn: null, factores: null };
const TOTP: EstadoMfaCuenta = {
  requerido: true,
  passkeys: [],
  totp: true,
  codigosRecuperacionDisponibles: 10,
  codigosRecuperacionDeshabilitados: false,
};
const asignar = vi.fn();

function Destino() {
  const { pathname, state } = useLocation();
  return <p>{`Destino ${pathname} ${JSON.stringify(state)}`}</p>;
}

function renderizar(elemento: React.ReactNode, sesion: ValorSesion = crearSesion()) {
  const enrutador = createMemoryRouter(
    [
      { path: '/google', element: elemento },
      { path: '*', Component: Destino },
    ],
    { initialEntries: ['/google'] },
  );
  render(
    <StrictMode>
      <QueryClientProvider client={new QueryClient()}>
        <ContextoSesion value={sesion}>
          <RouterProvider router={enrutador} />
        </ContextoSesion>
      </QueryClientProvider>
    </StrictMode>,
  );
  return userEvent.setup();
}

function enCurso(intento: object) {
  sessionStorage.setItem(CLAVE, JSON.stringify(intento));
}

describe('Google en las cuentas', function () {
  beforeEach(function () {
    vi.resetAllMocks();
    sessionStorage.clear();
    vi.stubGlobal('location', { assign: asignar, pathname: '/iniciar-sesion', search: '' });
    vi.mocked(google.consultarDisponibilidadGoogle).mockResolvedValue({ disponible: true });
  });

  afterEach(function () {
    vi.unstubAllGlobals();
  });

  describe('botón de entrada', function () {
    function boton() {
      return renderizar(<EntrarConGoogle origen="/pedidos" deshabilitado={false} />);
    }

    it('inicia el acceso sin pedir identificador y guarda el intento en la pestaña', async function () {
      vi.mocked(google.iniciarRegistroGoogle).mockResolvedValue(INICIO);
      const usuario = boton();
      await usuario.click(await screen.findByRole('button', { name: 'Continuar con Google' }));
      expect(google.iniciarRegistroGoogle).toHaveBeenCalledExactlyOnceWith();
      expect(asignar).toHaveBeenCalledExactlyOnceWith(INICIO.url);
      expect(leerIntentoGoogle()).toEqual({
        ...ENTRADA,
        codigoEmpresa: '',
        origen: '/pedidos',
        regreso: '/iniciar-sesion',
      });
    });

    it.each([
      ['no está configurado', { disponible: false }],
      ['falla la consulta', new ErrorApi(404, ['No existe'])],
    ])('muestra el botón deshabilitado si Google %s', async function (_caso, resultado) {
      vi.mocked(google.consultarDisponibilidadGoogle).mockImplementation(async function () {
        if (resultado instanceof Error) {
          throw resultado;
        }
        return resultado;
      });
      boton();
      await waitFor(function () {
        expect(google.consultarDisponibilidadGoogle).toHaveBeenCalled();
        expect(screen.queryByText('Comprobando disponibilidad de Google…')).toBeNull();
      });
      expect(screen.getByRole('button', { name: 'Continuar con Google' })).toBeDisabled();
    });
  });

  describe('tarjeta de la cuenta', function () {
    it('pide la contraseña, va a Google y explica cómo se quita', async function () {
      vi.mocked(google.obtenerVinculoGoogle).mockResolvedValue(SIN_VINCULO);
      vi.mocked(google.iniciarVinculoGoogle).mockResolvedValue(INICIO);
      const usuario = renderizar(<TarjetaGoogle className="" />);
      await usuario.type(await screen.findByLabelText(/Confirma tu contraseña/), 'clave-actual');
      expect(
        screen.getByText(/se quita sola si cambias o restableces tu contraseña/),
      ).toBeVisible();
      await usuario.click(screen.getByRole('button', { name: 'Vincular Google' }));
      await waitFor(function () {
        expect(asignar).toHaveBeenCalledExactlyOnceWith(INICIO.url);
      });
      expect(vi.mocked(google.iniciarVinculoGoogle).mock.calls[0][0]).toEqual({
        contrasena: 'clave-actual',
      });
      expect(leerIntentoGoogle()).toEqual({ ...VINCULO, regreso: '/iniciar-sesion' });
      expect(JSON.stringify({ ...sessionStorage })).not.toContain('clave-actual');
    });

    it('con MFA pide un factor, sin códigos de recuperación', async function () {
      vi.mocked(google.obtenerVinculoGoogle).mockResolvedValue({ ...SIN_VINCULO, factores: TOTP });
      vi.mocked(google.iniciarVinculoGoogle).mockRejectedValue(
        new ErrorApi(400, ['No se pudo confirmar.']),
      );
      const usuario = renderizar(<TarjetaGoogle className="" />);
      await usuario.type(await screen.findByLabelText(/Confirma tu contraseña/), 'clave-actual');
      await usuario.click(screen.getByRole('button', { name: 'Vincular Google' }));
      expect(google.iniciarVinculoGoogle).not.toHaveBeenCalled();
      expect(
        screen.queryByRole('button', { name: 'Usar un código de recuperación' }),
      ).not.toBeInTheDocument();
      await usuario.type(screen.getByLabelText('Código de tu app de autenticación'), '654321');
      await usuario.click(screen.getByRole('button', { name: 'Confirmar' }));
      expect(await screen.findByText('No se pudo confirmar.')).toBeVisible();
      expect(vi.mocked(google.iniciarVinculoGoogle).mock.calls[0][0]).toEqual({
        contrasena: 'clave-actual',
        reautenticacion: { tipo: 'totp', codigo: '654321' },
      });
      expect(screen.getByLabelText(/Confirma tu contraseña/)).toHaveValue('');
      expect(asignar).not.toHaveBeenCalled();
    });

    const VINCULADA: EstadoVinculoGoogle = {
      ...SIN_VINCULO,
      vinculadaEn: '2026-12-18T15:00:00.000Z',
    };
    const QUITAR = 'Quitar Google y cerrar las demás sesiones';

    it('quitar explica que cierra las demás sesiones y solo envía al confirmar', async function () {
      vi.mocked(google.obtenerVinculoGoogle).mockResolvedValue({
        ...VINCULADA,
        disponible: false,
      });
      vi.mocked(google.desvincularGoogle).mockResolvedValue({ mensaje: 'Quitaste Google.' });
      const usuario = renderizar(<TarjetaGoogle className="" />);
      await usuario.click(await screen.findByRole('button', { name: 'Quitar Google' }));
      expect(screen.getByText(/cerraremos tus demás sesiones/)).toBeVisible();
      await usuario.click(screen.getByRole('button', { name: 'Cancelar' }));
      expect(screen.queryByLabelText(/Confirma tu contraseña/)).not.toBeInTheDocument();

      await usuario.click(screen.getByRole('button', { name: 'Quitar Google' }));
      await usuario.click(screen.getByRole('button', { name: QUITAR }));
      expect(google.desvincularGoogle).not.toHaveBeenCalled();
      await usuario.type(screen.getByLabelText(/Confirma tu contraseña/), 'clave-actual');
      vi.mocked(google.obtenerVinculoGoogle).mockResolvedValue({
        ...SIN_VINCULO,
        disponible: false,
      });
      await usuario.click(screen.getByRole('button', { name: QUITAR }));
      expect(await screen.findByText('Quitaste Google.')).toBeVisible();
      await waitFor(function () {
        expect(screen.queryByText(/Vinculado desde el/)).not.toBeInTheDocument();
      });
      expect(google.desvincularGoogle).toHaveBeenCalledExactlyOnceWith({
        contrasena: 'clave-actual',
      });
    });

    it('quitar con MFA pide un factor, y un rechazo conserva el vínculo', async function () {
      vi.mocked(google.obtenerVinculoGoogle).mockResolvedValue({ ...VINCULADA, factores: TOTP });
      vi.mocked(google.desvincularGoogle).mockRejectedValue(
        new ErrorApi(400, ['No se pudo confirmar.']),
      );
      const usuario = renderizar(<TarjetaGoogle className="" />);
      await usuario.click(await screen.findByRole('button', { name: 'Quitar Google' }));
      await usuario.type(screen.getByLabelText(/Confirma tu contraseña/), 'clave-actual');
      await usuario.click(screen.getByRole('button', { name: QUITAR }));
      expect(google.desvincularGoogle).not.toHaveBeenCalled();
      expect(
        screen.queryByRole('button', { name: 'Usar un código de recuperación' }),
      ).not.toBeInTheDocument();
      await usuario.type(screen.getByLabelText('Código de tu app de autenticación'), '654321');
      await usuario.click(screen.getByRole('button', { name: 'Confirmar' }));
      expect(await screen.findByText('No se pudo confirmar.')).toBeVisible();
      expect(google.desvincularGoogle).toHaveBeenCalledExactlyOnceWith({
        contrasena: 'clave-actual',
        reautenticacion: { tipo: 'totp', codigo: '654321' },
      });
      expect(screen.getByLabelText(/Confirma tu contraseña/)).toHaveValue('');
      expect(screen.getByText(/Vinculado desde el/)).toBeVisible();
    });

    it('sin configurar y sin vínculo no se muestra', async function () {
      vi.mocked(google.obtenerVinculoGoogle).mockResolvedValue({
        ...SIN_VINCULO,
        disponible: false,
      });
      renderizar(<TarjetaGoogle className="" />);
      await waitFor(function () {
        expect(google.obtenerVinculoGoogle).toHaveBeenCalled();
      });
      expect(screen.queryByRole('heading')).not.toBeInTheDocument();
    });
  });

  describe('fila de Mi cuenta', function () {
    it('vincula desde su fila, y cancelar no envía nada', async function () {
      vi.mocked(google.obtenerVinculoGoogle).mockResolvedValue(SIN_VINCULO);
      vi.mocked(google.iniciarVinculoGoogle).mockResolvedValue(INICIO);
      const usuario = renderizar(<FilaGoogle />);
      await usuario.click(await screen.findByRole('button', { name: 'Vincular Google' }));
      await usuario.type(screen.getByLabelText(/Confirma tu contraseña/), 'clave-actual');
      await usuario.click(screen.getByRole('button', { name: 'Cancelar' }));
      expect(screen.queryByLabelText(/Confirma tu contraseña/)).not.toBeInTheDocument();
      expect(google.iniciarVinculoGoogle).not.toHaveBeenCalled();

      await usuario.click(screen.getByRole('button', { name: 'Vincular Google' }));
      await usuario.type(screen.getByLabelText(/Confirma tu contraseña/), 'clave-actual');
      await usuario.click(screen.getByRole('button', { name: 'Vincular Google' }));
      await waitFor(function () {
        expect(asignar).toHaveBeenCalledExactlyOnceWith(INICIO.url);
      });
    });

    it('quitar cierra la fila, informa y la deja sin vincular', async function () {
      vi.mocked(google.obtenerVinculoGoogle).mockResolvedValue({
        ...SIN_VINCULO,
        vinculadaEn: '2026-12-18T15:00:00.000Z',
      });
      vi.mocked(google.desvincularGoogle).mockResolvedValue({ mensaje: 'Quitaste Google.' });
      const usuario = renderizar(<FilaGoogle />);
      await usuario.click(await screen.findByRole('button', { name: 'Quitar Google' }));
      await usuario.type(screen.getByLabelText(/Confirma tu contraseña/), 'clave-actual');
      vi.mocked(google.obtenerVinculoGoogle).mockResolvedValue(SIN_VINCULO);
      await usuario.click(
        screen.getByRole('button', { name: 'Quitar Google y cerrar las demás sesiones' }),
      );
      expect(await screen.findByText('Quitaste Google.')).toBeVisible();
      expect(await screen.findByText('Sin vincular')).toBeVisible();
      expect(screen.queryByLabelText(/Confirma tu contraseña/)).not.toBeInTheDocument();
    });

    it('sin configurar y sin vínculo no se muestra', async function () {
      vi.mocked(google.obtenerVinculoGoogle).mockResolvedValue({
        ...SIN_VINCULO,
        disponible: false,
      });
      renderizar(<FilaGoogle />);
      await waitFor(function () {
        expect(google.obtenerVinculoGoogle).toHaveBeenCalled();
      });
      expect(screen.queryByRole('heading')).not.toBeInTheDocument();
    });
  });

  describe('retorno', function () {
    const ACEPTADA = { codigoEmpresa: 'bodega', venceEn: '2026-12-18T15:00:00.000Z' };

    it.each([
      ['completo', 'Destino /pedidos null'],
      ['mfa', 'Destino /iniciar-sesion {"origen":"/pedidos"}'],
    ] as const)(
      'completa la entrada una sola vez y, con resultado %s, sigue a su destino',
      async function (resultado, destino) {
        enCurso(ENTRADA);
        const aplicarResultadoCentral = vi.fn().mockResolvedValue(resultado);
        vi.mocked(google.completarEntradaGoogle).mockResolvedValue(ACEPTADA);
        renderizar(<PaginaGoogle />, crearSesion({ aplicarResultadoCentral }));
        expect(await screen.findByText(destino)).toBeVisible();
        expect(google.completarEntradaGoogle).toHaveBeenCalledExactlyOnceWith({
          intento: INTENTO,
          codigoEmpresa: 'bodega',
        });
        expect(aplicarResultadoCentral).toHaveBeenCalledExactlyOnceWith(ACEPTADA);
        expect(sessionStorage).toHaveLength(0);
      },
    );

    it('muestra el error genérico, descarta el intento y permite volver', async function () {
      enCurso(ENTRADA);
      vi.mocked(google.completarEntradaGoogle).mockRejectedValue(
        new ErrorApi(401, ['No se pudo entrar con Google.']),
      );
      renderizar(<PaginaGoogle />);
      expect(await screen.findByText('No se pudo entrar con Google.')).toBeVisible();
      expect(screen.getByRole('link', { name: 'Volver' })).toHaveAttribute(
        'href',
        '/iniciar-sesion',
      );
      expect(sessionStorage).toHaveLength(0);
    });

    it('pide las aceptaciones y termina con el mismo intento', async function () {
      enCurso(ENTRADA);
      vi.mocked(google.completarEntradaGoogle)
        .mockRejectedValueOnce(
          new ErrorApi(409, ['Faltan aceptaciones.'], {
            codigo: CODIGO_ACEPTACIONES_PENDIENTES,
            textos: [{ finalidad: 'terminos', version: 'v1', url: 'https://textos.test/t' }],
          }),
        )
        .mockResolvedValueOnce(ACEPTADA);
      const usuario = renderizar(
        <PaginaGoogle />,
        crearSesion({ aplicarResultadoCentral: vi.fn().mockResolvedValue('completo') }),
      );
      await usuario.click(await screen.findByRole('checkbox'));
      await usuario.click(screen.getByRole('button', { name: 'Aceptar y continuar' }));
      expect(await screen.findByText(/Destino \/pedidos/)).toBeVisible();
      expect(google.completarEntradaGoogle).toHaveBeenLastCalledWith({
        intento: INTENTO,
        codigoEmpresa: 'bodega',
        aceptaciones: { terminos: 'v1' },
      });
    });

    it('completa el vínculo después de cargar la sesión y vuelve a la cuenta', async function () {
      enCurso(VINCULO);
      vi.mocked(google.completarVinculoGoogle).mockResolvedValue({ mensaje: 'Vinculaste Google.' });
      renderizar(<PaginaGoogle />);
      expect(await screen.findByText('Vinculaste Google.')).toBeVisible();
      expect(google.completarVinculoGoogle).toHaveBeenCalledExactlyOnceWith(INTENTO);
      expect(google.completarEntradaGoogle).not.toHaveBeenCalled();
      expect(screen.getByRole('link', { name: 'Continuar' })).toHaveAttribute('href', '/perfil');
    });

    it('mientras carga la sesión no completa nada', function () {
      enCurso(VINCULO);
      renderizar(<PaginaGoogle />, crearSesion({ cargando: true }));
      expect(screen.getByText('Comprobando con Google…')).toBeVisible();
      expect(google.completarVinculoGoogle).not.toHaveBeenCalled();
    });

    it('sin un intento en la pestaña no llama a la API', async function () {
      renderizar(<PaginaGoogle />);
      expect(await screen.findByText(/empieza desde «Entrar»/)).toBeVisible();
      expect(google.completarEntradaGoogle).not.toHaveBeenCalled();
      expect(google.completarVinculoGoogle).not.toHaveBeenCalled();
    });
  });
});
