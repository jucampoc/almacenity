import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ErrorApi } from '../../api/cliente';
import { cambiarContrasenaPropia, obtenerPerfil } from '../../api/seguridad';
import { renderizarComo, renderizarConProveedor } from '../../pruebas/catalogo';
import { crearPerfil, type RolDePrueba, type UsuarioDePrueba } from '../../pruebas/sesion';
import { AVISO_CONTRASENA_CAMBIADA } from '../../rutas/navegacion';
import { guardarEmpresaPestana, haySesionGuardada } from '../../sesion/almacenamiento';

vi.mock('../../api/seguridad', async function (importarOriginal) {
  const original = await importarOriginal<typeof import('../../api/seguridad')>();
  return { ...original, obtenerPerfil: vi.fn(), cambiarContrasenaPropia: vi.fn() };
});

const cambiar = vi.mocked(cambiarContrasenaPropia);
const RUTA = '/mi-cuenta';
const ACTUAL = 'clave-actual-1';
const NUEVA = 'clave-nueva-22';
const ROLES_DEL_PERSONAL: RolDePrueba[] = [
  'dueno',
  'administrador_tienda',
  'encargada',
  'empacador',
  'distribuidor',
  'empleado',
  'desarrollador',
];

function cuenta(rolPredeterminado: RolDePrueba): UsuarioDePrueba {
  return { id: 4, nombre: 'Cuenta Ficticia', rolPredeterminado };
}

function formulario() {
  return screen.getByRole('form', { name: 'Cambiar contraseña' });
}

async function abrir() {
  await userEvent
    .setup()
    .click(await screen.findByRole('button', { name: 'Cambiar la contraseña' }));
}

async function enviar(confirmacion = NUEVA) {
  const usuario = userEvent.setup();
  await usuario.type(screen.getByLabelText('Contraseña actual'), ACTUAL);
  await usuario.type(screen.getByLabelText('Contraseña nueva'), NUEVA);
  await usuario.type(screen.getByLabelText('Confirma la contraseña nueva'), confirmacion);
  await usuario.click(within(formulario()).getByRole('button', { name: 'Cambiar contraseña' }));
}

describe('PaginaMiCuenta: contraseña (D253)', function () {
  beforeEach(function () {
    localStorage.clear();
    sessionStorage.clear();
    cambiar.mockReset();
    vi.stubGlobal(
      'fetch',
      vi.fn(function () {
        return Promise.resolve(
          new Response(null, { status: cambiar.mock.calls.length > 0 ? 401 : 503 }),
        );
      }),
    );
  });

  afterEach(function () {
    vi.unstubAllGlobals();
  });

  it.each(ROLES_DEL_PERSONAL)(
    'la cuenta %s llega desde el menú y ve la explicación antes de enviar',
    async function (rol) {
      const enrutador = renderizarComo(cuenta(rol), '/sin-permiso');
      const menu = screen.getByRole('complementary');

      await userEvent
        .setup()
        .click(within(menu).getByRole('link', { name: /^Mi cuenta: Cuenta Ficticia/ }));

      expect(enrutador.state.location.pathname).toBe(RUTA);
      expect(screen.getByRole('heading', { level: 1, name: 'Mi cuenta' })).toBeInTheDocument();
      await abrir();
      expect(within(formulario()).getByText(/desvincularemos Google/)).toHaveTextContent(
        'cerraremos tus demás sesiones y también esta',
      );
      expect(cambiar).not.toHaveBeenCalled();
    },
  );

  it('sin sesión no muestra la página', async function () {
    const enrutador = renderizarComo(null, RUTA);

    await waitFor(function () {
      expect(enrutador.state.location.pathname).not.toBe(RUTA);
    });
    expect(screen.queryByLabelText('Contraseña actual')).toBeNull();
  });

  it.each(['dueno', 'empleado'] as RolDePrueba[])(
    'al cambiarla, la cuenta %s pierde la sesión y llega al acceso único con la confirmación',
    async function (rol) {
      cambiar.mockResolvedValue(undefined);
      vi.mocked(obtenerPerfil).mockResolvedValue(crearPerfil(cuenta(rol)));
      guardarEmpresaPestana('bodega');
      const enrutador = renderizarConProveedor(RUTA);
      await abrir();

      await enviar();

      expect(await screen.findByText(AVISO_CONTRASENA_CAMBIADA)).toBeInTheDocument();
      expect(enrutador.state.location.pathname).toBe('/iniciar-sesion');
      expect(haySesionGuardada()).toBe(false);
      expect(cambiar).toHaveBeenCalledExactlyOnceWith({
        contrasenaActual: ACTUAL,
        contrasenaNueva: NUEVA,
      });
    },
  );

  it.each([
    [new ErrorApi(400, ['La contraseña actual no es correcta']), 'La contraseña actual no es'],
    [new ErrorApi(409, ['La contraseña cambió mientras tanto']), 'La contraseña cambió mientras'],
    [new ErrorApi(429, ['Demasiados intentos']), 'Demasiados intentos'],
    [new ErrorApi(503, ['El servicio no está disponible']), 'El servicio no está disponible'],
    [new TypeError('Failed to fetch'), 'No se pudo conectar con el servidor'],
  ])('ante %s conserva la sesión y no afirma que cambió', async function (error, mensaje) {
    cambiar.mockRejectedValue(error);
    const cerrarSesion = vi.fn();
    const enrutador = renderizarComo(cuenta('encargada'), RUTA, { cerrarSesion });
    await abrir();

    await enviar();

    expect(await within(formulario()).findByRole('alert')).toHaveTextContent(mensaje);
    expect(cerrarSesion).not.toHaveBeenCalled();
    expect(enrutador.state.location.pathname).toBe(RUTA);
    expect(screen.queryByText(AVISO_CONTRASENA_CAMBIADA)).toBeNull();
    expect(screen.getByLabelText('Contraseña nueva')).toHaveValue(NUEVA);
    expect(within(formulario()).getByRole('button', { name: 'Cambiar contraseña' })).toBeEnabled();
  });

  it('cancelar cierra el formulario y descarta lo escrito', async function () {
    renderizarComo(cuenta('empleado'), RUTA);
    await abrir();
    const usuario = userEvent.setup();
    await usuario.type(screen.getByLabelText('Contraseña actual'), ACTUAL);
    await usuario.click(within(formulario()).getByRole('button', { name: 'Cancelar' }));
    expect(screen.queryByRole('form', { name: 'Cambiar contraseña' })).toBeNull();

    await abrir();
    expect(screen.getByLabelText('Contraseña actual')).toHaveValue('');
    expect(cambiar).not.toHaveBeenCalled();
  });

  it('si la confirmación no coincide avisa y no envía nada', async function () {
    renderizarComo(cuenta('empleado'), RUTA);
    await abrir();

    await enviar('otra-clave-99');

    expect(
      screen.getByText('La confirmación no coincide con la contraseña nueva'),
    ).toBeInTheDocument();
    expect(cambiar).not.toHaveBeenCalled();
  });
});
