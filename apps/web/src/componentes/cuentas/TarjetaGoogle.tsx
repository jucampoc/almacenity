import { useState, type FormEvent } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import type { EstadoMfaCuenta, Reautenticacion } from '@almacenity/tipos';
import { clavesGoogle, iniciarVinculoGoogle, obtenerVinculoGoogle } from '../../api/google';
import { Reautenticar } from '../../paginas/PaginaSeguridadCuenta';
import { irAGoogle } from '../../sesion/intentoGoogle';
import { useSesion } from '../../sesion/useSesion';
import { formatearFechaHora } from '../../utilidades/fechas';
import { MensajeError } from '../MensajeError';
import { CampoTexto } from '../formulario/CampoTexto';
import { ErroresApi } from '../formulario/ErroresApi';
import { CLASES_BOTON_SECUNDARIO, CLASES_BOTON_TEXTO } from '../formulario/estilos';

function Vincular({ factores }: { factores: EstadoMfaCuenta | null }) {
  const [contrasena, asignarContrasena] = useState('');
  const [pidiendoFactor, asignarPidiendoFactor] = useState(false);
  const inicio = useMutation({
    mutationFn: function (reautenticacion?: Reautenticacion) {
      return iniciarVinculoGoogle({ contrasena, ...(reautenticacion && { reautenticacion }) });
    },
    onSuccess: function ({ url, intento }) {
      irAGoogle(url, { proposito: 'vinculo', intento });
    },
    onError: function () {
      asignarContrasena('');
      asignarPidiendoFactor(false);
    },
  });
  const bloqueado = inicio.isPending || inicio.isSuccess || pidiendoFactor;
  return (
    <div className="flex flex-col gap-3">
      <form
        id="formulario-google"
        aria-label="Vincular Google"
        onSubmit={function (evento: FormEvent<HTMLFormElement>) {
          evento.preventDefault();
          if (factores) {
            asignarPidiendoFactor(true);
            return;
          }
          inicio.mutate(undefined);
        }}
      >
        <fieldset disabled={bloqueado}>
          <CampoTexto
            id="google-contrasena"
            etiqueta="Confirma tu contraseña para vincular Google"
            type="password"
            autoComplete="current-password"
            maxLength={200}
            required
            value={contrasena}
            onChange={function (evento) {
              asignarContrasena(evento.target.value);
              inicio.reset();
            }}
          />
        </fieldset>
      </form>
      {pidiendoFactor && factores && (
        <>
          <Reautenticar
            estado={factores}
            sinRecuperacion
            alConfirmar={async function (reautenticacion) {
              await inicio.mutateAsync(reautenticacion).catch(function () {});
            }}
          />
          <button
            type="button"
            disabled={inicio.isPending}
            className={`${CLASES_BOTON_TEXTO} self-start`}
            onClick={function () {
              asignarPidiendoFactor(false);
            }}
          >
            Cancelar
          </button>
        </>
      )}
      <ErroresApi error={inicio.error} />
      {!pidiendoFactor && (
        <button
          type="submit"
          form="formulario-google"
          disabled={bloqueado}
          className={CLASES_BOTON_SECUNDARIO}
        >
          {inicio.isPending || inicio.isSuccess ? 'Abriendo Google…' : 'Vincular Google'}
        </button>
      )}
    </div>
  );
}

export function TarjetaGoogle({ className }: { className: string }) {
  const { sesionCentral } = useSesion();
  const consulta = useQuery({
    queryKey: clavesGoogle.estado,
    queryFn: obtenerVinculoGoogle,
    retry: false,
    enabled: sesionCentral,
  });
  if (!sesionCentral || consulta.isPending) {
    return null;
  }

  let contenido;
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
      <p className="text-cuerpo text-texto">
        Vinculado desde el {formatearFechaHora(consulta.data.vinculadaEn)}. Puedes entrar con Google
        o con tu correo y tu contraseña.
        {!consulta.data.disponible && ' Entrar con Google no está disponible en este momento.'}
      </p>
    );
  } else if (consulta.data.disponible) {
    contenido = (
      <>
        <p className="text-cuerpo text-texto">
          Vincula tu cuenta de Google para entrar también con ella. Tu correo y tu contraseña siguen
          funcionando, y cerraremos tus demás sesiones por seguridad.
        </p>
        <p className="text-cuerpo-pequeno text-texto-suave">
          Usa una cuenta de Google solo tuya: por ahora no podrás quitar ni cambiar el vínculo.
        </p>
        <Vincular factores={consulta.data.factores} />
      </>
    );
  } else {
    return null;
  }

  return (
    <section aria-labelledby="titulo-google" className={className}>
      <h2 id="titulo-google" className="text-cuerpo-destacado font-semibold text-texto">
        Entrar con Google
      </h2>
      {contenido}
    </section>
  );
}
