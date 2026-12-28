import { BotonTemaEsquina } from '../../componentes/BotonTema';
import { Heading } from '@astryxdesign/core/Heading';
import { useEffect, useState, type ReactNode } from 'react';
import { KeyRound, Smartphone } from 'lucide-react';
import { useNavigate } from 'react-router';
import type {
  AceptacionesAcceso,
  AccesoCompletado,
  EstadoIngresoMfa,
  RegistroTotpCuenta,
  RespuestaAccesoMfa,
} from '@almacenity/tipos';
import { Boton } from '../../componentes/formulario/Boton';
import {
  confirmarTotpIngreso,
  estadoIngreso,
  nuevoTotpIngreso,
  opcionesPasskeyIngreso,
  opcionesRegistroIngreso,
  registrarPasskeyIngreso,
  usarCodigoIngreso,
  verificarPasskeyIngreso,
  verificarTotpIngreso,
} from '../../api/mfa';
import { PasoAceptaciones } from '../../componentes/cuentas/PasoAceptaciones';
import { IndicadorCarga } from '../../componentes/IndicadorCarga';
import { ErroresApi } from '../../componentes/formulario/ErroresApi';
import { CodigosRecuperacion } from '../../componentes/mfa/CodigosRecuperacion';
import { FormularioCodigoMfa } from '../../componentes/mfa/FormularioCodigoMfa';
import { RegistroTotp } from '../../componentes/mfa/RegistroTotp';
import {
  MENSAJE_PASSKEY_CANCELADA,
  crearPasskey,
  passkeysDisponibles,
  usarPasskey,
} from '../../componentes/mfa/webauthn';
import { textosPendientesDe } from '../../sesion/aceptaciones';
import { useSesion } from '../../sesion/useSesion';
import { EnlaceVolverInicio, LogoPortada } from './EnlacesPortada';

export const AVISO_SIN_FACTORES =
  'Si perdiste todos tus factores y tus códigos de recuperación, nadie de tu empresa puede quitarte este paso. Solo puedes pedir la recuperación central de tu cuenta si registraste antes un correo de recuperación.';

function errorDePasskey(motivo: unknown): unknown {
  return motivo instanceof Error && motivo.name !== 'ErrorApi'
    ? new Error(MENSAJE_PASSKEY_CANCELADA)
    : motivo;
}

export function PasoVerificacionMfa({ origen }: { origen: string }) {
  const { ingresoMfa, completarAcceso, descartarIngresoMfa } = useSesion();
  const navegar = useNavigate();
  const token = ingresoMfa?.ingreso.token ?? null;
  const [estado, asignarEstado] = useState<EstadoIngresoMfa | null>(null);
  const [errorEstado, asignarErrorEstado] = useState<unknown>(null);
  const [registroTotp, asignarRegistroTotp] = useState<RegistroTotpCuenta | null>(null);
  const [conRecuperacion, asignarConRecuperacion] = useState(false);
  const [pendiente, asignarPendiente] = useState<{
    acceso: AccesoCompletado;
    codigos: string[];
  } | null>(null);
  const [ocupado, asignarOcupado] = useState(false);
  const [error, asignarError] = useState<unknown>(null);
  const [aceptaciones, asignarAceptaciones] = useState<AceptacionesAcceso | undefined>();

  useEffect(
    function () {
      if (!token) {
        return;
      }
      let vigente = true;
      estadoIngreso(token)
        .then(function (respuesta) {
          if (vigente) {
            asignarEstado(respuesta);
          }
        })
        .catch(function (motivo: unknown) {
          if (vigente) {
            asignarErrorEstado(motivo);
          }
        });
      return function () {
        vigente = false;
      };
    },
    [token],
  );

  if (pendiente) {
    return (
      <Marco>
        <CodigosRecuperacion
          codigos={pendiente.codigos}
          reemplazo={estado?.requiere === 'verificacion'}
          textoBoton={
            estado?.requiere === 'verificacion'
              ? 'Ya lo guardé, continuar'
              : 'Ya los guardé, continuar'
          }
          alContinuar={function () {
            void completarAcceso(pendiente.acceso).then(function () {
              navegar(origen, { replace: true });
            });
          }}
        />
      </Marco>
    );
  }
  if (!token) {
    return null;
  }

  async function terminar(respuesta: RespuestaAccesoMfa) {
    if (respuesta.codigosRecuperacion && respuesta.codigosRecuperacion.length > 0) {
      asignarPendiente({ acceso: respuesta.acceso, codigos: respuesta.codigosRecuperacion });
      return;
    }
    await completarAcceso(respuesta.acceso);
    navegar(origen, { replace: true });
  }

  async function confirmar(accion: () => Promise<RespuestaAccesoMfa>) {
    let respuesta: RespuestaAccesoMfa;
    try {
      respuesta = await accion();
    } catch (motivo) {
      const textos = textosPendientesDe(motivo);
      if (textos && estado) {
        asignarEstado({ ...estado, aceptaciones: textos });
        asignarAceptaciones(undefined);
        asignarError(motivo);
      }
      throw motivo;
    }
    await terminar(respuesta);
  }

  async function conPasskey(accion: () => Promise<RespuestaAccesoMfa>) {
    asignarError(null);
    asignarOcupado(true);
    try {
      await confirmar(accion);
    } catch (motivo) {
      asignarError(errorDePasskey(motivo));
    } finally {
      asignarOcupado(false);
    }
  }

  function cancelar() {
    descartarIngresoMfa();
  }

  const ingresoToken = token;
  let contenido;
  if (errorEstado) {
    contenido = <ErroresApi error={errorEstado} />;
  } else if (!estado) {
    contenido = <IndicadorCarga />;
  } else if (estado.aceptaciones.length > 0 && !aceptaciones) {
    contenido = (
      <PasoAceptaciones
        key={JSON.stringify(estado.aceptaciones)}
        textos={estado.aceptaciones}
        error={error}
        alAceptar={function (aceptadas) {
          asignarError(null);
          asignarAceptaciones(aceptadas);
        }}
      />
    );
  } else if (estado.requiere === 'enrolamiento') {
    contenido = (
      <div className="flex flex-col gap-4">
        <p className="text-cuerpo text-texto">
          Tu cuenta administra la empresa, así que necesita un segundo paso para entrar. Te
          recomendamos una llave de acceso: usa la huella, el rostro o el bloqueo de tu dispositivo.
        </p>
        {registroTotp ? (
          <RegistroTotp
            registro={registroTotp}
            alConfirmar={async function (codigo) {
              await confirmar(function () {
                return confirmarTotpIngreso(ingresoToken, codigo, aceptaciones);
              });
            }}
          />
        ) : (
          <>
            {passkeysDisponibles() && (
              <Boton
                disabled={ocupado}
                variante="principal"
                icono={KeyRound}
                onClick={function () {
                  void conPasskey(async function () {
                    const opciones = await opcionesRegistroIngreso(ingresoToken);
                    return registrarPasskeyIngreso(
                      ingresoToken,
                      await crearPasskey(opciones),
                      aceptaciones,
                    );
                  });
                }}
              >
                Crear una llave de acceso
              </Boton>
            )}
            <Boton
              disabled={ocupado}
              variante="secundario"
              icono={Smartphone}
              onClick={function () {
                asignarError(null);
                asignarOcupado(true);
                nuevoTotpIngreso(ingresoToken)
                  .then(asignarRegistroTotp)
                  .catch(asignarError)
                  .finally(function () {
                    asignarOcupado(false);
                  });
              }}
            >
              Usar una app de autenticación
            </Boton>
          </>
        )}
        <ErroresApi error={error} />
      </div>
    );
  } else {
    contenido = (
      <div className="flex flex-col gap-4">
        <p className="text-cuerpo text-texto">Confirma que eres tú con uno de tus factores.</p>
        {estado.passkeys > 0 && passkeysDisponibles() && (
          <Boton
            disabled={ocupado}
            variante="principal"
            icono={KeyRound}
            onClick={function () {
              void conPasskey(async function () {
                const opciones = await opcionesPasskeyIngreso(ingresoToken);
                return verificarPasskeyIngreso(
                  ingresoToken,
                  await usarPasskey(opciones),
                  aceptaciones,
                );
              });
            }}
          >
            Usar mi llave de acceso
          </Boton>
        )}
        <ErroresApi error={error} />
        {estado.totp && !conRecuperacion && (
          <FormularioCodigoMfa
            id="codigo-totp"
            etiqueta="Código de tu app de autenticación"
            textoBoton="Verificar"
            alEnviar={async function (codigo) {
              await confirmar(function () {
                return verificarTotpIngreso(ingresoToken, codigo, aceptaciones);
              });
            }}
          />
        )}
        {conRecuperacion || !estado.totp ? (
          <FormularioCodigoMfa
            id="codigo-recuperacion"
            etiqueta="Código de recuperación"
            ayuda="Cada código sirve una sola vez."
            textoBoton="Usar código de recuperación"
            recuperacion
            alEnviar={async function (codigo) {
              await confirmar(function () {
                return usarCodigoIngreso(ingresoToken, codigo, aceptaciones);
              });
            }}
          />
        ) : (
          <Boton
            variante="texto"
            className="self-start"
            onClick={function () {
              asignarConRecuperacion(true);
            }}
          >
            Usar un código de recuperación
          </Boton>
        )}
        <p className="text-cuerpo-pequeno text-texto-suave">{AVISO_SIN_FACTORES}</p>
      </div>
    );
  }

  return (
    <Marco conPortada>
      {contenido}
      <Boton onClick={cancelar} variante="texto" className="self-center">
        Cancelar e iniciar sesión de nuevo
      </Boton>
    </Marco>
  );
}

function Marco({ conPortada = false, children }: { conPortada?: boolean; children: ReactNode }) {
  return (
    <main className="relative flex min-h-dvh items-center justify-center bg-fondo px-4 py-16">
      <BotonTemaEsquina />
      <div className="flex w-full max-w-md flex-col gap-6 rounded-lg border border-borde bg-superficie p-6">
        {conPortada && <LogoPortada />}
        <Heading level={1}>Verificación en dos pasos</Heading>
        {children}
        {conPortada && <EnlaceVolverInicio />}
      </div>
    </main>
  );
}
