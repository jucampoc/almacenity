import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { flushSync } from 'react-dom';
import { useNavigate } from 'react-router';
import type { PerfilPropio, SolicitudActualizarPerfil } from '@almacenity/tipos';
import {
  actualizarPerfilPropio,
  cambiarContrasenaPropia,
  clavesSeguridad,
  obtenerPerfilPropio,
} from '../api/seguridad';
import { AvisoExito } from '../componentes/AvisoExito';
import { MensajeError } from '../componentes/MensajeError';
import { FormularioCorreo } from '../componentes/cuentas/FormularioCorreo';
import { TarjetaGoogle } from '../componentes/cuentas/TarjetaGoogle';
import { TarjetaPromociones } from '../componentes/cuentas/TarjetaPromociones';
import { TarjetaSeparacion } from '../componentes/cuentas/TarjetaSeparacion';
import { CampoTexto } from '../componentes/formulario/CampoTexto';
import { ErroresApi } from '../componentes/formulario/ErroresApi';
import { CLASES_BOTON_PRINCIPAL } from '../componentes/formulario/estilos';
import { AVISO_CONTRASENA_CAMBIADA, type EstadoInicioSesion } from '../rutas/navegacion';
import { rutaDeEntrada } from '../sesion/almacenamiento';
import { useSesion } from '../sesion/useSesion';
import { calcularCambios } from '../utilidades/cambios';
import { useTituloDocumento } from '../utilidades/useTituloDocumento';

const MENSAJE_CONTRASENAS_DISTINTAS = 'La confirmación no coincide con la contraseña nueva';

const CLASES_TARJETA =
  'flex h-full min-w-0 flex-col gap-4 rounded-lg border border-borde bg-superficie p-4 md:p-6';
const CLASES_ACCIONES = 'mt-auto flex flex-col gap-3 sm:flex-row sm:items-center';

function FormularioContacto({ perfil }: { perfil: PerfilPropio }) {
  const clienteConsultas = useQueryClient();
  const { actualizarUsuario } = useSesion();
  const [base, asignarBase] = useState({ telefono: perfil.telefono ?? '' });
  const [telefono, asignarTelefono] = useState(base.telefono);
  const cambios = calcularCambios(base, { telefono: telefono.trim() });
  const hayCambios = Object.keys(cambios).length > 0 && telefono.trim() !== '';

  const mutacion = useMutation({
    mutationFn: function (solicitud: SolicitudActualizarPerfil) {
      return actualizarPerfilPropio(solicitud);
    },
    onSuccess: function (actualizado) {
      const siguiente = { telefono: actualizado.telefono ?? '' };
      asignarBase(siguiente);
      asignarTelefono(siguiente.telefono);
      clienteConsultas.setQueryData(clavesSeguridad.perfilPropio, actualizado);
      actualizarUsuario(actualizado);
    },
  });

  function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    mutacion.mutate({ telefono: telefono.trim() });
  }

  return (
    <form onSubmit={enviar} aria-labelledby="titulo-contacto" className={CLASES_TARJETA}>
      <h2 id="titulo-contacto" className="text-cuerpo-destacado font-semibold text-texto">
        Datos de contacto
      </h2>
      <fieldset disabled={mutacion.isPending} className="flex flex-col gap-4">
        <CampoTexto
          id="perfil-telefono"
          etiqueta="Teléfono"
          ayuda="Solo dígitos, entre 7 y 15."
          type="tel"
          inputMode="numeric"
          autoComplete="tel"
          maxLength={15}
          value={telefono}
          onChange={function (evento) {
            asignarTelefono(evento.target.value);
            mutacion.reset();
          }}
        />
      </fieldset>
      <ErroresApi error={mutacion.error} />
      {mutacion.isSuccess && <AvisoExito mensaje="Datos guardados" />}
      <div className={CLASES_ACCIONES}>
        <button
          type="submit"
          disabled={!hayCambios || mutacion.isPending}
          className={CLASES_BOTON_PRINCIPAL}
        >
          {mutacion.isPending ? 'Guardando…' : 'Guardar cambios'}
        </button>
      </div>
    </form>
  );
}

function FormularioContrasena() {
  const navegar = useNavigate();
  const { cerrarSesion } = useSesion();
  const [actual, asignarActual] = useState('');
  const [nueva, asignarNueva] = useState('');
  const [confirmacion, asignarConfirmacion] = useState('');
  const [errorConfirmacion, asignarErrorConfirmacion] = useState('');
  const [enviando, asignarEnviando] = useState(false);
  const [error, asignarError] = useState<unknown>(null);

  function limpiarEstado() {
    asignarError(null);
  }

  async function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    limpiarEstado();
    if (nueva !== confirmacion) {
      asignarErrorConfirmacion(MENSAJE_CONTRASENAS_DISTINTAS);
      return;
    }
    asignarErrorConfirmacion('');
    asignarEnviando(true);
    try {
      await cambiarContrasenaPropia({ contrasenaActual: actual, contrasenaNueva: nueva });
    } catch (motivo) {
      asignarError(motivo);
      asignarEnviando(false);
      return;
    }
    const destino = rutaDeEntrada();
    const estado: EstadoInicioSesion = { origen: '/perfil', aviso: AVISO_CONTRASENA_CAMBIADA };
    flushSync(cerrarSesion);
    navegar(destino, { replace: true, state: estado });
  }

  return (
    <form
      onSubmit={function (evento) {
        void enviar(evento);
      }}
      aria-labelledby="titulo-contrasena"
      className={CLASES_TARJETA}
    >
      <h2 id="titulo-contrasena" className="text-cuerpo-destacado font-semibold text-texto">
        Cambiar contraseña
      </h2>
      <p className="text-cuerpo text-texto">
        Al cambiarla cerraremos todas tus sesiones, también esta, y quitaremos Google si lo tienes
        vinculado. Después podrás vincularlo otra vez.
      </p>
      <fieldset disabled={enviando} className="flex flex-col gap-4">
        <CampoTexto
          id="contrasena-actual"
          etiqueta="Contraseña actual"
          type="password"
          autoComplete="current-password"
          required
          value={actual}
          onChange={function (evento) {
            asignarActual(evento.target.value);
            limpiarEstado();
          }}
        />
        <CampoTexto
          id="contrasena-nueva"
          etiqueta="Contraseña nueva"
          ayuda="Entre 8 y 72 caracteres."
          type="password"
          autoComplete="new-password"
          required
          minLength={8}
          maxLength={72}
          value={nueva}
          onChange={function (evento) {
            asignarNueva(evento.target.value);
            asignarErrorConfirmacion('');
            limpiarEstado();
          }}
        />
        <CampoTexto
          id="contrasena-confirmacion"
          etiqueta="Confirma la contraseña nueva"
          type="password"
          autoComplete="new-password"
          required
          maxLength={72}
          error={errorConfirmacion}
          value={confirmacion}
          onChange={function (evento) {
            asignarConfirmacion(evento.target.value);
            asignarErrorConfirmacion('');
            limpiarEstado();
          }}
        />
      </fieldset>
      <ErroresApi error={error} />
      <div className={CLASES_ACCIONES}>
        <button type="submit" disabled={enviando} className={CLASES_BOTON_PRINCIPAL}>
          {enviando ? 'Cambiando…' : 'Cambiar contraseña'}
        </button>
      </div>
    </form>
  );
}

export function PaginaPerfil() {
  useTituloDocumento('Perfil');
  const { usuario } = useSesion();
  const consulta = useQuery({
    queryKey: clavesSeguridad.perfilPropio,
    queryFn: obtenerPerfilPropio,
  });

  let contenido;
  if (consulta.isPending) {
    contenido = (
      <p role="status" className="text-texto-suave">
        Cargando tu perfil…
      </p>
    );
  } else if (consulta.isError) {
    contenido = (
      <MensajeError
        error={consulta.error}
        alReintentar={function () {
          void consulta.refetch();
        }}
      />
    );
  } else {
    contenido = (
      <div className="grid grid-cols-1 items-stretch gap-4 @2xl:grid-cols-2 @5xl:grid-cols-3 md:gap-6">
        <FormularioContacto perfil={consulta.data} />
        <FormularioCorreo perfil={consulta.data} className={CLASES_TARJETA} />
        <FormularioContrasena />
        <TarjetaGoogle className={CLASES_TARJETA} />
        <TarjetaPromociones className={CLASES_TARJETA} />
        <TarjetaSeparacion className={CLASES_TARJETA} />
      </div>
    );
  }

  return (
    <div className="@container flex w-full flex-col gap-4 md:gap-6">
      <header className="flex flex-col gap-1">
        <h1 className="text-titulo font-bold text-texto">Perfil</h1>
        {usuario && <p className="text-cuerpo-destacado text-texto-suave">{usuario.nombre}</p>}
      </header>
      {contenido}
    </div>
  );
}
