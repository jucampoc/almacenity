import { MailCheck, MailPlus, MailQuestionMark } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  MAXIMO_CORREOS_RECUPERACION,
  type CorreoRecuperacion,
  type CorreoRecuperacionPendiente,
  type EstadoCorreosRecuperacion,
  type EstadoMfaCuenta,
  type ImpedimentoIndependencia,
  type Reautenticacion,
} from '@almacenity/tipos';
import { Boton } from '../formulario/Boton';
import {
  clavesCorreosRecuperacion,
  confirmarCorreoRecuperacion,
  obtenerCorreosRecuperacion,
  solicitarCorreoRecuperacion,
} from '../../api/cuentas';
import { Reautenticar } from './SeguridadCuenta';
import { formatearFechaHora } from '../../utilidades/fechas';
import { AvisoExito } from '../AvisoExito';
import { Etiqueta, type VarianteEtiqueta } from '../Etiqueta';
import { MensajeError } from '../MensajeError';
import { CampoTexto } from '../formulario/CampoTexto';
import { ErroresApi } from '../formulario/ErroresApi';
import { FilaCuenta, TarjetaFilas } from './FilaCuenta';

type AlCompletar = (mensaje: string) => void;

const TEXTO_INDEPENDENCIA: Record<ImpedimentoIndependencia, string> = {
  sin_dominio_verificado:
    'Recibe avisos, pero todavía no sirve para recuperar tu cuenta: la empresa no tiene un dominio corporativo verificado.',
  dominio_no_admitido:
    'No sirve para recuperar tu cuenta: no se puede comprobar su dominio. Cámbialo por uno de otro dominio.',
  dominio_corporativo:
    'No sirve para recuperar tu cuenta: es de un dominio de la empresa. Cámbialo por uno de otro dominio.',
};

const ETIQUETA_SITUACION: Record<
  CorreoRecuperacion['situacion'],
  { variante: VarianteEtiqueta; texto: string }
> = {
  disponible: { variante: 'exito', texto: 'Disponible' },
  en_espera: { variante: 'advertencia', texto: 'En espera' },
  saliente: { variante: 'neutra', texto: 'Reemplazado' },
};

function textoSituacion(correo: CorreoRecuperacion): string {
  if (correo.situacion === 'saliente' && correo.vigenteHasta) {
    return `Se reemplazó. Sirve hasta el ${formatearFechaHora(correo.vigenteHasta)}.`;
  }
  return correo.situacion === 'en_espera'
    ? `Verificado. Podrá usarse desde el ${formatearFechaHora(correo.disponibleDesde)}.`
    : 'Verificado y listo para usarse.';
}

function ConfirmarCodigo({
  pendiente,
  alCompletar,
}: {
  pendiente: CorreoRecuperacionPendiente;
  alCompletar: AlCompletar;
}) {
  const clienteConsultas = useQueryClient();
  const [codigo, asignarCodigo] = useState('');
  const confirmacion = useMutation({
    mutationFn: confirmarCorreoRecuperacion,
    onSuccess: function (respuesta) {
      alCompletar(respuesta.mensaje);
    },
    onSettled: function () {
      return clienteConsultas.invalidateQueries({ queryKey: clavesCorreosRecuperacion.estado });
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
        Revisa el buzón de <strong className="break-all">{pendiente.correo}</strong> y escribe el
        código que recibió. Si el mensaje dice que ese correo no se puede usar, elige otro. Vence el{' '}
        {formatearFechaHora(pendiente.venceEn)}. Mientras no lo confirmes, nada cambia.
      </p>
      <CampoTexto
        id="recuperacion-codigo"
        etiqueta="Código de verificación"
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
      <Boton type="submit" disabled={confirmacion.isPending} variante="principal">
        {confirmacion.isPending ? 'Verificando…' : 'Verificar correo'}
      </Boton>
    </form>
  );
}

function PedirCorreo({
  reemplazado,
  factores,
  alCompletar,
  alCancelar,
}: {
  reemplazado: CorreoRecuperacion | null;
  factores: EstadoMfaCuenta | null;
  alCompletar: AlCompletar;
  alCancelar: () => void;
}) {
  const clienteConsultas = useQueryClient();
  const [correo, asignarCorreo] = useState('');
  const [contrasena, asignarContrasena] = useState('');
  const [pidiendoFactor, asignarPidiendoFactor] = useState(false);
  const solicitud = useMutation({
    mutationFn: function (reautenticacion?: Reautenticacion) {
      return solicitarCorreoRecuperacion({
        correo: correo.trim(),
        contrasena,
        ...(reemplazado && { reemplazaId: reemplazado.id }),
        ...(reautenticacion && { reautenticacion }),
      });
    },
    onSuccess: async function (respuesta) {
      await clienteConsultas.invalidateQueries({ queryKey: clavesCorreosRecuperacion.estado });
      alCompletar(respuesta.mensaje);
    },
    onError: function () {
      asignarContrasena('');
      asignarPidiendoFactor(false);
    },
  });
  const bloqueado = solicitud.isPending || pidiendoFactor;

  return (
    <div className="flex flex-col gap-3">
      <form
        id="formulario-recuperacion"
        aria-label={reemplazado ? 'Cambiar correo de recuperación' : 'Agregar correo'}
        onSubmit={function (evento: FormEvent<HTMLFormElement>) {
          evento.preventDefault();
          if (factores) {
            asignarPidiendoFactor(true);
            return;
          }
          solicitud.mutate(undefined);
        }}
      >
        <fieldset disabled={bloqueado} className="flex flex-col gap-3">
          {reemplazado && (
            <p className="text-cuerpo text-texto">
              Vas a cambiar <strong className="break-all">{reemplazado.correo}</strong>.{' '}
              {reemplazado.situacion === 'disponible'
                ? 'Seguirá sirviendo hasta que puedas usar el nuevo.'
                : 'Como aún está en espera, dejará de servir al verificar el nuevo.'}
            </p>
          )}
          <CampoTexto
            id="recuperacion-correo"
            etiqueta="Correo de recuperación nuevo"
            type="email"
            autoComplete="off"
            maxLength={150}
            required
            value={correo}
            onChange={function (evento) {
              asignarCorreo(evento.target.value);
              solicitud.reset();
            }}
          />
          <CampoTexto
            id="recuperacion-contrasena"
            etiqueta="Confirma tu contraseña"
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
        <Reautenticar
          estado={factores}
          sinRecuperacion
          alConfirmar={async function (reautenticacion) {
            await solicitud.mutateAsync(reautenticacion).catch(function () {});
          }}
        />
      )}
      <ErroresApi error={solicitud.error} />
      <div className="flex flex-wrap items-center gap-2">
        {!pidiendoFactor && (
          <Boton
            type="submit"
            form="formulario-recuperacion"
            disabled={bloqueado}
            variante="principal"
          >
            {solicitud.isPending ? 'Enviando…' : 'Enviar código'}
          </Boton>
        )}
        <Boton disabled={solicitud.isPending} variante="texto" onClick={alCancelar}>
          Cancelar
        </Boton>
      </div>
    </div>
  );
}

function ContenidoCorreos({ estado }: { estado: EstadoCorreosRecuperacion }) {
  const [edicion, asignarEdicion] = useState<{ reemplazado: CorreoRecuperacion | null } | null>(
    null,
  );
  const [mensaje, asignarMensaje] = useState<string | null>(null);
  const vigentes = estado.correos.filter(function (correo) {
    return correo.situacion !== 'saliente';
  }).length;

  const enRecuperacion = estado.administradorUnico?.recuperacionPendiente === true;

  function editar(reemplazado: CorreoRecuperacion | null) {
    asignarMensaje(null);
    asignarEdicion({ reemplazado });
  }

  function completar(texto: string) {
    asignarEdicion(null);
    asignarMensaje(texto);
  }

  const agregando = edicion !== null && edicion.reemplazado === null;
  const formulario = edicion && (
    <PedirCorreo
      reemplazado={edicion.reemplazado}
      factores={estado.factores}
      alCompletar={completar}
      alCancelar={function () {
        asignarEdicion(null);
      }}
    />
  );

  return (
    <>
      {estado.administradorUnico && (
        <p className="text-cuerpo text-texto">
          Eres la única persona que administra la empresa: tu correo de recuperación debe ser de un
          dominio distinto de los de la empresa y de sus subdominios.
        </p>
      )}
      {enRecuperacion && (
        <p role="status" className="text-cuerpo text-texto">
          Hay una recuperación de tu cuenta en curso, así que no puedes cambiar estos correos. Si no
          la pediste, cambia tu contraseña: eso la detiene.
        </p>
      )}
      {mensaje && <AvisoExito mensaje={mensaje} />}
      <TarjetaFilas>
        {estado.correos.map(function (correo) {
          const situacion = ETIQUETA_SITUACION[correo.situacion];
          return (
            <FilaCuenta
              key={correo.id}
              titulo={correo.correo}
              icono={MailCheck}
              etiqueta={<Etiqueta variante={situacion.variante}>{situacion.texto}</Etiqueta>}
              detalle={
                <>
                  <p>{textoSituacion(correo)}</p>
                  {correo.impedimento && (
                    <p className="text-texto">{TEXTO_INDEPENDENCIA[correo.impedimento]}</p>
                  )}
                </>
              }
              acciones={
                correo.situacion !== 'saliente' &&
                !edicion &&
                !enRecuperacion && (
                  <Boton
                    aria-label={`Cambiar ${correo.correo}`}
                    onClick={function () {
                      editar(correo);
                    }}
                  >
                    Cambiar
                  </Boton>
                )
              }
            >
              {edicion?.reemplazado?.id === correo.id && formulario}
            </FilaCuenta>
          );
        })}
        {estado.pendiente && !edicion && (
          <FilaCuenta
            titulo="Correo por verificar"
            icono={MailQuestionMark}
            etiqueta={<Etiqueta variante="advertencia">Pendiente</Etiqueta>}
          >
            <ConfirmarCodigo
              key={estado.pendiente.venceEn}
              pendiente={estado.pendiente}
              alCompletar={completar}
            />
          </FilaCuenta>
        )}
        {(vigentes < MAXIMO_CORREOS_RECUPERACION || agregando) && (
          <FilaCuenta
            titulo="Agregar un correo"
            icono={MailPlus}
            detalle={
              vigentes === 0
                ? 'Todavía no tienes correos de recuperación.'
                : 'Puedes registrar uno más.'
            }
            acciones={
              !edicion && (
                <Boton
                  aria-label="Agregar un correo de recuperación"
                  onClick={function () {
                    editar(null);
                  }}
                >
                  Agregar
                </Boton>
              )
            }
          >
            {agregando && formulario}
          </FilaCuenta>
        )}
      </TarjetaFilas>
    </>
  );
}

export function CorreosRecuperacion() {
  const consulta = useQuery({
    queryKey: clavesCorreosRecuperacion.estado,
    queryFn: obtenerCorreosRecuperacion,
    retry: false,
  });
  if (consulta.isPending) {
    return (
      <p role="status" className="text-texto-suave">
        Cargando tus correos de recuperación…
      </p>
    );
  }
  if (consulta.isError) {
    return (
      <MensajeError
        error={consulta.error}
        alReintentar={function () {
          void consulta.refetch();
        }}
      />
    );
  }
  return <ContenidoCorreos estado={consulta.data} />;
}
