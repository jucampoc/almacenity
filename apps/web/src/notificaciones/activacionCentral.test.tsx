import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { StrictMode } from 'react';
import { ErrorApi } from '../api/cliente';
import {
  eliminarSuscripcionConToken,
  guardarSuscripcionPush,
  obtenerConfiguracionPush,
} from '../api/notificaciones';
import { iniciarSesion, obtenerPerfil } from '../api/seguridad';
import { CLAVE_PUSH, crearSuscripcion, desinstalarPush, instalarPush } from '../pruebas/push';
import { crearPerfil, type RolDePrueba } from '../pruebas/sesion';
import { guardarToken, leerToken } from '../sesion/almacenamiento';
import { ProveedorSesion } from '../sesion/ProveedorSesion';
import { useSesion } from '../sesion/useSesion';
import { AvisoNotificacionesPush } from './AvisoNotificacionesPush';
import { TEXTOS_ESTADO_PUSH } from './textosPush';

vi.mock('../api/seguridad', function () {
  return { iniciarSesion: vi.fn(), obtenerPerfil: vi.fn() };
});

vi.mock('../api/notificaciones', function () {
  return {
    obtenerConfiguracionPush: vi.fn(),
    guardarSuscripcionPush: vi.fn(),
    eliminarSuscripcionPush: vi.fn(),
    eliminarSuscripcionConToken: vi.fn(),
  };
});

const ROLES: RolDePrueba[] = [
  'desarrollador',
  'dueno',
  'encargada',
  'empacador',
  'distribuidor',
  'cliente',
];

const iniciarSimulado = vi.mocked(iniciarSesion);
const perfilSimulado = vi.mocked(obtenerPerfil);
const configuracion = vi.mocked(obtenerConfiguracionPush);
const guardar = vi.mocked(guardarSuscripcionPush);
const eliminarConToken = vi.mocked(eliminarSuscripcionConToken);

function Consumidor() {
  const { usuario, iniciarSesion: entrar, cerrarSesion } = useSesion();
  return (
    <div>
      <p>{usuario ? `Sesión de ${usuario.nombre}` : 'Sin sesión'}</p>
      <AvisoNotificacionesPush />
      <button
        type="button"
        onClick={function () {
          void entrar('3000000001', 'clave').catch(function () {
            return undefined;
          });
        }}
      >
        Ingresar
      </button>
      <button type="button" onClick={cerrarSesion}>
        Salir
      </button>
    </div>
  );
}

function renderizar() {
  return render(
    <StrictMode>
      <QueryClientProvider client={new QueryClient()}>
        <ProveedorSesion>
          <Consumidor />
        </ProveedorSesion>
      </QueryClientProvider>
    </StrictMode>,
  );
}

function prepararCuenta(id: number, rol: RolDePrueba, token = `token-${id}`) {
  const perfil = crearPerfil({ id, nombre: `Persona ${id}`, rolPredeterminado: rol });
  iniciarSimulado.mockResolvedValueOnce({
    tokenAcceso: token,
    usuario: { id, nombre: perfil.nombre, clase: perfil.clase },
  });
  perfilSimulado.mockResolvedValueOnce(perfil);
  return perfil;
}

async function ingresar(usuario: ReturnType<typeof userEvent.setup>, id: number) {
  await usuario.click(screen.getByRole('button', { name: 'Ingresar' }));
  await screen.findByText(`Sesión de Persona ${id}`);
}

function aviso() {
  return screen.queryByRole('region', { name: 'Notificaciones de este dispositivo' });
}

describe('activación central de notificaciones push', function () {
  beforeEach(function () {
    localStorage.clear();
    iniciarSimulado.mockReset();
    perfilSimulado.mockReset();
    configuracion.mockReset();
    configuracion.mockResolvedValue({ clavePublica: CLAVE_PUSH });
    guardar.mockReset();
    guardar.mockResolvedValue(undefined);
    eliminarConToken.mockReset();
    eliminarConToken.mockResolvedValue(undefined);
  });

  afterEach(desinstalarPush);

  it.each(ROLES)(
    'al iniciar sesión como %s pide el permiso en el gesto y registra el dispositivo',
    async function (rol) {
      const navegador = instalarPush({ permiso: 'default' });
      prepararCuenta(7, rol);
      const usuario = userEvent.setup();
      renderizar();

      await ingresar(usuario, 7);

      await waitFor(function () {
        expect(guardar).toHaveBeenCalledTimes(1);
      });
      expect(navegador.notificacion.requestPermission).toHaveBeenCalledTimes(1);
      expect(aviso()).not.toBeInTheDocument();
    },
  );

  it('no pide permiso antes de validar las credenciales', async function () {
    const navegador = instalarPush({ permiso: 'default' });
    iniciarSimulado.mockRejectedValue(new ErrorApi(401, ['Credenciales inválidas']));
    const usuario = userEvent.setup();
    renderizar();

    await usuario.click(screen.getByRole('button', { name: 'Ingresar' }));

    await waitFor(function () {
      expect(iniciarSimulado).toHaveBeenCalled();
    });
    expect(navegador.notificacion.requestPermission).not.toHaveBeenCalled();
    expect(configuracion).not.toHaveBeenCalled();
  });

  it('con el permiso concedido no lo vuelve a pedir y sincroniza la suscripción', async function () {
    const navegador = instalarPush({ permiso: 'granted', suscripcion: crearSuscripcion() });
    prepararCuenta(7, 'empacador');
    const usuario = userEvent.setup();
    renderizar();

    await ingresar(usuario, 7);

    await waitFor(function () {
      expect(guardar).toHaveBeenCalledTimes(1);
    });
    expect(navegador.notificacion.requestPermission).not.toHaveBeenCalled();
  });

  describe('cuando el gesto de inicio de sesión ya no está vigente', function () {
    it('ofrece una sola alternativa global y la completa con un nuevo toque', async function () {
      const navegador = instalarPush({ permiso: 'default', gesto: false });
      prepararCuenta(7, 'distribuidor');
      const usuario = userEvent.setup();
      const { rerender } = renderizar();

      await ingresar(usuario, 7);

      expect(await screen.findByText(TEXTOS_ESTADO_PUSH['requiere-gesto'])).toBeInTheDocument();
      expect(screen.getAllByRole('button', { name: 'Activar notificaciones' })).toHaveLength(1);
      expect(navegador.notificacion.requestPermission).not.toHaveBeenCalled();

      rerender(
        <StrictMode>
          <QueryClientProvider client={new QueryClient()}>
            <ProveedorSesion>
              <Consumidor />
            </ProveedorSesion>
          </QueryClientProvider>
        </StrictMode>,
      );
      expect(navegador.notificacion.requestPermission).not.toHaveBeenCalled();

      navegador.activacion.isActive = true;
      await usuario.click(screen.getByRole('button', { name: 'Activar notificaciones' }));

      await waitFor(function () {
        expect(aviso()).not.toBeInTheDocument();
      });
      expect(navegador.notificacion.requestPermission).toHaveBeenCalledTimes(1);
      expect(guardar).toHaveBeenCalledTimes(1);
    });

    it('un doble toque no abre el diálogo dos veces', async function () {
      const navegador = instalarPush({ permiso: 'default', gesto: false });
      navegador.notificacion.requestPermission.mockReturnValue(new Promise(function () {}));
      prepararCuenta(7, 'cliente');
      const usuario = userEvent.setup();
      renderizar();
      await ingresar(usuario, 7);
      const boton = await screen.findByRole('button', { name: 'Activar notificaciones' });

      await usuario.dblClick(boton);

      expect(navegador.notificacion.requestPermission).toHaveBeenCalledTimes(1);
      expect(screen.getByRole('button', { name: 'Activando…' })).toBeDisabled();
    });

    it('Ahora no oculta el aviso y no vuelve a aparecer con la misma cuenta', async function () {
      instalarPush({ permiso: 'default', gesto: false });
      prepararCuenta(7, 'encargada');
      const usuario = userEvent.setup();
      const { unmount } = renderizar();
      await ingresar(usuario, 7);

      await usuario.click(await screen.findByRole('button', { name: 'Ahora no' }));

      expect(aviso()).not.toBeInTheDocument();
      unmount();
      guardarToken('token-7');
      perfilSimulado.mockResolvedValue(
        crearPerfil({ id: 7, nombre: 'Persona 7', rolPredeterminado: 'encargada' }),
      );
      renderizar();
      await screen.findByText('Sesión de Persona 7');
      await waitFor(function () {
        expect(configuracion).toHaveBeenCalledTimes(2);
      });
      expect(aviso()).not.toBeInTheDocument();
    });
  });

  it('con el permiso denegado no invoca el diálogo y explica cómo cambiarlo', async function () {
    const navegador = instalarPush({ permiso: 'denied' });
    prepararCuenta(7, 'dueno');
    const usuario = userEvent.setup();
    renderizar();

    await ingresar(usuario, 7);

    expect(await screen.findByText(TEXTOS_ESTADO_PUSH.bloqueado)).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Activar notificaciones' }),
    ).not.toBeInTheDocument();
    expect(navegador.notificacion.requestPermission).not.toHaveBeenCalled();
    expect(guardar).not.toHaveBeenCalled();

    await usuario.click(screen.getByRole('button', { name: 'Entendido' }));
    expect(aviso()).not.toBeInTheDocument();
  });

  it('sin VAPID en el servidor no pide permiso y lo explica una vez', async function () {
    configuracion.mockResolvedValue({ clavePublica: null });
    const navegador = instalarPush({ permiso: 'default' });
    prepararCuenta(7, 'encargada');
    const usuario = userEvent.setup();
    renderizar();

    await ingresar(usuario, 7);

    expect(await screen.findByText(TEXTOS_ESTADO_PUSH['sin-configurar'])).toBeInTheDocument();
    expect(
      screen.getAllByRole('region', { name: 'Notificaciones de este dispositivo' }),
    ).toHaveLength(1);
    expect(navegador.notificacion.requestPermission).not.toHaveBeenCalled();
  });

  it('en un navegador incompatible no consulta la api ni pide permiso', async function () {
    instalarPush({ soportado: false });
    prepararCuenta(7, 'cliente');
    const usuario = userEvent.setup();
    renderizar();

    await ingresar(usuario, 7);

    expect(await screen.findByText(TEXTOS_ESTADO_PUSH['no-soportado'])).toBeInTheDocument();
    expect(configuracion).not.toHaveBeenCalled();
  });

  it('si el servidor no guarda la suscripción ofrece reintentar', async function () {
    instalarPush({ permiso: 'granted' });
    guardar.mockRejectedValueOnce(new ErrorApi(503, ['Sin conexión']));
    prepararCuenta(7, 'empacador');
    const usuario = userEvent.setup();
    renderizar();
    await ingresar(usuario, 7);

    expect(await screen.findByText(TEXTOS_ESTADO_PUSH.error)).toBeInTheDocument();
    await usuario.click(screen.getByRole('button', { name: 'Reintentar' }));

    await waitFor(function () {
      expect(aviso()).not.toBeInTheDocument();
    });
    expect(guardar).toHaveBeenCalledTimes(2);
  });

  describe('al restaurar una sesión', function () {
    it('con permiso concedido sincroniza una sola vez aunque StrictMode repita los efectos', async function () {
      const navegador = instalarPush({ permiso: 'granted', suscripcion: crearSuscripcion() });
      guardarToken('token-guardado');
      perfilSimulado.mockResolvedValue(
        crearPerfil({ id: 9, nombre: 'Persona 9', rolPredeterminado: 'empacador' }),
      );
      renderizar();

      await screen.findByText('Sesión de Persona 9');

      await waitFor(function () {
        expect(guardar).toHaveBeenCalledTimes(1);
      });
      expect(configuracion).toHaveBeenCalledTimes(1);
      expect(navegador.notificacion.requestPermission).not.toHaveBeenCalled();
    });

    it('con permiso en default no abre el diálogo y ofrece la alternativa global', async function () {
      const navegador = instalarPush({ permiso: 'default', gesto: true });
      guardarToken('token-guardado');
      perfilSimulado.mockResolvedValue(
        crearPerfil({ id: 9, nombre: 'Persona 9', rolPredeterminado: 'cliente' }),
      );
      renderizar();

      expect(
        await screen.findByRole('button', { name: 'Activar notificaciones' }),
      ).toBeInTheDocument();
      expect(navegador.notificacion.requestPermission).not.toHaveBeenCalled();
      expect(guardar).not.toHaveBeenCalled();
    });
  });

  describe('cambio de cuenta', function () {
    it('al cerrar sesión retira el dispositivo y lo registra para la cuenta siguiente', async function () {
      const navegador = instalarPush({ permiso: 'granted', suscripcion: crearSuscripcion() });
      const tokensAlGuardar: (string | null)[] = [];
      guardar.mockImplementation(function () {
        tokensAlGuardar.push(leerToken());
        return Promise.resolve();
      });
      let terminarRetiro: () => void = function () {};
      eliminarConToken.mockImplementation(function () {
        return new Promise(function (resolver) {
          terminarRetiro = resolver;
        });
      });
      prepararCuenta(7, 'encargada', 'token-a');
      prepararCuenta(8, 'distribuidor', 'token-b');
      const usuario = userEvent.setup();
      renderizar();
      await ingresar(usuario, 7);
      await waitFor(function () {
        expect(tokensAlGuardar).toEqual(['token-a']);
      });

      await usuario.click(screen.getByRole('button', { name: 'Salir' }));
      expect(eliminarConToken).toHaveBeenCalledWith('token-a', expect.anything());
      await ingresar(usuario, 8);
      expect(tokensAlGuardar).toEqual(['token-a']);

      terminarRetiro();

      await waitFor(function () {
        expect(tokensAlGuardar).toEqual(['token-a', 'token-b']);
      });
      expect(navegador.notificacion.requestPermission).not.toHaveBeenCalled();
    });

    it('una evaluación en curso de la cuenta anterior no registra el dispositivo tras cerrar sesión', async function () {
      instalarPush({ permiso: 'granted', suscripcion: crearSuscripcion() });
      let responderConfiguracion: () => void = function () {};
      configuracion.mockReturnValueOnce(
        new Promise(function (resolver) {
          responderConfiguracion = function () {
            resolver({ clavePublica: CLAVE_PUSH });
          };
        }),
      );
      prepararCuenta(7, 'encargada', 'token-a');
      const usuario = userEvent.setup();
      renderizar();
      await ingresar(usuario, 7);

      await usuario.click(screen.getByRole('button', { name: 'Salir' }));
      responderConfiguracion();

      await screen.findByText('Sin sesión');
      await new Promise(function (resolver) {
        setTimeout(resolver, 20);
      });
      expect(guardar).not.toHaveBeenCalled();
      expect(aviso()).not.toBeInTheDocument();
    });
  });
});
