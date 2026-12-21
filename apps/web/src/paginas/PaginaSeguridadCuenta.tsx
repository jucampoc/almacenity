import { useQuery, useQueryClient } from '@tanstack/react-query';
import { KeyRound, ListChecks, Smartphone, Trash2 } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import type {
  EstadoMfaCuenta,
  Reautenticacion,
  RegistroTotpCuenta,
  RespuestaAccesoMfa,
} from '@almacenity/tipos';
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
} from '../api/mfa';
import { AvisoExito } from '../componentes/AvisoExito';
import { MensajeError } from '../componentes/MensajeError';
import { ErroresApi } from '../componentes/formulario/ErroresApi';
import {
  CLASES_BOTON_PRINCIPAL,
  CLASES_BOTON_SECUNDARIO,
  CLASES_BOTON_TEXTO,
} from '../componentes/formulario/estilos';
import { TAMANO_ICONO } from '../componentes/iconos';
import { CodigosRecuperacion } from '../componentes/mfa/CodigosRecuperacion';
import { FormularioCodigoMfa } from '../componentes/mfa/FormularioCodigoMfa';
import { RegistroTotp } from '../componentes/mfa/RegistroTotp';
import {
  MENSAJE_PASSKEY_CANCELADA,
  crearPasskey,
  passkeysDisponibles,
  usarPasskey,
} from '../componentes/mfa/webauthn';
import { useSesion } from '../sesion/useSesion';
import { formatearFechaHora } from '../utilidades/fechas';
import { useTituloDocumento } from '../utilidades/useTituloDocumento';
import { AVISO_SIN_FACTORES } from './acceso/PasoVerificacionMfa';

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
  const [error, asignarError] = useState<unknown>(null);
  const [ocupado, asignarOcupado] = useState(false);
  const [recuperacionElegida, asignarConRecuperacion] = useState(!estado.totp);
  const admiteRecuperacion = !sinRecuperacion && !estado.codigosRecuperacionDeshabilitados;
  const conRecuperacion = admiteRecuperacion && recuperacionElegida;

  return (
    <div className="flex flex-col gap-3">
      <p className="text-cuerpo text-texto">Antes, confirma que eres tú con un factor vigente.</p>
      {estado.passkeys.length > 0 && passkeysDisponibles() && (
        <button
          type="button"
          disabled={ocupado}
          className={CLASES_BOTON_SECUNDARIO}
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
          <KeyRound size={TAMANO_ICONO.control} aria-hidden="true" />
          Usar mi llave de acceso
        </button>
      )}
      <ErroresApi error={error} />
      {!sinRecuperacion && !admiteRecuperacion && (
        <p className="text-cuerpo text-texto-suave">
          Tus códigos de recuperación están deshabilitados y no sirven para confirmar.
        </p>
      )}
      {conRecuperacion && (
        <FormularioCodigoMfa
          id="reautenticacion-recuperacion"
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
            id="reautenticacion-totp"
            etiqueta="Código de tu app de autenticación"
            textoBoton="Confirmar"
            alEnviar={function (codigo) {
              return alConfirmar({ tipo: 'totp', codigo });
            }}
          />
          {admiteRecuperacion && (
            <button
              type="button"
              className={`${CLASES_BOTON_TEXTO} self-start`}
              onClick={function () {
                asignarConRecuperacion(true);
              }}
            >
              Usar un código de recuperación
            </button>
          )}
        </>
      )}
    </div>
  );
}

function Tarjeta({
  titulo,
  icono,
  children,
}: {
  titulo: string;
  icono: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="flex h-full flex-col gap-3 rounded-lg border border-borde bg-superficie p-4">
      <h2 className="flex items-center gap-2 text-subtitulo font-semibold text-texto">
        {icono}
        {titulo}
      </h2>
      {children}
    </section>
  );
}

export function PaginaSeguridadCuenta() {
  useTituloDocumento('Seguridad de la cuenta');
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
      <CodigosRecuperacion
        codigos={codigos}
        textoBoton="Ya los guardé"
        alContinuar={function () {
          asignarCodigos(null);
        }}
      />
    );
  } else if (reemplazo) {
    contenido = (
      <CodigosRecuperacion
        codigos={[reemplazo]}
        reemplazo
        textoBoton="Ya lo guardé"
        alContinuar={function () {
          asignarReemplazo(null);
        }}
      />
    );
  } else if (accion) {
    const estado = consulta.data;
    contenido = (
      <section className="flex max-w-xl flex-col gap-4 rounded-lg border border-borde bg-superficie p-4">
        <h2 className="text-subtitulo font-semibold text-texto">{TITULOS[accion.tipo]}</h2>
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
        <button
          type="button"
          className={`${CLASES_BOTON_TEXTO} self-start`}
          onClick={function () {
            asignarAccion(null);
            asignarRegistroTotp(null);
          }}
        >
          Cancelar
        </button>
      </section>
    );
  } else {
    const estado = consulta.data;
    contenido = (
      <div className="grid grid-cols-1 items-stretch gap-4 @3xl:grid-cols-3">
        <Tarjeta
          titulo="Llaves de acceso"
          icono={<KeyRound size={TAMANO_ICONO.nav} aria-hidden="true" />}
        >
          {estado.passkeys.length === 0 ? (
            <p className="text-cuerpo text-texto-suave">Aún no tienes llaves de acceso.</p>
          ) : (
            <ul className="flex flex-col gap-2">
              {estado.passkeys.map(function (passkey, indice) {
                return (
                  <li
                    key={passkey.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-borde p-3"
                  >
                    <div className="flex flex-col text-cuerpo-pequeno">
                      <span className="text-cuerpo-destacado text-texto">Llave {indice + 1}</span>
                      <span className="text-texto-suave">
                        Creada: {formatearFechaHora(passkey.creadaEn)}
                      </span>
                      <span className="text-texto-suave">
                        Último uso:{' '}
                        {passkey.ultimoUsoEn ? formatearFechaHora(passkey.ultimoUsoEn) : 'nunca'}
                      </span>
                    </div>
                    <button
                      type="button"
                      className={CLASES_BOTON_TEXTO}
                      aria-label={`Quitar la llave ${indice + 1}`}
                      onClick={function () {
                        iniciar({ tipo: 'quitar-passkey', id: passkey.id });
                      }}
                    >
                      <Trash2 size={TAMANO_ICONO.control} aria-hidden="true" />
                      Quitar
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
          {passkeysDisponibles() && (
            <button
              type="button"
              className={`${CLASES_BOTON_PRINCIPAL} mt-auto`}
              onClick={function () {
                iniciar({ tipo: 'agregar-passkey' });
              }}
            >
              <KeyRound size={TAMANO_ICONO.control} aria-hidden="true" />
              Agregar una llave de acceso
            </button>
          )}
        </Tarjeta>
        <Tarjeta
          titulo="App de autenticación"
          icono={<Smartphone size={TAMANO_ICONO.nav} aria-hidden="true" />}
        >
          <p className="text-cuerpo text-texto-suave">
            {estado.totp
              ? 'Configurada. Puedes reemplazarla por otra o quitarla si tienes otro factor.'
              : 'No configurada. Puedes usarla como respaldo de tus llaves de acceso.'}
          </p>
          <div className="mt-auto flex flex-wrap gap-2">
            <button
              type="button"
              className={CLASES_BOTON_SECUNDARIO}
              onClick={function () {
                iniciar({ tipo: 'configurar-totp' });
              }}
            >
              {estado.totp ? 'Reemplazar' : 'Configurar'}
            </button>
            {estado.totp && (
              <button
                type="button"
                className={CLASES_BOTON_TEXTO}
                onClick={function () {
                  iniciar({ tipo: 'quitar-totp' });
                }}
              >
                <Trash2 size={TAMANO_ICONO.control} aria-hidden="true" />
                Quitar
              </button>
            )}
          </div>
        </Tarjeta>
        <Tarjeta
          titulo="Códigos de recuperación"
          icono={<ListChecks size={TAMANO_ICONO.nav} aria-hidden="true" />}
        >
          <p className="text-cuerpo text-texto-suave">{textoCodigos(estado)}</p>
          <button
            type="button"
            className={`${CLASES_BOTON_SECUNDARIO} mt-auto`}
            onClick={function () {
              iniciar({ tipo: 'codigos' });
            }}
          >
            Generar códigos nuevos
          </button>
        </Tarjeta>
      </div>
    );
  }

  return (
    <div className="@container flex w-full flex-col gap-4 md:gap-6">
      <header className="flex flex-col gap-1">
        <h1 className="text-titulo font-bold text-texto">Seguridad de la cuenta</h1>
        <p className="text-cuerpo text-texto-suave">
          Tu cuenta usa verificación en dos pasos. Ten al menos un factor de respaldo. Cada cambio
          cierra tus otras sesiones.
        </p>
      </header>
      {aviso && <AvisoExito mensaje={aviso} />}
      <ErroresApi error={error} />
      {contenido}
      <p className="max-w-3xl text-cuerpo-pequeno text-texto-suave">{AVISO_SIN_FACTORES}</p>
    </div>
  );
}
