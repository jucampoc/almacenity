import { useState, type FormEvent, type ReactNode } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  EstadoMfaCuenta,
  RespuestaSolicitudEnviada,
  SolicitudRetirarSeparacion,
} from '@almacenity/tipos';
import {
  clavesSeparacion,
  confirmarSeparacion,
  consultarSeparacion,
  retirarSeparacion,
  solicitarSeparacion,
} from '../../api/compra';
import { Reautenticar } from '../../paginas/PaginaSeguridadCuenta';
import { formatearFechaHora } from '../../utilidades/fechas';
import { MensajeError } from '../MensajeError';
import { CampoTexto } from '../formulario/CampoTexto';
import { ErroresApi } from '../formulario/ErroresApi';
import {
  CLASES_BOTON_PRINCIPAL,
  CLASES_BOTON_SECUNDARIO,
  CLASES_BOTON_TEXTO,
} from '../formulario/estilos';
import { CodigosRecuperacion } from '../mfa/CodigosRecuperacion';

type AlRecibirReemplazo = (codigo: string) => void;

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

function FormularioReautenticado({
  id,
  textoBoton,
  factores,
  habilitado,
  alEnviar,
  alReemplazar,
  children,
}: {
  id: string;
  textoBoton: string;
  factores: EstadoMfaCuenta | null;
  habilitado: boolean;
  alEnviar: (credenciales: SolicitudRetirarSeparacion) => Promise<RespuestaSolicitudEnviada>;
  alReemplazar: AlRecibirReemplazo;
  children?: ReactNode;
}) {
  const clienteConsultas = useQueryClient();
  const [contrasena, asignarContrasena] = useState('');
  const [pidiendoFactor, asignarPidiendoFactor] = useState(false);
  const solicitud = useMutation({
    mutationFn: alEnviar,
    onSuccess: function (respuesta) {
      if (respuesta.codigoReemplazo) {
        alReemplazar(respuesta.codigoReemplazo);
      }
      return clienteConsultas.invalidateQueries({ queryKey: clavesSeparacion.estado });
    },
    onSettled: function () {
      asignarContrasena('');
      asignarPidiendoFactor(false);
    },
  });
  const bloqueado = solicitud.isPending || pidiendoFactor;
  return (
    <div className="flex flex-col gap-3">
      <form
        id={`${id}-formulario`}
        onSubmit={function (evento: FormEvent<HTMLFormElement>) {
          evento.preventDefault();
          if (factores) {
            asignarPidiendoFactor(true);
            return;
          }
          solicitud.mutate({ contrasena });
        }}
      >
        <fieldset disabled={bloqueado} className="flex flex-col gap-3">
          {children}
          <CampoTexto
            id={`${id}-contrasena`}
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
        </fieldset>
      </form>
      {pidiendoFactor && factores && (
        <>
          <Reautenticar
            estado={factores}
            alConfirmar={async function (reautenticacion) {
              await solicitud.mutateAsync({ contrasena, reautenticacion }).catch(function () {});
            }}
          />
          <button
            type="button"
            disabled={solicitud.isPending}
            className={`${CLASES_BOTON_TEXTO} self-start`}
            onClick={function () {
              asignarPidiendoFactor(false);
            }}
          >
            Cancelar
          </button>
        </>
      )}
      <ErroresApi error={solicitud.error} />
      {!pidiendoFactor && (
        <button
          type="submit"
          form={`${id}-formulario`}
          disabled={!habilitado || contrasena === '' || bloqueado}
          className={CLASES_BOTON_SECUNDARIO}
        >
          {solicitud.isPending ? 'Enviando…' : textoBoton}
        </button>
      )}
    </div>
  );
}

function PedirSeparacion({
  otraVez,
  factores,
  alReemplazar,
}: {
  otraVez: boolean;
  factores: EstadoMfaCuenta | null;
  alReemplazar: AlRecibirReemplazo;
}) {
  const [confirmo, asignarConfirmo] = useState(false);
  return (
    <FormularioReautenticado
      id="separacion"
      textoBoton={otraVez ? 'Enviar un código nuevo' : 'Solicitar la separación'}
      factores={factores}
      habilitado={confirmo}
      alEnviar={async function (credenciales) {
        const respuesta = await solicitarSeparacion(credenciales);
        asignarConfirmo(false);
        return respuesta;
      }}
      alReemplazar={alReemplazar}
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
    </FormularioReautenticado>
  );
}

function RetirarSolicitud({
  factores,
  alReemplazar,
}: {
  factores: EstadoMfaCuenta | null;
  alReemplazar: AlRecibirReemplazo;
}) {
  const [abierto, asignarAbierto] = useState(false);
  if (!abierto) {
    return (
      <button
        type="button"
        className={`${CLASES_BOTON_TEXTO} self-start`}
        onClick={function () {
          asignarAbierto(true);
        }}
      >
        Ya no quiero separarlo
      </button>
    );
  }
  return (
    <div className="flex flex-col gap-3 border-t border-borde pt-4">
      <p className="text-cuerpo text-texto">
        Puedes retirar la solicitud mientras el soporte no la haya completado. Tu perfil seguirá en
        tu cuenta.
      </p>
      <FormularioReautenticado
        id="retiro"
        textoBoton="Retirar la solicitud"
        factores={factores}
        habilitado
        alEnviar={retirarSeparacion}
        alReemplazar={alReemplazar}
      />
      <button
        type="button"
        className={`${CLASES_BOTON_TEXTO} self-start`}
        onClick={function () {
          asignarAbierto(false);
        }}
      >
        Conservar la solicitud
      </button>
    </div>
  );
}

export function TarjetaSeparacion({ className }: { className: string }) {
  const [reemplazo, asignarReemplazo] = useState<string | null>(null);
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
      <>
        <p role="status" className="text-cuerpo text-texto">
          Confirmaste la solicitud
          {consulta.data.confirmadaEn && ` el ${formatearFechaHora(consulta.data.confirmadaEn)}`}.
          El soporte la está revisando y tu perfil sigue igual hasta que termine.
        </p>
        <RetirarSolicitud factores={consulta.data.factores} alReemplazar={asignarReemplazo} />
      </>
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
        <PedirSeparacion
          otraVez={sinConfirmar}
          factores={consulta.data.factores}
          alReemplazar={asignarReemplazo}
        />
        {sinConfirmar && (
          <RetirarSolicitud factores={consulta.data.factores} alReemplazar={asignarReemplazo} />
        )}
      </>
    );
  }

  return (
    <section aria-labelledby="titulo-separacion" className={className}>
      <h2 id="titulo-separacion" className="text-cuerpo-destacado font-semibold text-texto">
        Este perfil no es mío
      </h2>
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
      {contenido}
    </section>
  );
}
