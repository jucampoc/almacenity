import { useMutation } from '@tanstack/react-query';
import { RotateCcw, Send, XCircle } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import type { UsuarioResumen } from '@almacenity/tipos';
import {
  iniciarRestablecimiento,
  reenviarInvitacion,
  revocarInvitacion,
  type AlcanceCuentas,
} from '../../api/cuentas';
import { AvisoExito } from '../AvisoExito';
import { CampoTexto } from '../formulario/CampoTexto';
import { ErroresApi } from '../formulario/ErroresApi';
import {
  CLASES_BOTON_PELIGRO,
  CLASES_BOTON_PRINCIPAL,
  CLASES_BOTON_SECUNDARIO,
} from '../formulario/estilos';
import { TAMANO_ICONO } from '../iconos';

const CLASES_TARJETA =
  'flex flex-col gap-4 rounded-lg border border-borde bg-superficie p-4 md:p-6';

interface PropiedadesAccionesCuenta {
  usuario: UsuarioResumen;
  alcance: AlcanceCuentas;
  alActualizar: () => Promise<void> | void;
}

function InvitacionPendiente({ usuario, alcance, alActualizar }: PropiedadesAccionesCuenta) {
  const [correo, asignarCorreo] = useState(usuario.correo ?? '');
  const [aviso, asignarAviso] = useState<string | null>(null);
  const [correccionPedida, asignarCorreccionPedida] = useState(false);

  const reenvio = useMutation({
    mutationFn: function (corregido: string | undefined) {
      return reenviarInvitacion(alcance, usuario.id, corregido);
    },
    onSuccess: function (respuesta, corregido) {
      if (corregido) {
        asignarCorreccionPedida(true);
      }
      asignarAviso(respuesta.mensaje);
    },
  });

  const revocacion = useMutation({
    mutationFn: function () {
      return revocarInvitacion(alcance, usuario.id);
    },
    onSuccess: async function () {
      asignarAviso('La invitación quedó sin efecto. Puedes enviar una nueva cuando quieras.');
      await alActualizar();
    },
  });

  function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    asignarAviso(null);
    revocacion.reset();
    const escrito = correo.trim();
    reenvio.mutate(
      escrito && (correccionPedida || escrito !== usuario.correo) ? escrito : undefined,
    );
  }

  const ocupado = reenvio.isPending || revocacion.isPending;

  return (
    <form onSubmit={enviar} aria-labelledby="titulo-invitacion" className={CLASES_TARJETA}>
      <h2 id="titulo-invitacion" className="text-cuerpo-destacado font-semibold text-texto">
        Invitación pendiente
      </h2>
      <p className="text-cuerpo text-texto-suave">
        La cuenta se activa cuando la persona abre el enlace, elige su contraseña y acepta los
        términos. Si el correo estaba mal, corrígelo y reenvía la invitación.
      </p>
      <CampoTexto
        id="correo-invitacion"
        etiqueta="Correo de la invitación"
        type="email"
        required
        maxLength={150}
        value={correo}
        onChange={function (evento) {
          asignarCorreo(evento.target.value);
        }}
      />
      <ErroresApi error={reenvio.error ?? revocacion.error} />
      {aviso && <AvisoExito mensaje={aviso} />}
      <div className="flex flex-col gap-3 sm:flex-row">
        <button type="submit" disabled={ocupado} className={CLASES_BOTON_PRINCIPAL}>
          <Send size={TAMANO_ICONO.control} aria-hidden="true" />
          {reenvio.isPending ? 'Enviando…' : 'Reenviar invitación'}
        </button>
        <button
          type="button"
          disabled={ocupado}
          className={CLASES_BOTON_PELIGRO}
          onClick={function () {
            asignarAviso(null);
            reenvio.reset();
            revocacion.mutate();
          }}
        >
          <XCircle size={TAMANO_ICONO.control} aria-hidden="true" />
          {revocacion.isPending ? 'Anulando…' : 'Anular invitación'}
        </button>
      </div>
    </form>
  );
}

function Restablecimiento({ usuario, alcance }: PropiedadesAccionesCuenta) {
  const mutacion = useMutation({
    mutationFn: function () {
      return iniciarRestablecimiento(alcance, usuario.id);
    },
  });

  return (
    <section aria-labelledby="titulo-restablecer" className={CLASES_TARJETA}>
      <h2 id="titulo-restablecer" className="text-cuerpo-destacado font-semibold text-texto">
        Restablecer contraseña
      </h2>
      <p className="text-cuerpo text-texto-suave">
        Enviaremos al correo verificado de {usuario.nombre} un enlace de un solo uso, válido por una
        hora, para que elija una contraseña nueva. Nadie más la ve.
      </p>
      {!usuario.correoVerificado && (
        <p className="text-cuerpo-pequeno text-advertencia-texto">
          Esta cuenta no tiene un correo verificado: no recibirá el enlace.
        </p>
      )}
      <ErroresApi error={mutacion.error} />
      {mutacion.isSuccess && <AvisoExito mensaje={mutacion.data.mensaje} />}
      <div>
        <button
          type="button"
          disabled={mutacion.isPending}
          className={CLASES_BOTON_SECUNDARIO}
          onClick={function () {
            mutacion.mutate();
          }}
        >
          <RotateCcw size={TAMANO_ICONO.control} aria-hidden="true" />
          {mutacion.isPending ? 'Enviando…' : 'Enviar enlace de restablecimiento'}
        </button>
      </div>
    </section>
  );
}

export function AccionesCuenta(propiedades: PropiedadesAccionesCuenta) {
  const { usuario } = propiedades;
  if (usuario.clase === 'cliente' || usuario.clase === 'desarrollador') {
    return null;
  }
  if (usuario.pendienteActivacion) {
    return <InvitacionPendiente {...propiedades} />;
  }
  if (!usuario.activo) {
    return null;
  }
  return <Restablecimiento {...propiedades} />;
}
