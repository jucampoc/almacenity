import { useState, type FormEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { KeyRound, Smartphone } from 'lucide-react';
import type { RegistroTotpCuenta } from '@almacenity/tipos';
import { Boton } from '../../componentes/formulario/Boton';
import {
  clavesSoporte,
  confirmarTotpOperador,
  iniciarSesionOperador,
  nuevoTotpOperador,
  obtenerMfaOperador,
  opcionesPasskeyOperador,
  opcionesRegistroOperador,
  registrarPasskeyOperador,
  usarCodigoOperador,
  verificarPasskeyOperador,
  verificarTotpOperador,
} from '../../api/soporte';
import { MensajeError } from '../../componentes/MensajeError';
import { CampoTexto } from '../../componentes/formulario/CampoTexto';
import { ErroresApi } from '../../componentes/formulario/ErroresApi';
import { CodigosRecuperacion } from '../../componentes/mfa/CodigosRecuperacion';
import { FormularioCodigoMfa } from '../../componentes/mfa/FormularioCodigoMfa';
import { RegistroTotp } from '../../componentes/mfa/RegistroTotp';
import { crearPasskey, passkeysDisponibles, usarPasskey } from '../../componentes/mfa/webauthn';
import { CargandoSoporte } from './CargandoSoporte';
import { errorDeFactor } from './factores';

export function FormularioOperador({ alEntrar }: { alEntrar: () => void }) {
  const [correo, asignarCorreo] = useState('');
  const [contrasena, asignarContrasena] = useState('');
  const [enviando, asignarEnviando] = useState(false);
  const [error, asignarError] = useState<unknown>(null);

  async function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    asignarError(null);
    asignarEnviando(true);
    try {
      await iniciarSesionOperador(correo.trim(), contrasena);
      alEntrar();
    } catch (motivo) {
      asignarError(motivo);
      asignarContrasena('');
    } finally {
      asignarEnviando(false);
    }
  }

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={function (evento) {
        void enviar(evento);
      }}
    >
      <CampoTexto
        id="correo-operador"
        etiqueta="Correo"
        name="correo"
        type="email"
        autoComplete="username"
        required
        maxLength={254}
        value={correo}
        onChange={function (evento) {
          asignarCorreo(evento.target.value);
        }}
      />
      <CampoTexto
        id="contrasena-operador"
        etiqueta="Contraseña"
        name="contrasena"
        type="password"
        autoComplete="current-password"
        required
        maxLength={200}
        value={contrasena}
        onChange={function (evento) {
          asignarContrasena(evento.target.value);
        }}
      />
      <ErroresApi error={error} />
      <Boton type="submit" disabled={enviando} variante="principal">
        {enviando ? 'Ingresando…' : 'Ingresar'}
      </Boton>
    </form>
  );
}

interface PropiedadesMfaOperador {
  alCompletar: () => void;
  alMostrarCodigos: () => void;
}

export function MfaOperador({ alCompletar, alMostrarCodigos }: PropiedadesMfaOperador) {
  const consulta = useQuery({ queryKey: clavesSoporte.mfa, queryFn: obtenerMfaOperador });
  const [registroTotp, asignarRegistroTotp] = useState<RegistroTotpCuenta | null>(null);
  const [codigos, asignarCodigos] = useState<string[]>([]);
  const [conRecuperacion, asignarConRecuperacion] = useState(false);
  const [ocupado, asignarOcupado] = useState(false);
  const [error, asignarError] = useState<unknown>(null);

  function terminar(respuesta: { codigosRecuperacion?: string[] | null }) {
    if (respuesta.codigosRecuperacion && respuesta.codigosRecuperacion.length > 0) {
      asignarCodigos(respuesta.codigosRecuperacion);
      alMostrarCodigos();
    } else {
      alCompletar();
    }
  }

  async function intentar(accion: () => Promise<void>) {
    asignarError(null);
    asignarOcupado(true);
    try {
      await accion();
    } catch (motivo) {
      asignarError(errorDeFactor(motivo));
    } finally {
      asignarOcupado(false);
    }
  }

  if (codigos.length > 0) {
    return (
      <CodigosRecuperacion
        codigos={codigos}
        textoBoton="Ya los guardé, continuar"
        alContinuar={alCompletar}
      />
    );
  }
  if (consulta.isPending) {
    return <CargandoSoporte />;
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

  const { totp, passkeys } = consulta.data;
  if (totp !== 'confirmado' && passkeys === 0) {
    return (
      <div className="flex flex-col gap-4">
        <p className="text-cuerpo text-texto">
          Configura un segundo factor para usar tu cuenta de operador.
        </p>
        {registroTotp ? (
          <RegistroTotp
            registro={registroTotp}
            alConfirmar={async function (codigo) {
              terminar(await confirmarTotpOperador(codigo));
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
                  void intentar(async function () {
                    const opciones = await opcionesRegistroOperador();
                    terminar(await registrarPasskeyOperador(await crearPasskey(opciones)));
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
                void intentar(async function () {
                  asignarRegistroTotp(await nuevoTotpOperador());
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
  }

  const conTotp = totp === 'confirmado';
  return (
    <div className="flex flex-col gap-4">
      <p className="text-cuerpo text-texto">Confirma que eres tú con uno de tus factores.</p>
      {passkeys > 0 && passkeysDisponibles() && (
        <Boton
          disabled={ocupado}
          variante="principal"
          icono={KeyRound}
          onClick={function () {
            void intentar(async function () {
              const opciones = await opcionesPasskeyOperador();
              terminar(await verificarPasskeyOperador(await usarPasskey(opciones)));
            });
          }}
        >
          Usar mi llave de acceso
        </Boton>
      )}
      <ErroresApi error={error} />
      {conTotp && !conRecuperacion && (
        <FormularioCodigoMfa
          id="codigo-totp"
          etiqueta="Código de tu app de autenticación"
          textoBoton="Verificar"
          alEnviar={async function (codigo) {
            terminar(await verificarTotpOperador(codigo));
          }}
        />
      )}
      {conRecuperacion ? (
        <FormularioCodigoMfa
          id="codigo-recuperacion"
          etiqueta="Código de recuperación"
          ayuda="Cada código sirve una sola vez."
          textoBoton="Usar código de recuperación"
          recuperacion
          alEnviar={async function (codigo) {
            terminar(await usarCodigoOperador(codigo));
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
    </div>
  );
}
