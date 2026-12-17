import { useQuery } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { requiereMfa, type PerfilPropio, type Reautenticacion } from '@almacenity/tipos';
import { solicitarCambioCorreo } from '../../api/cuentas';
import { clavesMfa, obtenerEstadoMfa } from '../../api/mfa';
import { Reautenticar } from '../../paginas/PaginaSeguridadCuenta';
import { useSesion } from '../../sesion/useSesion';
import { AvisoExito } from '../AvisoExito';
import { CampoTexto } from '../formulario/CampoTexto';
import { ErroresApi } from '../formulario/ErroresApi';
import { CodigosRecuperacion } from '../mfa/CodigosRecuperacion';
import { CLASES_AYUDA, CLASES_BOTON_PRINCIPAL, CLASES_BOTON_TEXTO } from '../formulario/estilos';

const CLASES_ACCIONES = 'mt-auto flex flex-col gap-3 sm:flex-row sm:items-center';

function ReautenticacionCorreo({
  alConfirmar,
}: {
  alConfirmar: (reautenticacion: Reautenticacion) => Promise<void>;
}) {
  const consulta = useQuery({ queryKey: clavesMfa.estado, queryFn: obtenerEstadoMfa });
  if (consulta.isPending) {
    return (
      <p role="status" className="text-texto-suave">
        Cargando tus factores…
      </p>
    );
  }
  if (consulta.isError) {
    return <ErroresApi error={consulta.error} />;
  }
  return <Reautenticar estado={consulta.data} alConfirmar={alConfirmar} />;
}

export function FormularioCorreo({
  perfil,
  className,
}: {
  perfil: PerfilPropio;
  className: string;
}) {
  const { usuario } = useSesion();
  const conMfa = usuario ? requiereMfa(usuario.clase, usuario.permisos) : false;
  const [correoNuevo, asignarCorreoNuevo] = useState('');
  const [contrasena, asignarContrasena] = useState('');
  const [confirmandoFactor, asignarConfirmandoFactor] = useState(false);
  const [enviando, asignarEnviando] = useState(false);
  const [error, asignarError] = useState<unknown>(null);
  const [mensaje, asignarMensaje] = useState<string | null>(null);
  const [reemplazo, asignarReemplazo] = useState<string | null>(null);

  async function solicitarCambio(reautenticacion?: Reautenticacion) {
    asignarError(null);
    asignarEnviando(true);
    try {
      const respuesta = await solicitarCambioCorreo({
        correoNuevo: correoNuevo.trim(),
        contrasena,
        reautenticacion,
      });
      asignarMensaje(respuesta.mensaje);
      asignarReemplazo(respuesta.codigoReemplazo ?? null);
      asignarCorreoNuevo('');
      asignarContrasena('');
      asignarConfirmandoFactor(false);
    } catch (motivo) {
      asignarError(motivo);
      asignarConfirmandoFactor(false);
    } finally {
      asignarEnviando(false);
    }
  }

  function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    asignarMensaje(null);
    if (conMfa) {
      asignarError(null);
      asignarConfirmandoFactor(true);
      return;
    }
    void solicitarCambio();
  }

  return (
    <section aria-labelledby="titulo-correo" className={className}>
      <h2 id="titulo-correo" className="text-cuerpo-destacado font-semibold text-texto">
        Correo de acceso
      </h2>
      <p className="text-cuerpo text-texto">
        {perfil.correo ? (
          <>
            Tu correo actual es <strong className="break-all">{perfil.correo}</strong>
            {perfil.correoVerificado ? '.' : ' (sin verificar).'}
          </>
        ) : (
          'Tu cuenta todavía no tiene correo de acceso.'
        )}
      </p>
      <p className={CLASES_AYUDA}>
        Te enviaremos un enlace al correo nuevo y un aviso al actual. El correo actual sigue siendo
        el de acceso hasta que confirmes el nuevo.
      </p>
      <form id="formulario-correo" onSubmit={enviar} aria-labelledby="titulo-correo">
        <fieldset disabled={enviando || confirmandoFactor} className="flex flex-col gap-4">
          <CampoTexto
            id="correo-nuevo"
            etiqueta="Correo nuevo"
            type="email"
            autoComplete="email"
            required
            maxLength={150}
            value={correoNuevo}
            onChange={function (evento) {
              asignarCorreoNuevo(evento.target.value);
              asignarMensaje(null);
            }}
          />
          <CampoTexto
            id="correo-contrasena"
            etiqueta="Tu contraseña actual"
            type="password"
            autoComplete="current-password"
            required
            value={contrasena}
            onChange={function (evento) {
              asignarContrasena(evento.target.value);
            }}
          />
        </fieldset>
      </form>
      {confirmandoFactor && (
        <ReautenticacionCorreo
          alConfirmar={function (reautenticacion) {
            return solicitarCambio(reautenticacion);
          }}
        />
      )}
      <ErroresApi error={error} />
      {mensaje && <AvisoExito mensaje={mensaje} />}
      {reemplazo && (
        <CodigosRecuperacion
          codigos={[reemplazo]}
          reemplazo
          textoBoton="Ya lo guardé"
          alContinuar={function () {
            asignarReemplazo(null);
          }}
        />
      )}
      <div className={CLASES_ACCIONES}>
        {confirmandoFactor ? (
          <button
            type="button"
            disabled={enviando}
            className={CLASES_BOTON_TEXTO}
            onClick={function () {
              asignarConfirmandoFactor(false);
            }}
          >
            Cancelar
          </button>
        ) : (
          <button
            type="submit"
            form="formulario-correo"
            disabled={enviando}
            className={CLASES_BOTON_PRINCIPAL}
          >
            {enviando ? 'Enviando…' : 'Cambiar correo'}
          </button>
        )}
      </div>
    </section>
  );
}
