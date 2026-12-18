import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  EstadoMfaCuenta,
  Reautenticacion,
  RespuestaVinculoGoogle,
  SolicitudVinculoGoogle,
} from '@almacenity/tipos';
import {
  clavesGoogle,
  desvincularGoogle,
  iniciarVinculoGoogle,
  obtenerVinculoGoogle,
} from '../../api/google';
import { Reautenticar } from '../../paginas/PaginaSeguridadCuenta';
import { irAGoogle } from '../../sesion/intentoGoogle';
import { useSesion } from '../../sesion/useSesion';
import { formatearFechaHora } from '../../utilidades/fechas';
import { AvisoExito } from '../AvisoExito';
import { MensajeError } from '../MensajeError';
import { CampoTexto } from '../formulario/CampoTexto';
import { ErroresApi } from '../formulario/ErroresApi';
import {
  CLASES_BOTON_PELIGRO,
  CLASES_BOTON_SECUNDARIO,
  CLASES_BOTON_TEXTO,
} from '../formulario/estilos';

interface PropiedadesConfirmarTitular {
  titulo: string;
  boton: string;
  enviando: string;
  claseBoton: string;
  factores: EstadoMfaCuenta | null;
  alEnviar: (solicitud: SolicitudVinculoGoogle) => Promise<void>;
  alCancelar?: () => void;
}

function ConfirmarTitular({
  titulo,
  boton,
  enviando,
  claseBoton,
  factores,
  alEnviar,
  alCancelar,
}: PropiedadesConfirmarTitular) {
  const [contrasena, asignarContrasena] = useState('');
  const [pidiendoFactor, asignarPidiendoFactor] = useState(false);
  const envio = useMutation({
    mutationFn: function (reautenticacion?: Reautenticacion) {
      return alEnviar({ contrasena, ...(reautenticacion && { reautenticacion }) });
    },
    onError: function () {
      asignarContrasena('');
      asignarPidiendoFactor(false);
    },
  });
  const enCurso = envio.isPending || envio.isSuccess;

  function cancelar() {
    asignarPidiendoFactor(false);
    alCancelar?.();
  }

  return (
    <div className="flex flex-col gap-3">
      <form
        id="formulario-google"
        aria-label={titulo}
        onSubmit={function (evento: FormEvent<HTMLFormElement>) {
          evento.preventDefault();
          if (factores) {
            asignarPidiendoFactor(true);
            return;
          }
          envio.mutate(undefined);
        }}
      >
        <fieldset disabled={enCurso || pidiendoFactor}>
          <CampoTexto
            id="google-contrasena"
            etiqueta="Confirma tu contraseña de Almacenity"
            type="password"
            autoComplete="current-password"
            maxLength={200}
            required
            value={contrasena}
            onChange={function (evento) {
              asignarContrasena(evento.target.value);
              envio.reset();
            }}
          />
        </fieldset>
      </form>
      {pidiendoFactor && factores && (
        <Reautenticar
          estado={factores}
          sinRecuperacion
          alConfirmar={async function (reautenticacion) {
            await envio.mutateAsync(reautenticacion).catch(function () {});
          }}
        />
      )}
      <ErroresApi error={envio.error} />
      <div className="flex flex-wrap items-center gap-2">
        {!pidiendoFactor && (
          <button type="submit" form="formulario-google" disabled={enCurso} className={claseBoton}>
            {enCurso ? enviando : boton}
          </button>
        )}
        {(pidiendoFactor || alCancelar) && (
          <button
            type="button"
            disabled={enCurso}
            className={CLASES_BOTON_TEXTO}
            onClick={cancelar}
          >
            Cancelar
          </button>
        )}
      </div>
    </div>
  );
}

function Desvincular({
  factores,
  alQuitar,
}: {
  factores: EstadoMfaCuenta | null;
  alQuitar: (respuesta: RespuestaVinculoGoogle) => Promise<void>;
}) {
  const [abierto, asignarAbierto] = useState(false);
  if (!abierto) {
    return (
      <button
        type="button"
        className={CLASES_BOTON_SECUNDARIO}
        onClick={function () {
          asignarAbierto(true);
        }}
      >
        Quitar Google
      </button>
    );
  }
  return (
    <div className="flex flex-col gap-3 border-t border-borde pt-4">
      <p className="text-cuerpo text-texto">
        Dejarás de entrar con Google y cerraremos tus demás sesiones, también en otros dispositivos.
        En este navegador sigues conectado. Entrarás con tu correo y tu contraseña.
      </p>
      <ConfirmarTitular
        titulo="Quitar Google"
        boton="Quitar Google y cerrar las demás sesiones"
        enviando="Quitando…"
        claseBoton={CLASES_BOTON_PELIGRO}
        factores={factores}
        alEnviar={async function (solicitud) {
          await alQuitar(await desvincularGoogle(solicitud));
        }}
        alCancelar={function () {
          asignarAbierto(false);
        }}
      />
    </div>
  );
}

export function TarjetaGoogle({ className }: { className: string }) {
  const { sesionCentral } = useSesion();
  const clienteConsultas = useQueryClient();
  const [mensaje, asignarMensaje] = useState<string | null>(null);
  const consulta = useQuery({
    queryKey: clavesGoogle.estado,
    queryFn: obtenerVinculoGoogle,
    retry: false,
    enabled: sesionCentral,
  });
  if (!sesionCentral || consulta.isPending) {
    return null;
  }

  let contenido = null;
  if (consulta.isError) {
    contenido = (
      <MensajeError
        error={consulta.error}
        alReintentar={function () {
          void consulta.refetch();
        }}
      />
    );
  } else if (consulta.data.vinculadaEn) {
    contenido = (
      <>
        <p className="text-cuerpo text-texto">
          Vinculado desde el {formatearFechaHora(consulta.data.vinculadaEn)}. Puedes entrar con
          Google o con tu correo y tu contraseña.
          {!consulta.data.disponible && ' Entrar con Google no está disponible en este momento.'}
        </p>
        <Desvincular
          factores={consulta.data.factores}
          alQuitar={async function (respuesta) {
            asignarMensaje(respuesta.mensaje);
            await clienteConsultas.invalidateQueries({ queryKey: clavesGoogle.estado });
          }}
        />
      </>
    );
  } else if (consulta.data.disponible) {
    contenido = (
      <>
        <p className="text-cuerpo text-texto">
          Vincula tu cuenta de Google para entrar también con ella. Tu correo y tu contraseña siguen
          funcionando, y cerraremos tus demás sesiones por seguridad.
        </p>
        <p className="text-cuerpo-pequeno text-texto-suave">
          Usa una cuenta de Google solo tuya. Puedes quitarla cuando quieras, y se quita sola si
          cambias o restableces tu contraseña.
        </p>
        <ConfirmarTitular
          titulo="Vincular Google"
          boton="Vincular Google"
          enviando="Abriendo Google…"
          claseBoton={CLASES_BOTON_SECUNDARIO}
          factores={consulta.data.factores}
          alEnviar={async function (solicitud) {
            const { url, intento } = await iniciarVinculoGoogle(solicitud);
            irAGoogle(url, { proposito: 'vinculo', intento });
          }}
        />
      </>
    );
  }
  if (!contenido && !mensaje) {
    return null;
  }

  return (
    <section aria-labelledby="titulo-google" className={className}>
      <h2 id="titulo-google" className="text-cuerpo-destacado font-semibold text-texto">
        Entrar con Google
      </h2>
      {mensaje && <AvisoExito mensaje={mensaje} />}
      {contenido}
    </section>
  );
}
