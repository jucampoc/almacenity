import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  clavesSeparacion,
  confirmarSeparacion,
  consultarSeparacion,
  solicitarSeparacion,
} from '../../api/compra';
import { formatearFechaHora } from '../../utilidades/fechas';
import { MensajeError } from '../MensajeError';
import { CampoTexto } from '../formulario/CampoTexto';
import { ErroresApi } from '../formulario/ErroresApi';
import { CLASES_BOTON_PRINCIPAL, CLASES_BOTON_SECUNDARIO } from '../formulario/estilos';

function ConfirmarSolicitud() {
  const clienteConsultas = useQueryClient();
  const [codigo, asignarCodigo] = useState('');
  const confirmacion = useMutation({
    mutationFn: confirmarSeparacion,
    onSuccess: function () {
      return clienteConsultas.invalidateQueries({ queryKey: clavesSeparacion.estado });
    },
  });
  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={function (evento: FormEvent<HTMLFormElement>) {
        evento.preventDefault();
        confirmacion.mutate(codigo.trim());
      }}
    >
      <p className="text-cuerpo text-texto">
        Falta confirmar tu solicitud. Escribe el código que enviamos a tu correo de acceso; vence en
        10 minutos. Mientras no lo confirmes, tu perfil sigue igual.
      </p>
      <CampoTexto
        id="separacion-codigo"
        etiqueta="Código de confirmación"
        inputMode="numeric"
        autoComplete="one-time-code"
        pattern="[0-9]{6}"
        maxLength={6}
        required
        value={codigo}
        onChange={function (evento) {
          asignarCodigo(evento.target.value);
          confirmacion.reset();
        }}
      />
      <ErroresApi error={confirmacion.error} />
      <button type="submit" disabled={confirmacion.isPending} className={CLASES_BOTON_PRINCIPAL}>
        {confirmacion.isPending ? 'Confirmando…' : 'Confirmar la solicitud'}
      </button>
    </form>
  );
}

function PedirSeparacion({ otraVez }: { otraVez: boolean }) {
  const clienteConsultas = useQueryClient();
  const [contrasena, asignarContrasena] = useState('');
  const [confirmo, asignarConfirmo] = useState(false);
  const solicitud = useMutation({
    mutationFn: solicitarSeparacion,
    onSuccess: function () {
      asignarConfirmo(false);
      return clienteConsultas.invalidateQueries({ queryKey: clavesSeparacion.estado });
    },
    onSettled: function () {
      asignarContrasena('');
    },
  });
  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={function (evento: FormEvent<HTMLFormElement>) {
        evento.preventDefault();
        solicitud.mutate(contrasena);
      }}
    >
      <label className="flex min-h-12 items-start gap-3 text-cuerpo text-texto">
        <input
          type="checkbox"
          required
          checked={confirmo}
          onChange={function (evento) {
            asignarConfirmo(evento.target.checked);
          }}
          className="mt-0.5 size-5 shrink-0 accent-primario"
        />
        Quiero separar este perfil de mi cuenta y entiendo que dejaré de ver sus pedidos.
      </label>
      <CampoTexto
        id="separacion-contrasena"
        etiqueta="Tu contraseña actual"
        type="password"
        autoComplete="current-password"
        maxLength={72}
        required
        value={contrasena}
        onChange={function (evento) {
          asignarContrasena(evento.target.value);
          solicitud.reset();
        }}
      />
      <ErroresApi error={solicitud.error} />
      <button
        type="submit"
        disabled={!confirmo || contrasena === '' || solicitud.isPending}
        className={CLASES_BOTON_SECUNDARIO}
      >
        {solicitud.isPending
          ? 'Enviando…'
          : otraVez
            ? 'Enviar un código nuevo'
            : 'Solicitar la separación'}
      </button>
    </form>
  );
}

export function TarjetaSeparacion({ className }: { className: string }) {
  const consulta = useQuery({
    queryKey: clavesSeparacion.estado,
    queryFn: consultarSeparacion,
    retry: false,
  });

  let contenido;
  if (consulta.isPending) {
    contenido = (
      <p role="status" className="text-texto-suave">
        Cargando…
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
  } else if (!consulta.data.conPerfil) {
    contenido = (
      <p className="text-cuerpo text-texto-suave">Tu cuenta no tiene un perfil de cliente.</p>
    );
  } else if (consulta.data.estado === 'en_revision') {
    contenido = (
      <p role="status" className="text-cuerpo text-texto">
        Confirmaste la solicitud
        {consulta.data.confirmadaEn && ` el ${formatearFechaHora(consulta.data.confirmadaEn)}`}. El
        soporte la está revisando y tu perfil sigue igual hasta que termine.
      </p>
    );
  } else {
    const sinConfirmar = consulta.data.estado === 'sin_confirmar';
    contenido = (
      <>
        <p className="text-cuerpo text-texto">
          Si este perfil no es tuyo, pide que lo separen de tu cuenta. Los pedidos se quedan en el
          perfil y el soporte revisa cada solicitud.
        </p>
        {sinConfirmar && <ConfirmarSolicitud />}
        <PedirSeparacion otraVez={sinConfirmar} />
      </>
    );
  }

  return (
    <section aria-labelledby="titulo-separacion" className={className}>
      <h2 id="titulo-separacion" className="text-cuerpo-destacado font-semibold text-texto">
        Este perfil no es mío
      </h2>
      {contenido}
    </section>
  );
}
