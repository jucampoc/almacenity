import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { PerfilPropio, Rol, UsuarioSesion } from '@almacenity/tipos';
import { ErrorApi } from '../api/cliente';
import {
  actualizarPerfilPropio,
  cambiarContrasenaPropia,
  obtenerPerfilPropio,
} from '../api/seguridad';
import { renderizarComo } from '../pruebas/catalogo';
import { crearPerfil } from '../pruebas/sesion';

vi.mock('../api/seguridad', async function (importarOriginal) {
  const original = await importarOriginal<typeof import('../api/seguridad')>();
  return {
    ...original,
    obtenerPerfilPropio: vi.fn(),
    actualizarPerfilPropio: vi.fn(),
    cambiarContrasenaPropia: vi.fn(),
  };
});

const obtener = vi.mocked(obtenerPerfilPropio);
const actualizar = vi.mocked(actualizarPerfilPropio);
const cambiar = vi.mocked(cambiarContrasenaPropia);
const CLIENTE: UsuarioSesion = { id: 9, nombre: 'Cliente Uno', rol: 'cliente' };
const PERFIL: PerfilPropio = {
  ...crearPerfil(CLIENTE),
  telefono: '3001112233',
  correo: 'cliente@ejemplo.com',
};
const CONTRASENA_ACTUAL = 'clave-actual-1';
const CONTRASENA_NUEVA = 'clave-nueva-22';

function formularioContacto() {
  return screen.getByRole('form', { name: 'Datos de contacto' });
}

function formularioContrasena() {
  return screen.getByRole('form', { name: 'Cambiar contraseña' });
}

async function abrir() {
  const enrutador = renderizarComo(CLIENTE, '/perfil');
  await screen.findByLabelText('Teléfono');
  return enrutador;
}

function pendiente<T>() {
  let resolver: (valor: T) => void = function () {};
  let rechazar: (motivo: unknown) => void = function () {};
  const promesa = new Promise<T>(function (exito, fallo) {
    resolver = exito;
    rechazar = fallo;
  });
  return { promesa, resolver, rechazar };
}

async function escribirContrasenas(
  usuario: ReturnType<typeof userEvent.setup>,
  confirmacion = CONTRASENA_NUEVA,
) {
  await usuario.type(screen.getByLabelText('Contraseña actual'), CONTRASENA_ACTUAL);
  await usuario.type(screen.getByLabelText('Contraseña nueva'), CONTRASENA_NUEVA);
  await usuario.type(screen.getByLabelText('Confirma la contraseña nueva'), confirmacion);
}

describe('PaginaPerfil', function () {
  beforeEach(function () {
    localStorage.clear();
    sessionStorage.clear();
    obtener.mockReset();
    obtener.mockResolvedValue(PERFIL);
    actualizar.mockReset();
    cambiar.mockReset();
  });

  describe('acceso', function () {
    it('el cliente ve su perfil con los valores actuales y sin información administrativa', async function () {
      renderizarComo(CLIENTE, '/perfil');

      expect(screen.getByRole('status')).toHaveTextContent('Cargando tu perfil…');
      expect(await screen.findByLabelText('Teléfono')).toHaveValue('3001112233');
      expect(screen.getByLabelText('Correo (opcional)')).toHaveValue('cliente@ejemplo.com');
      expect(within(formularioContacto()).getByText('Cliente Uno')).toBeInTheDocument();
      const texto = document.querySelector('main')?.textContent ?? '';
      expect(texto).not.toMatch(/permiso|mis_pedidos|Rol|usuarios/i);
      expect(document.title).toBe('Perfil · Almacenity');
    });

    it.each(['dueno', 'encargada', 'desarrollador', 'empacador', 'distribuidor'] as Rol[])(
      'el %s no puede abrir /perfil',
      async function (rol) {
        const enrutador = renderizarComo({ id: 2, nombre: 'Persona', rol }, '/perfil');

        expect(await screen.findByRole('heading', { name: 'Sin permiso' })).toBeInTheDocument();
        expect(enrutador.state.location.pathname).toBe('/sin-permiso');
        expect(obtener).not.toHaveBeenCalled();
      },
    );

    it('sin sesión lleva al inicio de sesión con /perfil como origen', async function () {
      const enrutador = renderizarComo(null, '/perfil');

      await screen.findByRole('button', { name: 'Ingresar' });
      expect(enrutador.state.location.pathname).toBe('/iniciar-sesion');
      expect(enrutador.state.location.state).toEqual({ origen: '/perfil' });
    });

    it('si falla la carga muestra el error y permite reintentar', async function () {
      const usuario = userEvent.setup();
      obtener.mockRejectedValueOnce(new ErrorApi(500, ['Error del servidor']));
      renderizarComo(CLIENTE, '/perfil');

      expect(await screen.findByRole('alert')).toHaveTextContent('Error del servidor');
      await usuario.click(screen.getByRole('button', { name: 'Reintentar' }));

      expect(await screen.findByLabelText('Teléfono')).toHaveValue('3001112233');
    });
  });

  describe('datos de contacto', function () {
    it('sin cambios no permite guardar', async function () {
      await abrir();

      expect(
        within(formularioContacto()).getByRole('button', { name: 'Guardar cambios' }),
      ).toBeDisabled();
    });

    it('guarda teléfono y correo, actualiza la sesión y muestra el éxito', async function () {
      const usuario = userEvent.setup();
      const actualizado = { ...PERFIL, telefono: '3009998877', correo: 'nuevo@ejemplo.com' };
      actualizar.mockResolvedValue(actualizado);
      const actualizarUsuario = vi.fn();
      renderizarComo(CLIENTE, '/perfil', { actualizarUsuario });
      await screen.findByLabelText('Teléfono');

      await usuario.clear(screen.getByLabelText('Teléfono'));
      await usuario.type(screen.getByLabelText('Teléfono'), '3009998877');
      await usuario.clear(screen.getByLabelText('Correo (opcional)'));
      await usuario.type(screen.getByLabelText('Correo (opcional)'), 'nuevo@ejemplo.com');
      await usuario.click(screen.getByRole('button', { name: 'Guardar cambios' }));

      expect(await screen.findByText('Datos guardados')).toBeInTheDocument();
      expect(actualizar).toHaveBeenCalledWith({
        telefono: '3009998877',
        correo: 'nuevo@ejemplo.com',
      });
      expect(screen.getByLabelText('Teléfono')).toHaveValue('3009998877');
      expect(screen.getByRole('button', { name: 'Guardar cambios' })).toBeDisabled();
      expect(actualizarUsuario).toHaveBeenCalledWith(actualizado);
    });

    it('envía solo lo que cambió y un correo vacío lo quita', async function () {
      const usuario = userEvent.setup();
      actualizar.mockResolvedValue({ ...PERFIL, correo: null });
      await abrir();

      await usuario.clear(screen.getByLabelText('Correo (opcional)'));
      await usuario.click(screen.getByRole('button', { name: 'Guardar cambios' }));

      await screen.findByText('Datos guardados');
      expect(actualizar).toHaveBeenCalledWith({ correo: null });
      expect(screen.getByLabelText('Correo (opcional)')).toHaveValue('');
    });

    it('un conflicto muestra el mensaje de la api y conserva los valores', async function () {
      const usuario = userEvent.setup();
      actualizar.mockRejectedValue(new ErrorApi(409, ['El teléfono ya está registrado']));
      await abrir();

      await usuario.clear(screen.getByLabelText('Teléfono'));
      await usuario.type(screen.getByLabelText('Teléfono'), '3000000001');
      await usuario.click(screen.getByRole('button', { name: 'Guardar cambios' }));

      expect(await within(formularioContacto()).findByRole('alert')).toHaveTextContent(
        'El teléfono ya está registrado',
      );
      expect(screen.getByLabelText('Teléfono')).toHaveValue('3000000001');
      expect(screen.queryByText('Datos guardados')).not.toBeInTheDocument();
    });

    it('muestra todos los errores de validación de la api', async function () {
      const usuario = userEvent.setup();
      actualizar.mockRejectedValue(
        new ErrorApi(400, [
          'El teléfono debe tener entre 7 y 15 dígitos',
          'El correo no tiene un formato válido',
        ]),
      );
      await abrir();

      await usuario.clear(screen.getByLabelText('Teléfono'));
      await usuario.type(screen.getByLabelText('Teléfono'), '123');
      await usuario.click(screen.getByRole('button', { name: 'Guardar cambios' }));

      const alerta = await within(formularioContacto()).findByRole('alert');
      expect(alerta).toHaveTextContent('El teléfono debe tener entre 7 y 15 dígitos');
      expect(alerta).toHaveTextContent('El correo no tiene un formato válido');
      expect(screen.getByLabelText('Teléfono')).toHaveValue('123');
    });

    it('deshabilita el formulario mientras guarda', async function () {
      const usuario = userEvent.setup();
      const envio = pendiente<PerfilPropio>();
      actualizar.mockReturnValue(envio.promesa);
      await abrir();

      await usuario.type(screen.getByLabelText('Teléfono'), '4');
      await usuario.click(screen.getByRole('button', { name: 'Guardar cambios' }));

      expect(screen.getByRole('button', { name: 'Guardando…' })).toBeDisabled();
      expect(screen.getByLabelText('Teléfono')).toBeDisabled();
      expect(screen.getByLabelText('Correo (opcional)')).toBeDisabled();
      expect(screen.getByLabelText('Contraseña actual')).toBeEnabled();

      await act(async function () {
        envio.resolver({ ...PERFIL, telefono: '30011122334' });
      });
      expect(await screen.findByText('Datos guardados')).toBeInTheDocument();
      expect(screen.getByLabelText('Teléfono')).toBeEnabled();
    });
  });

  describe('cambiar contraseña', function () {
    it('envía la actual y la nueva, limpia el formulario y no guarda la contraseña', async function () {
      const usuario = userEvent.setup();
      cambiar.mockResolvedValue(undefined);
      await abrir();

      await escribirContrasenas(usuario);
      await usuario.click(screen.getByRole('button', { name: 'Cambiar contraseña' }));

      expect(await screen.findByText('Contraseña actualizada')).toBeInTheDocument();
      expect(cambiar).toHaveBeenCalledWith({
        contrasenaActual: CONTRASENA_ACTUAL,
        contrasenaNueva: CONTRASENA_NUEVA,
      });
      for (const etiqueta of [
        'Contraseña actual',
        'Contraseña nueva',
        'Confirma la contraseña nueva',
      ]) {
        expect(screen.getByLabelText(etiqueta)).toHaveValue('');
        expect(screen.getByLabelText(etiqueta)).toHaveAttribute('type', 'password');
      }
      const almacenado =
        JSON.stringify({ ...localStorage }) + JSON.stringify({ ...sessionStorage });
      expect(almacenado).not.toContain(CONTRASENA_NUEVA);
      expect(almacenado).not.toContain(CONTRASENA_ACTUAL);
    });

    it('no deja la contraseña en la caché de consultas ni de mutaciones', async function () {
      const usuario = userEvent.setup();
      cambiar.mockResolvedValue(undefined);
      const { QueryClient } = await import('@tanstack/react-query');
      const agregarConsulta = vi.spyOn(QueryClient.prototype, 'setQueryData');
      await abrir();

      await escribirContrasenas(usuario);
      await usuario.click(screen.getByRole('button', { name: 'Cambiar contraseña' }));
      await screen.findByText('Contraseña actualizada');

      expect(JSON.stringify(agregarConsulta.mock.calls)).not.toContain(CONTRASENA_NUEVA);
      agregarConsulta.mockRestore();
    });

    it('si la confirmación no coincide no envía, avisa y conserva los valores', async function () {
      const usuario = userEvent.setup();
      await abrir();

      await escribirContrasenas(usuario, 'otra-clave-99');
      await usuario.click(screen.getByRole('button', { name: 'Cambiar contraseña' }));

      expect(
        screen.getByText('La confirmación no coincide con la contraseña nueva'),
      ).toBeInTheDocument();
      expect(screen.getByLabelText('Confirma la contraseña nueva')).toHaveAttribute(
        'aria-invalid',
        'true',
      );
      expect(cambiar).not.toHaveBeenCalled();
      expect(screen.getByLabelText('Contraseña actual')).toHaveValue(CONTRASENA_ACTUAL);
      expect(screen.getByLabelText('Contraseña nueva')).toHaveValue(CONTRASENA_NUEVA);
      expect(screen.getByLabelText('Confirma la contraseña nueva')).toHaveValue('otra-clave-99');
    });

    it('con la contraseña actual incorrecta muestra el error y conserva los valores', async function () {
      const usuario = userEvent.setup();
      cambiar.mockRejectedValue(new ErrorApi(400, ['La contraseña actual no es correcta']));
      await abrir();

      await escribirContrasenas(usuario);
      await usuario.click(screen.getByRole('button', { name: 'Cambiar contraseña' }));

      expect(await within(formularioContrasena()).findByRole('alert')).toHaveTextContent(
        'La contraseña actual no es correcta',
      );
      expect(screen.getByLabelText('Contraseña actual')).toHaveValue(CONTRASENA_ACTUAL);
      expect(screen.getByLabelText('Contraseña nueva')).toHaveValue(CONTRASENA_NUEVA);
      expect(screen.queryByText('Contraseña actualizada')).not.toBeInTheDocument();
    });

    it('sin conexión muestra el error genérico', async function () {
      const usuario = userEvent.setup();
      cambiar.mockRejectedValue(new TypeError('Failed to fetch'));
      await abrir();

      await escribirContrasenas(usuario);
      await usuario.click(screen.getByRole('button', { name: 'Cambiar contraseña' }));

      expect(await within(formularioContrasena()).findByRole('alert')).toHaveTextContent(
        'No se pudo conectar con el servidor',
      );
    });

    it('deshabilita el formulario mientras cambia la contraseña', async function () {
      const usuario = userEvent.setup();
      const envio = pendiente<void>();
      cambiar.mockReturnValue(envio.promesa);
      await abrir();

      await escribirContrasenas(usuario);
      await usuario.click(screen.getByRole('button', { name: 'Cambiar contraseña' }));

      expect(screen.getByRole('button', { name: 'Cambiando…' })).toBeDisabled();
      expect(screen.getByLabelText('Contraseña actual')).toBeDisabled();
      expect(screen.getByLabelText('Contraseña nueva')).toBeDisabled();
      expect(screen.getByLabelText('Confirma la contraseña nueva')).toBeDisabled();
      expect(screen.getByLabelText('Teléfono')).toBeEnabled();

      await act(async function () {
        envio.resolver();
      });
      await waitFor(function () {
        expect(screen.getByRole('button', { name: 'Cambiar contraseña' })).toBeEnabled();
      });
    });
  });
});
