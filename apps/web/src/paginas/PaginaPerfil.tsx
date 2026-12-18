import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import type { PerfilPropio, SolicitudActualizarPerfil } from '@almacenity/tipos';
import { actualizarPerfilPropio, clavesSeguridad, obtenerPerfilPropio } from '../api/seguridad';
import { AvisoExito } from '../componentes/AvisoExito';
import { MensajeError } from '../componentes/MensajeError';
import { FormularioContrasena } from '../componentes/cuentas/FormularioContrasena';
import { FormularioCorreo } from '../componentes/cuentas/FormularioCorreo';
import { TarjetaGoogle } from '../componentes/cuentas/TarjetaGoogle';
import { TarjetaPromociones } from '../componentes/cuentas/TarjetaPromociones';
import { TarjetaSeparacion } from '../componentes/cuentas/TarjetaSeparacion';
import { CampoTexto } from '../componentes/formulario/CampoTexto';
import { ErroresApi } from '../componentes/formulario/ErroresApi';
import { CLASES_BOTON_PRINCIPAL } from '../componentes/formulario/estilos';
import { useSesion } from '../sesion/useSesion';
import { calcularCambios } from '../utilidades/cambios';
import { useTituloDocumento } from '../utilidades/useTituloDocumento';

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
        <FormularioContrasena origen="/perfil" className={CLASES_TARJETA} />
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
