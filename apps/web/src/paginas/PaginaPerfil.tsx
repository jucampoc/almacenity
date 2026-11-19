import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import type { PerfilPropio, SolicitudActualizarPerfil } from '@almacenity/tipos';
import {
  actualizarPerfilPropio,
  cambiarContrasenaPropia,
  clavesSeguridad,
  obtenerPerfilPropio,
} from '../api/seguridad';
import { AvisoExito } from '../componentes/AvisoExito';
import { MensajeError } from '../componentes/MensajeError';
import { CampoTexto } from '../componentes/formulario/CampoTexto';
import { ErroresApi } from '../componentes/formulario/ErroresApi';
import { CLASES_BOTON_PRINCIPAL } from '../componentes/formulario/estilos';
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
  const [base, asignarBase] = useState({ telefono: perfil.telefono, correo: perfil.correo ?? '' });
  const [telefono, asignarTelefono] = useState(base.telefono);
  const [correo, asignarCorreo] = useState(base.correo);
  const cambios = calcularCambios(base, { telefono: telefono.trim(), correo: correo.trim() });
  const hayCambios = Object.keys(cambios).length > 0;

  const mutacion = useMutation({
    mutationFn: function (solicitud: SolicitudActualizarPerfil) {
      return actualizarPerfilPropio(solicitud);
    },
    onSuccess: function (actualizado) {
      const siguiente = { telefono: actualizado.telefono, correo: actualizado.correo ?? '' };
      asignarBase(siguiente);
      asignarTelefono(siguiente.telefono);
      asignarCorreo(siguiente.correo);
      clienteConsultas.setQueryData(clavesSeguridad.perfilPropio, actualizado);
      actualizarUsuario(actualizado);
    },
  });

  function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const solicitud: SolicitudActualizarPerfil = {};
    if (cambios.telefono !== undefined) {
      solicitud.telefono = cambios.telefono;
    }
    if (cambios.correo !== undefined) {
      solicitud.correo = cambios.correo === '' ? null : cambios.correo;
    }
    mutacion.mutate(solicitud);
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
          ayuda="Con este número inicias sesión. Solo dígitos, entre 7 y 15."
          type="tel"
          inputMode="numeric"
          autoComplete="tel"
          required
          maxLength={15}
          value={telefono}
          onChange={function (evento) {
            asignarTelefono(evento.target.value);
            mutacion.reset();
          }}
        />
        <CampoTexto
          id="perfil-correo"
          etiqueta="Correo (opcional)"
          ayuda="Déjalo vacío para quitarlo."
          type="email"
          autoComplete="email"
          maxLength={150}
          value={correo}
          onChange={function (evento) {
            asignarCorreo(evento.target.value);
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
  const [actual, asignarActual] = useState('');
  const [nueva, asignarNueva] = useState('');
  const [confirmacion, asignarConfirmacion] = useState('');
  const [errorConfirmacion, asignarErrorConfirmacion] = useState('');
  const [enviando, asignarEnviando] = useState(false);
  const [error, asignarError] = useState<unknown>(null);
  const [exito, asignarExito] = useState(false);

  function limpiarEstado() {
    asignarError(null);
    asignarExito(false);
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
      asignarActual('');
      asignarNueva('');
      asignarConfirmacion('');
      asignarExito(true);
    } catch (motivo) {
      asignarError(motivo);
    } finally {
      asignarEnviando(false);
    }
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
      {exito && <AvisoExito mensaje="Contraseña actualizada" />}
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
      <div className="grid grid-cols-1 items-stretch gap-4 @2xl:grid-cols-2 md:gap-6">
        <FormularioContacto perfil={consulta.data} />
        <FormularioContrasena />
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
