import { Heading } from '@astryxdesign/core/Heading';
import { useQuery } from '@tanstack/react-query';
import { Mail } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { requiereMfa, type PerfilPropio, type Reautenticacion } from '@almacenity/tipos';
import { Boton } from '../formulario/Boton';
import { solicitarCambioCorreo } from '../../api/cuentas';
import { clavesMfa, obtenerEstadoMfa } from '../../api/mfa';
import { Reautenticar } from './SeguridadCuenta';
import { useSesion } from '../../sesion/useSesion';
import { AvisoExito } from '../AvisoExito';
import { Etiqueta } from '../Etiqueta';
import { CampoTexto } from '../formulario/CampoTexto';
import { ErroresApi } from '../formulario/ErroresApi';
import { CodigosRecuperacion } from '../mfa/CodigosRecuperacion';
import { CLASES_AYUDA } from '../formulario/estilos';
import { FilaCuenta } from './FilaCuenta';

const SIN_CORREO = 'Tu cuenta todavía no tiene correo de acceso.';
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

function CambioCorreo({ alCerrar }: { alCerrar?: () => void }) {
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

  const codigoNuevo = reemplazo && (
    <CodigosRecuperacion
      codigos={[reemplazo]}
      reemplazo
      textoBoton="Ya lo guardé"
      alContinuar={function () {
        asignarReemplazo(null);
      }}
    />
  );

  if (alCerrar && mensaje) {
    return (
      <>
        <AvisoExito mensaje={mensaje} />
        {codigoNuevo || (
          <Boton variante="secundario" className="self-start" onClick={alCerrar}>
            Listo
          </Boton>
        )}
      </>
    );
  }

  return (
    <>
      <p className={CLASES_AYUDA}>
        Te enviaremos un enlace al correo nuevo y un aviso al actual. El correo actual sigue siendo
        el de acceso hasta que confirmes el nuevo.
      </p>
      <form id="formulario-correo" onSubmit={enviar} aria-label="Cambiar correo de acceso">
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
      {codigoNuevo}
      <div className={CLASES_ACCIONES}>
        {confirmandoFactor ? (
          <Boton
            disabled={enviando}
            variante="texto"
            onClick={function () {
              asignarConfirmandoFactor(false);
            }}
          >
            Cancelar
          </Boton>
        ) : (
          <>
            <Boton type="submit" form="formulario-correo" disabled={enviando} variante="principal">
              {enviando ? 'Enviando…' : 'Cambiar correo'}
            </Boton>
            {alCerrar && (
              <Boton disabled={enviando} variante="texto" onClick={alCerrar}>
                Cancelar
              </Boton>
            )}
          </>
        )}
      </div>
    </>
  );
}

export function FormularioCorreo({
  perfil,
  className,
}: {
  perfil: PerfilPropio;
  className: string;
}) {
  return (
    <section aria-labelledby="titulo-correo" className={className}>
      <Heading level={2} id="titulo-correo" className="text-cuerpo-destacado font-semibold">
        Correo de acceso
      </Heading>
      <p className="text-cuerpo text-texto">
        {perfil.correo ? (
          <>
            Tu correo actual es <strong className="break-all">{perfil.correo}</strong>
            {perfil.correoVerificado ? '.' : ' (sin verificar).'}
          </>
        ) : (
          SIN_CORREO
        )}
      </p>
      <CambioCorreo />
    </section>
  );
}

export function FilaCorreo({ perfil }: { perfil: PerfilPropio }) {
  const [abierta, asignarAbierta] = useState(false);
  return (
    <FilaCuenta
      titulo="Correo de acceso"
      icono={Mail}
      detalle={perfil.correo ? <span className="break-all">{perfil.correo}</span> : SIN_CORREO}
      etiqueta={
        perfil.correo && (
          <Etiqueta variante={perfil.correoVerificado ? 'exito' : 'advertencia'}>
            {perfil.correoVerificado ? 'Verificado' : 'Sin verificar'}
          </Etiqueta>
        )
      }
      acciones={
        !abierta && (
          <Boton
            aria-label="Cambiar el correo de acceso"
            onClick={function () {
              asignarAbierta(true);
            }}
          >
            Cambiar
          </Boton>
        )
      }
    >
      {abierta && (
        <CambioCorreo
          alCerrar={function () {
            asignarAbierta(false);
          }}
        />
      )}
    </FilaCuenta>
  );
}
