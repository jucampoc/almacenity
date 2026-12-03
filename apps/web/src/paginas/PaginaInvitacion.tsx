import { useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { aceptarInvitacion } from '../api/seguridad';
import { CampoTexto } from '../componentes/formulario/CampoTexto';
import { ErroresApi } from '../componentes/formulario/ErroresApi';
import { CLASES_BOTON_PRINCIPAL } from '../componentes/formulario/estilos';
import type { EstadoInicioSesion } from '../rutas/navegacion';
import { useTituloDocumento } from '../utilidades/useTituloDocumento';

const MENSAJE_CONFIRMACION = 'Las contraseñas no coinciden';

export function PaginaInvitacion() {
  useTituloDocumento('Activar cuenta de Administrador de la empresa');
  const navegar = useNavigate();
  const ubicacion = useLocation();
  const [token] = useState(ubicacion.hash.replace(/^#/, ''));
  const [nombre, asignarNombre] = useState('');
  const [telefono, asignarTelefono] = useState('');
  const [contrasena, asignarContrasena] = useState('');
  const [confirmacion, asignarConfirmacion] = useState('');
  const [errorConfirmacion, asignarErrorConfirmacion] = useState<string | undefined>();
  const [enviando, asignarEnviando] = useState(false);
  const [error, asignarError] = useState<unknown>(null);

  if (!token) {
    return (
      <main className="flex min-h-dvh items-center justify-center bg-fondo px-4 py-8">
        <div className="w-full max-w-sm rounded-lg border border-borde bg-superficie p-6 text-center">
          <h1 className="mb-4 text-titulo text-texto">Enlace incompleto</h1>
          <p className="text-cuerpo text-texto-suave">
            Abre el enlace completo que recibiste en tu teléfono o pide una invitación nueva.
          </p>
          <Link
            to="/iniciar-sesion"
            className="mt-6 block text-cuerpo font-semibold text-texto-primario underline"
          >
            Iniciar sesión
          </Link>
        </div>
      </main>
    );
  }

  async function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    asignarError(null);
    if (contrasena !== confirmacion) {
      asignarErrorConfirmacion(MENSAJE_CONFIRMACION);
      return;
    }
    asignarErrorConfirmacion(undefined);
    asignarEnviando(true);
    try {
      await aceptarInvitacion({
        token,
        nombre: nombre.trim(),
        telefono: telefono.trim(),
        contrasena,
      });
      const estado: EstadoInicioSesion = { origen: '/', telefono: telefono.trim() };
      navegar('/iniciar-sesion', { replace: true, state: estado });
    } catch (motivo) {
      asignarError(motivo);
      asignarEnviando(false);
    }
  }

  return (
    <main className="flex min-h-dvh items-center justify-center bg-fondo px-4 py-8">
      <div className="w-full max-w-sm rounded-lg border border-borde bg-superficie p-6">
        <img
          src="/logo-completo.webp"
          alt="Almacenity"
          width={120}
          height={96}
          className="mx-auto mb-2"
        />
        <h1 className="mb-2 text-center text-titulo text-texto">
          Activar cuenta de Administrador de la empresa
        </h1>
        <p className="mb-6 text-center text-cuerpo-pequeno text-texto-suave">
          Usa el teléfono en el que recibiste la invitación y elige tu contraseña.
        </p>
        <form
          className="flex flex-col gap-4"
          onSubmit={function (evento) {
            void enviar(evento);
          }}
        >
          <CampoTexto
            id="nombre"
            etiqueta="Nombre"
            name="nombre"
            autoComplete="name"
            required
            value={nombre}
            onChange={function (evento) {
              asignarNombre(evento.target.value);
            }}
          />
          <CampoTexto
            id="telefono"
            etiqueta="Teléfono"
            name="telefono"
            type="tel"
            inputMode="numeric"
            autoComplete="tel"
            required
            value={telefono}
            onChange={function (evento) {
              asignarTelefono(evento.target.value);
            }}
          />
          <CampoTexto
            id="contrasena"
            etiqueta="Contraseña"
            name="contrasena"
            type="password"
            autoComplete="new-password"
            ayuda="Entre 8 y 72 caracteres"
            required
            value={contrasena}
            onChange={function (evento) {
              asignarContrasena(evento.target.value);
            }}
          />
          <CampoTexto
            id="confirmacion"
            etiqueta="Confirma la contraseña"
            name="confirmacion"
            type="password"
            autoComplete="new-password"
            required
            error={errorConfirmacion}
            value={confirmacion}
            onChange={function (evento) {
              asignarConfirmacion(evento.target.value);
              asignarErrorConfirmacion(undefined);
            }}
          />
          <ErroresApi error={error} />
          <button type="submit" disabled={enviando} className={CLASES_BOTON_PRINCIPAL}>
            {enviando ? 'Activando…' : 'Activar cuenta'}
          </button>
        </form>
      </div>
    </main>
  );
}
