import { Heading } from '@astryxdesign/core/Heading';
import { Link2 } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  EstadoMfaCuenta,
  Reautenticacion,
  RespuestaVinculoGoogle,
  SolicitudVinculoGoogle,
} from '@almacenity/tipos';
import { Boton } from '../formulario/Boton';
import {
  clavesGoogle,
  desvincularGoogle,
  iniciarVinculoGoogle,
  obtenerVinculoGoogle,
} from '../../api/google';
import { Reautenticar } from './SeguridadCuenta';
import { irAGoogle } from '../../sesion/intentoGoogle';
import { formatearFechaHora } from '../../utilidades/fechas';
import { AvisoExito } from '../AvisoExito';
import { Etiqueta } from '../Etiqueta';
import { MensajeError } from '../MensajeError';
import { CampoTexto } from '../formulario/CampoTexto';
import { ErroresApi } from '../formulario/ErroresApi';
import type { VarianteBoton } from '../formulario/apariencia';
import { FilaCuenta } from './FilaCuenta';

interface PropiedadesConfirmarTitular {
  titulo: string;
  boton: string;
  enviando: string;
  variante: VarianteBoton;
  factores: EstadoMfaCuenta | null;
  alEnviar: (solicitud: SolicitudVinculoGoogle) => Promise<void>;
  alCancelar?: () => void;
}

function ConfirmarTitular({
  titulo,
  boton,
  enviando,
  variante,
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
          <Boton type="submit" form="formulario-google" disabled={enCurso} variante={variante}>
            {enCurso ? enviando : boton}
          </Boton>
        )}
        {(pidiendoFactor || alCancelar) && (
          <Boton disabled={enCurso} variante="texto" onClick={cancelar}>
            Cancelar
          </Boton>
        )}
      </div>
    </div>
  );
}

interface PropiedadesQuitarGoogle {
  factores: EstadoMfaCuenta | null;
  alQuitar: (respuesta: RespuestaVinculoGoogle) => Promise<void>;
}

function QuitarGoogle({
  factores,
  alQuitar,
  alCancelar,
}: PropiedadesQuitarGoogle & { alCancelar: () => void }) {
  return (
    <>
      <p className="text-cuerpo text-texto">
        Dejarás de entrar con Google y cerraremos tus demás sesiones, también en otros dispositivos.
        En este navegador sigues conectado. Entrarás con tu correo y tu contraseña.
      </p>
      <ConfirmarTitular
        titulo="Quitar Google"
        boton="Quitar Google y cerrar las demás sesiones"
        enviando="Quitando…"
        variante="peligro"
        factores={factores}
        alEnviar={async function (solicitud) {
          await alQuitar(await desvincularGoogle(solicitud));
        }}
        alCancelar={alCancelar}
      />
    </>
  );
}

function Desvincular({ factores, alQuitar }: PropiedadesQuitarGoogle) {
  const [abierto, asignarAbierto] = useState(false);
  if (!abierto) {
    return (
      <Boton
        variante="secundario"
        onClick={function () {
          asignarAbierto(true);
        }}
      >
        Quitar Google
      </Boton>
    );
  }
  return (
    <div className="flex flex-col gap-3 border-t border-borde pt-4">
      <QuitarGoogle
        factores={factores}
        alQuitar={alQuitar}
        alCancelar={function () {
          asignarAbierto(false);
        }}
      />
    </div>
  );
}

function VincularGoogle({
  factores,
  alCancelar,
}: {
  factores: EstadoMfaCuenta | null;
  alCancelar?: () => void;
}) {
  return (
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
        variante={alCancelar ? 'principal' : 'secundario'}
        factores={factores}
        alEnviar={async function (solicitud) {
          const { url, intento } = await iniciarVinculoGoogle(solicitud);
          irAGoogle(url, { proposito: 'vinculo', intento });
        }}
        alCancelar={alCancelar}
      />
    </>
  );
}

function useVinculoGoogle() {
  const clienteConsultas = useQueryClient();
  const [mensaje, asignarMensaje] = useState<string | null>(null);
  const consulta = useQuery({
    queryKey: clavesGoogle.estado,
    queryFn: obtenerVinculoGoogle,
    retry: false,
  });

  async function alQuitar(respuesta: RespuestaVinculoGoogle) {
    asignarMensaje(respuesta.mensaje);
    await clienteConsultas.invalidateQueries({ queryKey: clavesGoogle.estado });
  }

  return { consulta, mensaje, alQuitar };
}

const NO_DISPONIBLE = ' Entrar con Google no está disponible en este momento.';

export function TarjetaGoogle({ className }: { className: string }) {
  const { consulta, mensaje, alQuitar } = useVinculoGoogle();
  if (consulta.isPending) {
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
          {!consulta.data.disponible && NO_DISPONIBLE}
        </p>
        <Desvincular factores={consulta.data.factores} alQuitar={alQuitar} />
      </>
    );
  } else if (consulta.data.disponible) {
    contenido = <VincularGoogle factores={consulta.data.factores} />;
  }
  if (!contenido && !mensaje) {
    return null;
  }

  return (
    <section aria-labelledby="titulo-google" className={className}>
      <Heading level={2} id="titulo-google" className="text-cuerpo-destacado font-semibold">
        Entrar con Google
      </Heading>
      {mensaje && <AvisoExito mensaje={mensaje} />}
      {contenido}
    </section>
  );
}

export function FilaGoogle() {
  const { consulta, mensaje, alQuitar } = useVinculoGoogle();
  const [abierta, asignarAbierta] = useState(false);

  function cerrar() {
    asignarAbierta(false);
  }

  if (consulta.isPending) {
    return null;
  }
  if (consulta.isError) {
    return (
      <FilaCuenta
        titulo="Google"
        icono={Link2}
        contenido={
          <MensajeError
            error={consulta.error}
            alReintentar={function () {
              void consulta.refetch();
            }}
          />
        }
      />
    );
  }

  const { vinculadaEn, disponible, factores } = consulta.data;
  if (!vinculadaEn && !disponible && !mensaje) {
    return null;
  }

  const editable = Boolean(vinculadaEn) || disponible;
  return (
    <FilaCuenta
      titulo="Google"
      icono={Link2}
      detalle={
        <>
          {vinculadaEn
            ? `Vinculado desde el ${formatearFechaHora(vinculadaEn)}.`
            : 'Entra también con tu cuenta de Google.'}
          {!disponible && NO_DISPONIBLE}
        </>
      }
      etiqueta={
        <Etiqueta variante={vinculadaEn ? 'exito' : 'neutra'}>
          {vinculadaEn ? 'Vinculado' : 'Sin vincular'}
        </Etiqueta>
      }
      acciones={
        editable &&
        !abierta && (
          <Boton
            aria-label={vinculadaEn ? 'Quitar Google' : 'Vincular Google'}
            onClick={function () {
              asignarAbierta(true);
            }}
          >
            {vinculadaEn ? 'Quitar' : 'Vincular'}
          </Boton>
        )
      }
      contenido={mensaje && <AvisoExito mensaje={mensaje} />}
    >
      {abierta &&
        editable &&
        (vinculadaEn ? (
          <QuitarGoogle
            factores={factores}
            alQuitar={async function (respuesta) {
              cerrar();
              await alQuitar(respuesta);
            }}
            alCancelar={cerrar}
          />
        ) : (
          <VincularGoogle factores={factores} alCancelar={cerrar} />
        ))}
    </FilaCuenta>
  );
}
