import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import type { DatosActivacion, ResultadoActivacion } from '@almacenity/tipos';
import { ErrorApi } from '../../api/cliente';
import {
  activarCuenta,
  completarRestablecimiento,
  confirmarCambioCorreo,
  consultarActivacion,
  solicitarRestablecimiento,
} from '../../api/cuentas';
import { crearSesion } from '../../pruebas/sesion';
import { ContextoSesion, type ValorSesion } from '../../sesion/contexto';
import { RUTA_INICIAR_SESION } from '../../sesion/almacenamiento';
import { PaginaActivarCuenta } from './PaginaActivarCuenta';
import { PaginaConfirmarCorreo } from './PaginaConfirmarCorreo';
import { PaginaOlvideContrasena } from './PaginaOlvideContrasena';
import { PaginaRestablecerContrasena } from './PaginaRestablecerContrasena';
import { buscarEstado } from '../../pruebas/consultas';

vi.mock('../../api/cuentas', async function (importarOriginal) {
  const original = await importarOriginal<typeof import('../../api/cuentas')>();
  return {
    ...original,
    consultarActivacion: vi.fn(),
    activarCuenta: vi.fn(),
    solicitarRestablecimiento: vi.fn(),
    completarRestablecimiento: vi.fn(),
    confirmarCambioCorreo: vi.fn(),
  };
});

const consultar = vi.mocked(consultarActivacion);
const activar = vi.mocked(activarCuenta);
const solicitar = vi.mocked(solicitarRestablecimiento);
const completar = vi.mocked(completarRestablecimiento);
const confirmar = vi.mocked(confirmarCambioCorreo);

const TOKEN = 'a'.repeat(43);
const CONTRASENA = 'clave-nueva-segura';
const ENLACE = { codigoEmpresa: 'bodega', token: TOKEN };

const DATOS: DatosActivacion = {
  nombre: 'Persona invitada',
  correo: 'invitada@correo.co',
  identificadorEmpresa: 'supertoys',
  requiereMfa: false,
  textos: [
    { finalidad: 'terminos', version: 'terminos-v1', url: 'https://textos.prueba/terminos' },
    {
      finalidad: 'aviso_tratamiento',
      version: 'aviso-v1',
      url: 'https://textos.prueba/aviso',
    },
  ],
};

function renderizar(
  ruta: string,
  Pagina: () => React.ReactNode,
  entrada: string,
  sesion: ValorSesion = crearSesion(),
) {
  const enrutador = createMemoryRouter(
    [
      { path: ruta, Component: Pagina },
      {
        path: '/inicio',
        Component: function () {
          return <p>Inicio</p>;
        },
      },
      {
        path: RUTA_INICIAR_SESION,
        Component: function () {
          return <p>Verificación</p>;
        },
      },
    ],
    { initialEntries: [entrada] },
  );
  render(
    <ContextoSesion value={sesion}>
      <RouterProvider router={enrutador} />
    </ContextoSesion>,
  );
  return enrutador;
}

async function escribirContrasenas(
  usuario: ReturnType<typeof userEvent.setup>,
  confirmacion = CONTRASENA,
) {
  await usuario.type(screen.getByLabelText('Contraseña nueva'), CONTRASENA);
  await usuario.type(screen.getByLabelText('Confirma la contraseña'), confirmacion);
}

describe('páginas públicas de cuentas', function () {
  beforeEach(function () {
    consultar.mockReset();
    activar.mockReset();
    solicitar.mockReset();
    completar.mockReset();
    confirmar.mockReset();
  });

  describe('activar cuenta', function () {
    it('sin el token del fragmento no consulta y pide abrir el enlace completo', function () {
      renderizar('/activar-cuenta', PaginaActivarCuenta, '/activar-cuenta?empresa=bodega');

      expect(screen.getByText(/Abre el enlace completo que recibiste/)).toBeInTheDocument();
      expect(consultar).not.toHaveBeenCalled();
    });

    it('consulta con el código y el token, y exige aceptar ambos textos antes de activar', async function () {
      consultar.mockResolvedValue(DATOS);
      const usuario = userEvent.setup();
      renderizar('/activar-cuenta', PaginaActivarCuenta, `/activar-cuenta?empresa=bodega#${TOKEN}`);

      expect(await screen.findByLabelText('Nombre')).toHaveValue('Persona invitada');
      expect(consultar).toHaveBeenCalledWith(ENLACE);
      expect(screen.getByLabelText('Correo de acceso')).toHaveAttribute('readonly');
      expect(screen.getByRole('link', { name: 'Leer los términos y condiciones' })).toHaveAttribute(
        'href',
        'https://textos.prueba/terminos',
      );
      await escribirContrasenas(usuario);
      const boton = screen.getByRole('button', { name: 'Activar cuenta' });
      expect(boton).toBeDisabled();
      await usuario.click(screen.getByLabelText('Acepto los términos y condiciones'));
      expect(boton).toBeDisabled();
      await usuario.click(
        screen.getByLabelText('Acepto el aviso de tratamiento de datos personales'),
      );
      expect(boton).toBeEnabled();
    });

    it('envía las versiones aceptadas y, si falta el segundo factor, lleva a la verificación', async function () {
      consultar.mockResolvedValue({ ...DATOS, requiereMfa: true });
      const resultado: ResultadoActivacion = {
        codigoEmpresa: 'bodega',
        mfa: { token: 'ingreso', venceEn: '2026-12-07T12:10:00.000Z', requiere: 'enrolamiento' },
      };
      activar.mockResolvedValue(resultado);
      const aplicarResultadoCentral = vi.fn().mockResolvedValue('mfa');
      const usuario = userEvent.setup();
      const enrutador = renderizar(
        '/activar-cuenta',
        PaginaActivarCuenta,
        `/activar-cuenta?empresa=bodega#${TOKEN}`,
        crearSesion({ aplicarResultadoCentral }),
      );

      await screen.findByLabelText('Nombre');
      expect(screen.getByText(/configurarás la verificación en dos pasos/)).toBeInTheDocument();
      await usuario.type(screen.getByLabelText('Nombre de usuario'), 'Sofia');
      expect(screen.getByText(/Entrarás como sofia@supertoys/)).toBeInTheDocument();
      await escribirContrasenas(usuario);
      await usuario.click(screen.getByLabelText('Acepto los términos y condiciones'));
      await usuario.click(
        screen.getByLabelText('Acepto el aviso de tratamiento de datos personales'),
      );
      await usuario.click(screen.getByRole('button', { name: 'Activar cuenta' }));

      expect(await screen.findByText('Verificación')).toBeInTheDocument();
      expect(activar).toHaveBeenCalledWith({
        ...ENLACE,
        nombre: 'Persona invitada',
        nombreUsuario: 'Sofia',
        contrasena: CONTRASENA,
        aceptaciones: { terminos: 'terminos-v1', avisoTratamiento: 'aviso-v1' },
      });
      expect(aplicarResultadoCentral).toHaveBeenCalledWith(resultado);
      expect(enrutador.state.location.pathname).toBe(RUTA_INICIAR_SESION);
    });

    it('si la confirmación no coincide no envía', async function () {
      consultar.mockResolvedValue(DATOS);
      const usuario = userEvent.setup();
      renderizar('/activar-cuenta', PaginaActivarCuenta, `/activar-cuenta?empresa=bodega#${TOKEN}`);

      await screen.findByLabelText('Nombre');
      await usuario.type(screen.getByLabelText('Nombre de usuario'), 'sofia');
      await escribirContrasenas(usuario, 'otra-clave-distinta');
      await usuario.click(screen.getByLabelText('Acepto los términos y condiciones'));
      await usuario.click(
        screen.getByLabelText('Acepto el aviso de tratamiento de datos personales'),
      );
      await usuario.click(screen.getByRole('button', { name: 'Activar cuenta' }));

      expect(activar).not.toHaveBeenCalled();
    });

    it('un enlace usado o vencido muestra el error de la api', async function () {
      consultar.mockRejectedValue(new ErrorApi(400, ['El enlace no es válido o ya venció']));
      renderizar('/activar-cuenta', PaginaActivarCuenta, `/activar-cuenta?empresa=bodega#${TOKEN}`);

      expect(await screen.findByRole('alert')).toHaveTextContent(
        'El enlace no es válido o ya venció',
      );
      expect(screen.queryByLabelText('Nombre')).not.toBeInTheDocument();
    });
  });

  describe('restablecer contraseña', function () {
    it('pide el restablecimiento con código y correo y muestra la respuesta genérica', async function () {
      solicitar.mockResolvedValue({ mensaje: 'Si la cuenta existe, enviamos un enlace.' });
      const usuario = userEvent.setup();
      renderizar('/olvide-mi-contrasena', PaginaOlvideContrasena, '/olvide-mi-contrasena');

      await usuario.type(screen.getByLabelText('Empresa'), ' bodega ');
      await usuario.type(screen.getByLabelText('Correo'), 'persona@correo.co');
      await usuario.click(screen.getByRole('button', { name: 'Enviar enlace' }));

      expect(await buscarEstado()).toHaveTextContent('Si la cuenta existe, enviamos un enlace.');
      expect(solicitar).toHaveBeenCalledWith({
        codigoEmpresa: 'bodega',
        correo: 'persona@correo.co',
      });
    });

    it('completa con el enlace y avisa que se cerraron las sesiones', async function () {
      completar.mockResolvedValue({ codigoEmpresa: 'bodega', mfa: null });
      const usuario = userEvent.setup();
      renderizar(
        '/restablecer-contrasena',
        PaginaRestablecerContrasena,
        `/restablecer-contrasena?empresa=bodega#${TOKEN}`,
      );

      await escribirContrasenas(usuario);
      await usuario.click(screen.getByRole('button', { name: 'Guardar contraseña' }));

      expect(await buscarEstado()).toHaveTextContent('se cerraron tus sesiones abiertas');
      expect(completar).toHaveBeenCalledWith({ ...ENLACE, contrasena: CONTRASENA });
      expect(screen.getByRole('link', { name: 'Ir a «Iniciar sesión»' })).toHaveAttribute(
        'href',
        '/iniciar-sesion?empresa=bodega',
      );
    });

    it('trae la empresa escrita si viene en la dirección', function () {
      renderizar(
        '/olvide-mi-contrasena',
        PaginaOlvideContrasena,
        '/olvide-mi-contrasena?empresa=bodega',
      );

      expect(screen.getByLabelText('Empresa')).toHaveValue('bodega');
    });

    it('si la cuenta exige verificación en dos pasos, continúa con ella', async function () {
      const mfa = {
        token: '1.ingreso',
        venceEn: '2027-01-01T00:00:00Z',
        requiere: 'verificacion' as const,
      };
      completar.mockResolvedValue({ codigoEmpresa: 'bodega', mfa });
      const aplicarResultadoCentral = vi.fn().mockResolvedValue('mfa');
      const usuario = userEvent.setup();
      renderizar(
        '/restablecer-contrasena',
        PaginaRestablecerContrasena,
        `/restablecer-contrasena?empresa=bodega#${TOKEN}`,
        crearSesion({ aplicarResultadoCentral }),
      );

      await escribirContrasenas(usuario);
      await usuario.click(screen.getByRole('button', { name: 'Guardar contraseña' }));

      expect(await screen.findByText('Verificación')).toBeInTheDocument();
      expect(aplicarResultadoCentral).toHaveBeenCalledWith({ codigoEmpresa: 'bodega', mfa });
    });

    it('un enlace rechazado muestra el error y limpia las contraseñas', async function () {
      completar.mockRejectedValue(new ErrorApi(400, ['El enlace no es válido o ya venció']));
      const usuario = userEvent.setup();
      renderizar(
        '/restablecer-contrasena',
        PaginaRestablecerContrasena,
        `/restablecer-contrasena?empresa=bodega#${TOKEN}`,
      );

      await escribirContrasenas(usuario);
      await usuario.click(screen.getByRole('button', { name: 'Guardar contraseña' }));

      expect(await screen.findByRole('alert')).toHaveTextContent(
        'El enlace no es válido o ya venció',
      );
      expect(screen.getByLabelText('Contraseña nueva')).toHaveValue('');
    });
  });

  describe('confirmar correo nuevo', function () {
    it('confirma solo cuando la persona lo pide', async function () {
      confirmar.mockResolvedValue({ mensaje: 'Tu correo de acceso cambió.' });
      const usuario = userEvent.setup();
      renderizar(
        '/confirmar-correo',
        PaginaConfirmarCorreo,
        `/confirmar-correo?empresa=bodega#${TOKEN}`,
      );

      expect(confirmar).not.toHaveBeenCalled();
      await usuario.click(screen.getByRole('button', { name: 'Confirmar correo nuevo' }));

      expect(await buscarEstado()).toHaveTextContent('Tu correo de acceso cambió.');
      expect(confirmar).toHaveBeenCalledWith(ENLACE);
    });
  });
});
