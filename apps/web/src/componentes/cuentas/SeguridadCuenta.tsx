import { Card } from '@astryxdesign/core/Card';
import { Heading } from '@astryxdesign/core/Heading';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { KeyRound, ListChecks, Smartphone, Trash2 } from 'lucide-react';
import { useId, useState } from 'react';
import type {
  EstadoMfaCuenta,
  Reautenticacion,
  RegistroTotpCuenta,
  RespuestaAccesoMfa,
} from '@almacenity/tipos';
import { Boton } from '../formulario/Boton';
import {
  clavesMfa,
  confirmarTotp,
  eliminarPasskey,
  eliminarTotp,
  nuevoTotp,
  obtenerEstadoMfa,
  opcionesReautenticacion,
  opcionesRegistroPasskey,
  regenerarCodigos,
  registrarPasskey,
} from '../../api/mfa';
import { AvisoExito } from '../AvisoExito';
import { Etiqueta } from '../Etiqueta';
import { MensajeError } from '../MensajeError';
import { ErroresApi } from '../formulario/ErroresApi';
import { FilaCuenta, TarjetaFilas } from './FilaCuenta';
import { CodigosRecuperacion } from '../mfa/CodigosRecuperacion';
import { FormularioCodigoMfa } from '../mfa/FormularioCodigoMfa';
import { RegistroTotp } from '../mfa/RegistroTotp';
import {
  MENSAJE_PASSKEY_CANCELADA,
  crearPasskey,
  passkeysDisponibles,
  usarPasskey,
} from '../mfa/webauthn';
import { useSesion } from '../../sesion/useSesion';
import { formatearFechaHora } from '../../utilidades/fechas';
import { AVISO_SIN_FACTORES } from '../../paginas/acceso/PasoVerificacionMfa';

type Accion =
  | { tipo: 'agregar-passkey' }
  | { tipo: 'configurar-totp' }
  | { tipo: 'quitar-totp' }
  | { tipo: 'quitar-passkey'; id: number }
  | { tipo: 'codigos' };

const TITULOS: Record<Accion['tipo'], string> = {
  'agregar-passkey': 'Agregar una llave de acceso',
  'configurar-totp': 'Configurar la app de autenticación',
  'quitar-totp': 'Quitar la app de autenticación',
  'quitar-passkey': 'Quitar la llave de acceso',
  codigos: 'Generar códigos de recuperación nuevos',
};

function errorDePasskey(motivo: unknown): unknown {
  return motivo instanceof Error && motivo.name !== 'ErrorApi'
    ? new Error(MENSAJE_PASSKEY_CANCELADA)
    : motivo;
}

function textoCodigos(estado: EstadoMfaCuenta): string {
  if (estado.codigosRecuperacionDeshabilitados) {
    return 'Tus códigos quedaron deshabilitados por demasiados intentos fallidos. Para volver a tenerlos, genera códigos nuevos con tu llave de acceso o tu app.';
  }
  return estado.codigosRecuperacionDisponibles === 1
    ? 'Te queda 1 código sin usar.'
    : `Te quedan ${estado.codigosRecuperacionDisponibles} códigos sin usar.`;
}

export function Reautenticar({
  estado,
  alConfirmar,
  sinRecuperacion = false,
}: {
  estado: EstadoMfaCuenta;
  sinRecuperacion?: boolean;
  alConfirmar: (reautenticacion: Reautenticacion) => Promise<void>;
}) {
  const idCampo = useId();
  const [error, asignarError] = useState<unknown>(null);
  const [ocupado, asignarOcupado] = useState(false);
  const [recuperacionElegida, asignarConRecuperacion] = useState(!estado.totp);
  const admiteRecuperacion = !sinRecuperacion && !estado.codigosRecuperacionDeshabilitados;
  const conRecuperacion = admiteRecuperacion && recuperacionElegida;

  return (
    <div className="flex flex-col gap-3">
      <p className="text-cuerpo text-texto">Antes, confirma que eres tú con un factor vigente.</p>
      {estado.passkeys.length > 0 && passkeysDisponibles() && (
        <Boton
          disabled={ocupado}
          variante="secundario"
          icono={KeyRound}
          onClick={function () {
            asignarError(null);
            asignarOcupado(true);
            opcionesReautenticacion()
              .then(usarPasskey)
              .then(function (respuesta) {
                return alConfirmar({
                  tipo: 'passkey',
                  respuesta: respuesta as unknown as Record<string, unknown>,
                });
              })
              .catch(function (motivo: unknown) {
                asignarError(errorDePasskey(motivo));
              })
              .finally(function () {
                asignarOcupado(false);
              });
          }}
        >
          Usar mi llave de acceso
        </Boton>
      )}
      <ErroresApi error={error} />
      {!sinRecuperacion && !admiteRecuperacion && (
        <p className="text-cuerpo text-texto-suave">
          Tus códigos de recuperación están deshabilitados y no sirven para confirmar.
        </p>
      )}
      {conRecuperacion && (
        <FormularioCodigoMfa
          id={`${idCampo}-recuperacion`}
          etiqueta="Código de recuperación"
          textoBoton="Confirmar"
          recuperacion
          alEnviar={function (codigo) {
            return alConfirmar({ tipo: 'recuperacion', codigo });
          }}
        />
      )}
      {!conRecuperacion && estado.totp && (
        <>
          <FormularioCodigoMfa
            id={`${idCampo}-totp`}
            etiqueta="Código de tu app de autenticación"
            textoBoton="Confirmar"
            alEnviar={function (codigo) {
              return alConfirmar({ tipo: 'totp', codigo });
            }}
          />
          {admiteRecuperacion && (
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
        </>
      )}
    </div>
  );
}

export function SeguridadCuenta() {
  const clienteConsultas = useQueryClient();
  const { completarAcceso } = useSesion();
  const consulta = useQuery({ queryKey: clavesMfa.estado, queryFn: obtenerEstadoMfa });
  const [accion, asignarAccion] = useState<Accion | null>(null);
  const [registroTotp, asignarRegistroTotp] = useState<RegistroTotpCuenta | null>(null);
  const [codigos, asignarCodigos] = useState<string[] | null>(null);
  const [reemplazo, asignarReemplazo] = useState<string | null>(null);
  const [aviso, asignarAviso] = useState<string | null>(null);
  const [error, asignarError] = useState<unknown>(null);

  async function aplicar(respuesta: RespuestaAccesoMfa, mensaje: string) {
    await completarAcceso(respuesta.acceso);
    asignarAccion(null);
    asignarRegistroTotp(null);
    asignarAviso(mensaje);
    await clienteConsultas.invalidateQueries({ queryKey: clavesMfa.estado });
  }

  async function ejecutar(actual: Accion, reautenticacion: Reautenticacion) {
    if (actual.tipo === 'configurar-totp') {
      const { codigoReemplazo, ...registro } = await nuevoTotp(reautenticacion);
      asignarReemplazo(codigoReemplazo ?? null);
      asignarRegistroTotp(registro);
      return;
    }
    if (actual.tipo === 'agregar-passkey') {
      const { codigoReemplazo, ...opciones } = await opcionesRegistroPasskey(reautenticacion);
      asignarReemplazo(codigoReemplazo ?? null);
      let respuesta;
      try {
        respuesta = await crearPasskey(opciones);
      } catch (motivo) {
        if (codigoReemplazo) {
          asignarAccion(null);
          asignarError(errorDePasskey(motivo));
          return;
        }
        throw errorDePasskey(motivo);
      }
      await aplicar(await registrarPasskey(respuesta), 'Se agregó la llave de acceso.');
      return;
    }
    if (actual.tipo === 'quitar-totp') {
      const quitada = await eliminarTotp(reautenticacion);
      asignarReemplazo(quitada.codigosRecuperacion?.[0] ?? null);
      await aplicar(quitada, 'Se quitó la app de autenticación.');
      return;
    }
    if (actual.tipo === 'quitar-passkey') {
      const quitada = await eliminarPasskey(actual.id, reautenticacion);
      asignarReemplazo(quitada.codigosRecuperacion?.[0] ?? null);
      await aplicar(quitada, 'Se quitó la llave de acceso.');
      return;
    }
    const regenerados = await regenerarCodigos(reautenticacion);
    asignarCodigos(regenerados.codigosRecuperacion);
    await aplicar(regenerados, 'Se generaron códigos nuevos; los anteriores ya no sirven.');
  }

  function iniciar(nueva: Accion) {
    asignarAviso(null);
    asignarError(null);
    asignarCodigos(null);
    asignarReemplazo(null);
    asignarRegistroTotp(null);
    asignarAccion(nueva);
  }

  let contenido;
  if (consulta.isPending) {
    contenido = (
      <p role="status" className="text-texto-suave">
        Cargando tus factores…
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
  } else if (codigos) {
    contenido = (
      <Card>
        <CodigosRecuperacion
          codigos={codigos}
          textoBoton="Ya los guardé"
          alContinuar={function () {
            asignarCodigos(null);
          }}
        />
      </Card>
    );
  } else if (reemplazo) {
    contenido = (
      <Card>
        <CodigosRecuperacion
          codigos={[reemplazo]}
          reemplazo
          textoBoton="Ya lo guardé"
          alContinuar={function () {
            asignarReemplazo(null);
          }}
        />
      </Card>
    );
  } else {
    const estado = consulta.data;
    const ocupada = accion !== null;
    const panel = accion && (
      <>
        <Heading level={4} className="text-cuerpo-destacado font-semibold">
          {TITULOS[accion.tipo]}
        </Heading>
        {registroTotp ? (
          <RegistroTotp
            registro={registroTotp}
            alConfirmar={async function (codigo) {
              await aplicar(await confirmarTotp(codigo), 'Se configuró la app de autenticación.');
            }}
          />
        ) : (
          <Reautenticar
            estado={estado}
            alConfirmar={function (reautenticacion) {
              return ejecutar(accion, reautenticacion);
            }}
          />
        )}
        <Boton
          variante="texto"
          className="self-start"
          onClick={function () {
            asignarAccion(null);
            asignarRegistroTotp(null);
          }}
        >
          Cancelar
        </Boton>
      </>
    );
    contenido = (
      <TarjetaFilas>
        <FilaCuenta
          titulo="Llaves de acceso"
          icono={KeyRound}
          detalle={
            estado.passkeys.length === 0
              ? 'Aún no tienes llaves de acceso.'
              : 'Entra con la huella, el rostro o el PIN de tu dispositivo.'
          }
          acciones={
            passkeysDisponibles() &&
            !ocupada && (
              <Boton
                aria-label="Agregar una llave de acceso"
                onClick={function () {
                  iniciar({ tipo: 'agregar-passkey' });
                }}
              >
                Agregar
              </Boton>
            )
          }
          contenido={
            estado.passkeys.length > 0 && (
              <ul className="flex flex-col gap-2">
                {estado.passkeys.map(function (passkey, indice) {
                  return (
                    <li
                      key={passkey.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-fondo px-3 py-2"
                    >
                      <div className="flex min-w-0 flex-col text-cuerpo-pequeno">
                        <span className="text-cuerpo text-texto">Llave {indice + 1}</span>
                        <span className="text-texto-suave">
                          Creada: {formatearFechaHora(passkey.creadaEn)} · Último uso:{' '}
                          {passkey.ultimoUsoEn ? formatearFechaHora(passkey.ultimoUsoEn) : 'nunca'}
                        </span>
                      </div>
                      {!ocupada && (
                        <Boton
                          variante="texto"
                          icono={Trash2}
                          aria-label={`Quitar la llave ${indice + 1}`}
                          onClick={function () {
                            iniciar({ tipo: 'quitar-passkey', id: passkey.id });
                          }}
                        >
                          Quitar
                        </Boton>
                      )}
                    </li>
                  );
                })}
              </ul>
            )
          }
        >
          {(accion?.tipo === 'agregar-passkey' || accion?.tipo === 'quitar-passkey') && panel}
        </FilaCuenta>
        <FilaCuenta
          titulo="App de autenticación"
          icono={Smartphone}
          etiqueta={
            <Etiqueta variante={estado.totp ? 'exito' : 'neutra'}>
              {estado.totp ? 'Configurada' : 'Sin configurar'}
            </Etiqueta>
          }
          detalle={
            estado.totp
              ? 'Puedes reemplazarla por otra o quitarla si tienes otro factor.'
              : 'Puedes usarla como respaldo de tus llaves de acceso.'
          }
          acciones={
            !ocupada && (
              <>
                {estado.totp && (
                  <Boton
                    variante="texto"
                    icono={Trash2}
                    onClick={function () {
                      iniciar({ tipo: 'quitar-totp' });
                    }}
                  >
                    Quitar
                  </Boton>
                )}
                <Boton
                  onClick={function () {
                    iniciar({ tipo: 'configurar-totp' });
                  }}
                >
                  {estado.totp ? 'Reemplazar' : 'Configurar'}
                </Boton>
              </>
            )
          }
        >
          {(accion?.tipo === 'configurar-totp' || accion?.tipo === 'quitar-totp') && panel}
        </FilaCuenta>
        <FilaCuenta
          titulo="Códigos de recuperación"
          icono={ListChecks}
          etiqueta={
            estado.codigosRecuperacionDeshabilitados && (
              <Etiqueta variante="peligro">Deshabilitados</Etiqueta>
            )
          }
          detalle={textoCodigos(estado)}
          acciones={
            !ocupada && (
              <Boton
                onClick={function () {
                  iniciar({ tipo: 'codigos' });
                }}
              >
                Generar códigos nuevos
              </Boton>
            )
          }
        >
          {accion?.tipo === 'codigos' && panel}
        </FilaCuenta>
      </TarjetaFilas>
    );
  }

  return (
    <div className="flex w-full flex-col gap-4">
      {aviso && <AvisoExito mensaje={aviso} />}
      <ErroresApi error={error} />
      {contenido}
      <p className="max-w-3xl text-cuerpo-pequeno text-texto-suave">{AVISO_SIN_FACTORES}</p>
    </div>
  );
}
