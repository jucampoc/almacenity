import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { PerfilPropio } from '@almacenity/tipos';
import { ErrorApi } from '../api/cliente';
import {
  actualizarPerfilPropio,
  cambiarContrasenaPropia,
  obtenerPerfil,
  obtenerPerfilPropio,
} from '../api/seguridad';
import { renderizarComo, renderizarConProveedor } from '../pruebas/catalogo';
import { AVISO_CONTRASENA_CAMBIADA } from '../rutas/navegacion';
import { guardarEmpresaPestana, guardarToken, haySesionGuardada } from '../sesion/almacenamiento';
import { crearPerfil, type UsuarioDePrueba, type RolDePrueba } from '../pruebas/sesion';

vi.mock('../api/seguridad', async function (importarOriginal) {
  const original = await importarOriginal<typeof import('../api/seguridad')>();
  return {
    ...original,
    obtenerPerfil: vi.fn(),
    obtenerPerfilPropio: vi.fn(),
    actualizarPerfilPropio: vi.fn(),
    cambiarContrasenaPropia: vi.fn(),
  };
});

const obtener = vi.mocked(obtenerPerfilPropio);
const actualizar = vi.mocked(actualizarPerfilPropio);
const cambiar = vi.mocked(cambiarContrasenaPropia);
const CLIENTE: UsuarioDePrueba = { id: 9, nombre: 'Cliente Uno', rolPredeterminado: 'cliente' };
const PERFIL: PerfilPropio = {
  ...crearPerfil(CLIENTE),
  telefono: '3001112233',
  correo: 'cliente@ejemplo.com',
  correoVerificado: true,
  clase: 'cliente',
  rolAsignado: { id: 5, nombre: 'Cliente', clase: 'cliente' },
};
const CONTRASENA_ACTUAL = 'clave-actual-1';
const CONTRASENA_NUEVA = 'clave-nueva-22';

function formularioContacto() {
  return screen.getByRole('form', { name: 'Datos de contacto' });
}

function formularioCorreo() {
  return screen.getByRole('region', { name: 'Correo de acceso' });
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
      expect(screen.queryByLabelText('Correo (opcional)')).not.toBeInTheDocument();
      expect(within(formularioCorreo()).getByText('cliente@ejemplo.com')).toBeInTheDocument();
      const titulo = screen.getByRole('heading', { level: 1, name: 'Perfil' });
      expect(
        within(titulo.parentElement as HTMLElement).getByText('Cliente Uno'),
      ).toBeInTheDocument();
      const texto = document.querySelector('main')?.textContent ?? '';
      expect(texto).not.toMatch(/permiso|mis_pedidos|RolDePrueba|usuarios/i);
      expect(document.title).toBe('Perfil · Almacenity');
    });

    it.each(['dueno', 'encargada', 'desarrollador', 'empacador', 'distribuidor'] as RolDePrueba[])(
      'el %s no puede abrir /perfil',
      async function (rol) {
        const enrutador = renderizarComo(
          { id: 2, nombre: 'Persona', rolPredeterminado: rol },
          '/perfil',
        );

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

    it('guarda el teléfono, actualiza la sesión y muestra el éxito', async function () {
      const usuario = userEvent.setup();
      const actualizado = { ...PERFIL, telefono: '3009998877' };
      actualizar.mockResolvedValue(actualizado);
      const actualizarUsuario = vi.fn();
      renderizarComo(CLIENTE, '/perfil', { actualizarUsuario });
      await screen.findByLabelText('Teléfono');

      await usuario.clear(screen.getByLabelText('Teléfono'));
      await usuario.type(screen.getByLabelText('Teléfono'), '3009998877');
      await usuario.click(screen.getByRole('button', { name: 'Guardar cambios' }));

      expect(await screen.findByText('Datos guardados')).toBeInTheDocument();
      expect(actualizar).toHaveBeenCalledWith({ telefono: '3009998877' });
      expect(screen.getByLabelText('Teléfono')).toHaveValue('3009998877');
      expect(screen.getByRole('button', { name: 'Guardar cambios' })).toBeDisabled();
      expect(actualizarUsuario).toHaveBeenCalledWith(actualizado);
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
          'El teléfono solo admite dígitos',
        ]),
      );
      await abrir();

      await usuario.clear(screen.getByLabelText('Teléfono'));
      await usuario.type(screen.getByLabelText('Teléfono'), '123');
      await usuario.click(screen.getByRole('button', { name: 'Guardar cambios' }));

      const alerta = await within(formularioContacto()).findByRole('alert');
      expect(alerta).toHaveTextContent('El teléfono debe tener entre 7 y 15 dígitos');
      expect(alerta).toHaveTextContent('El teléfono solo admite dígitos');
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
      expect(screen.getByLabelText('Contraseña actual')).toBeEnabled();

      await act(async function () {
        envio.resolver({ ...PERFIL, telefono: '30011122334' });
      });
      expect(await screen.findByText('Datos guardados')).toBeInTheDocument();
      expect(screen.getByLabelText('Teléfono')).toBeEnabled();
    });
  });

  describe('cambiar contraseña', function () {
    it('explica antes de enviar que cerrará todas las sesiones y quitará Google (D253)', async function () {
      await abrir();

      expect(
        within(formularioContrasena()).getByText(/cerraremos todas tus sesiones, también esta/),
      ).toHaveTextContent('quitaremos Google si lo tienes vinculado');
    });

    it('envía la actual y la nueva, cierra la sesión, lo avisa al entrar y no guarda la contraseña', async function () {
      const usuario = userEvent.setup();
      cambiar.mockResolvedValue(undefined);
      vi.mocked(obtenerPerfil).mockResolvedValue(crearPerfil(CLIENTE));
      guardarToken('token-anterior');
      const enrutador = renderizarConProveedor('/perfil');
      await screen.findByRole('form', { name: 'Cambiar contraseña' });

      await escribirContrasenas(usuario);
      await usuario.click(screen.getByRole('button', { name: 'Cambiar contraseña' }));

      expect(await screen.findByText(AVISO_CONTRASENA_CAMBIADA)).toBeInTheDocument();
      expect(enrutador.state.location.pathname).toBe('/iniciar-sesion');
      expect(haySesionGuardada()).toBe(false);
      expect(cambiar).toHaveBeenCalledWith({
        contrasenaActual: CONTRASENA_ACTUAL,
        contrasenaNueva: CONTRASENA_NUEVA,
      });
      const almacenado =
        JSON.stringify({ ...localStorage }) + JSON.stringify({ ...sessionStorage });
      expect(almacenado).not.toContain(CONTRASENA_NUEVA);
      expect(almacenado).not.toContain(CONTRASENA_ACTUAL);
    });

    it('desde la entrada central vuelve a /entrar con el mismo aviso', async function () {
      const usuario = userEvent.setup();
      cambiar.mockResolvedValue(undefined);
      vi.mocked(obtenerPerfil).mockResolvedValue(crearPerfil(CLIENTE));
      vi.stubGlobal(
        'fetch',
        vi.fn(function () {
          const status = cambiar.mock.calls.length > 0 ? 401 : 503;
          return Promise.resolve(new Response(null, { status }));
        }),
      );
      guardarEmpresaPestana('bodega');
      const enrutador = renderizarConProveedor('/perfil');
      try {
        await screen.findByRole('form', { name: 'Cambiar contraseña' });
        await escribirContrasenas(usuario);
        await usuario.click(
          within(formularioContrasena()).getByRole('button', { name: 'Cambiar contraseña' }),
        );

        expect(await screen.findByText(AVISO_CONTRASENA_CAMBIADA)).toBeInTheDocument();
        expect(enrutador.state.location.pathname).toBe('/entrar');
        expect(haySesionGuardada()).toBe(false);
      } finally {
        vi.unstubAllGlobals();
      }
    });

    it('no deja la contraseña en la caché de consultas ni de mutaciones', async function () {
      const usuario = userEvent.setup();
      cambiar.mockResolvedValue(undefined);
      const { QueryClient } = await import('@tanstack/react-query');
      const agregarConsulta = vi.spyOn(QueryClient.prototype, 'setQueryData');
      await abrir();

      await escribirContrasenas(usuario);
      await usuario.click(screen.getByRole('button', { name: 'Cambiar contraseña' }));
      await waitFor(function () {
        expect(cambiar).toHaveBeenCalled();
      });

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
      expect(formularioContrasena()).toBeVisible();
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
    });
  });

  describe('distribución responsive', function () {
    function contenedor() {
      return screen
        .getByRole('heading', { level: 1, name: 'Perfil' })
        .closest('.\\@container') as HTMLElement;
    }

    it('el título y el nombre forman el encabezado, también mientras carga', async function () {
      obtener.mockReturnValue(new Promise(function () {}));
      renderizarComo(CLIENTE, '/perfil');

      const encabezado = screen.getByRole('heading', { level: 1, name: 'Perfil' })
        .parentElement as HTMLElement;
      expect(encabezado.tagName).toBe('HEADER');
      expect(within(encabezado).getByText('Cliente Uno')).toBeInTheDocument();
      expect(screen.getByRole('status')).toHaveTextContent('Cargando tu perfil…');
      expect(screen.queryByRole('form')).not.toBeInTheDocument();
    });

    it('usa todo el ancho del área principal, que limita el diseño del cliente', async function () {
      await abrir();

      expect(contenedor()).toHaveClass('w-full');
      expect(contenedor().className).not.toMatch(/max-w-/);
      expect(screen.getByRole('main')).toHaveClass('mx-auto', 'max-w-6xl');
    });

    it('los formularios van en una columna en celular y en dos según el ancho disponible', async function () {
      await abrir();

      const cuadricula = formularioContacto().parentElement as HTMLElement;
      expect(cuadricula).toBe(formularioContrasena().parentElement);
      expect(cuadricula).toBe(formularioCorreo().parentElement);
      expect(cuadricula).toHaveClass(
        'grid',
        'grid-cols-1',
        '@2xl:grid-cols-2',
        '@5xl:grid-cols-3',
        'items-stretch',
      );
      expect(cuadricula.className).not.toMatch(/\b(sm|md|lg):grid-cols-/);
      expect(contenedor()).toContainElement(cuadricula);
    });

    it('las tarjetas crecen con su contenido y alinean las acciones al pie, sin alturas fijas', async function () {
      await abrir();

      for (const [formulario, boton] of [
        [formularioContacto(), 'Guardar cambios'],
        [formularioCorreo(), 'Cambiar correo'],
        [formularioContrasena(), 'Cambiar contraseña'],
      ] as const) {
        expect(formulario).toHaveClass('flex', 'flex-col', 'h-full', 'min-w-0');
        expect(formulario.className).not.toMatch(/\bmin-h-|\bh-\d|\bh-\[|\bmax-h-/);
        const acciones = within(formulario).getByRole('button', { name: boton })
          .parentElement as HTMLElement;
        expect(acciones).toHaveClass('mt-auto');
      }
    });

    it('los avisos y errores quedan dentro de su tarjeta, sobre las acciones', async function () {
      const usuario = userEvent.setup();
      cambiar.mockRejectedValue(new ErrorApi(400, ['La contraseña actual no es correcta']));
      await abrir();

      await escribirContrasenas(usuario);
      await usuario.click(screen.getByRole('button', { name: 'Cambiar contraseña' }));

      const alerta = await within(formularioContrasena()).findByRole('alert');
      const acciones = within(formularioContrasena()).getByRole('button', {
        name: 'Cambiar contraseña',
      }).parentElement as HTMLElement;
      expect(
        alerta.compareDocumentPosition(acciones) & Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
      expect(within(formularioContacto()).queryByRole('alert')).not.toBeInTheDocument();
    });
  });
});
