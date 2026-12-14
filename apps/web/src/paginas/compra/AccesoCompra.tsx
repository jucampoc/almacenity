import type { TextoLegal } from '@almacenity/tipos';
import { useQuery } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router';
import {
  condicionesRegistroCliente,
  registrarCuentaCliente,
  verificarRegistroCliente,
} from '../../api/compra';
import {
  CamposContrasenaNueva,
  MENSAJE_CONFIRMACION_DISTINTA,
} from '../../componentes/cuentas/CamposContrasenaNueva';
import { IndicadorCarga } from '../../componentes/IndicadorCarga';
import { CampoTexto } from '../../componentes/formulario/CampoTexto';
import { ErroresApi } from '../../componentes/formulario/ErroresApi';
import {
  CLASES_BOTON_PRINCIPAL,
  CLASES_BOTON_SECUNDARIO,
  CLASES_BOTON_TEXTO,
} from '../../componentes/formulario/estilos';
import { RUTA_OLVIDE_CONTRASENA } from '../../rutas/navegacion';
import { RUTA_VERIFICACION_MFA } from '../../sesion/almacenamiento';
import { useSesion } from '../../sesion/useSesion';
import { versionDe } from '../../compra/textosLegales';
import { AceptacionesLegales } from './textosLegales';

type Modo = 'entrar' | 'registro';

interface PropiedadesAcceso {
  codigoEmpresa: string;
  rutaRetorno: string;
  otraEmpresa: boolean;
}

export function AccesoCompra({ codigoEmpresa, rutaRetorno, otraEmpresa }: PropiedadesAcceso) {
  const [modo, asignarModo] = useState<Modo>('entrar');
  return (
    <section aria-labelledby="titulo-acceso" className="flex flex-col gap-4">
      <h2 id="titulo-acceso" className="text-subtitulo font-semibold text-texto">
        Tu cuenta de cliente
      </h2>
      {otraEmpresa && (
        <p
          role="note"
          className="rounded-md bg-informacion-suave px-4 py-3 text-cuerpo text-informacion-texto"
        >
          En esta pestaña tienes abierta la sesión de otra empresa. Para comprar en esta tienda,
          entra con tu cuenta de cliente de esta tienda; la sesión de la otra empresa sigue abierta
          en sus pestañas.
        </p>
      )}
      <div role="group" aria-label="Elige cómo continuar" className="grid grid-cols-2 gap-2">
        <button
          type="button"
          aria-pressed={modo === 'entrar'}
          onClick={function () {
            asignarModo('entrar');
          }}
          className={modo === 'entrar' ? CLASES_BOTON_PRINCIPAL : CLASES_BOTON_SECUNDARIO}
        >
          Ya tengo cuenta
        </button>
        <button
          type="button"
          aria-pressed={modo === 'registro'}
          onClick={function () {
            asignarModo('registro');
          }}
          className={modo === 'registro' ? CLASES_BOTON_PRINCIPAL : CLASES_BOTON_SECUNDARIO}
        >
          Crear cuenta
        </button>
      </div>
      {modo === 'entrar' ? (
        <FormularioEntrar codigoEmpresa={codigoEmpresa} rutaRetorno={rutaRetorno} />
      ) : (
        <RegistroCompra codigoEmpresa={codigoEmpresa} />
      )}
    </section>
  );
}

interface PropiedadesEntrar {
  codigoEmpresa: string;
  rutaRetorno: string;
}

function FormularioEntrar({ codigoEmpresa, rutaRetorno }: PropiedadesEntrar) {
  const { iniciarSesionCentral } = useSesion();
  const navegar = useNavigate();
  const [correo, asignarCorreo] = useState('');
  const [contrasena, asignarContrasena] = useState('');
  const [enviando, asignarEnviando] = useState(false);
  const [error, asignarError] = useState<unknown>(null);

  async function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    asignarError(null);
    asignarEnviando(true);
    try {
      const resultado = await iniciarSesionCentral(codigoEmpresa, correo, contrasena);
      if (resultado === 'mfa') {
        navegar(RUTA_VERIFICACION_MFA, { replace: true, state: { origen: rutaRetorno } });
      }
    } catch (motivo) {
      asignarError(motivo);
      asignarContrasena('');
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
        id="correo-compra"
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
        id="contrasena-compra"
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
      <button type="submit" disabled={enviando} className={CLASES_BOTON_PRINCIPAL}>
        {enviando ? 'Ingresando…' : 'Entrar y continuar'}
      </button>
      <Link
        to={RUTA_OLVIDE_CONTRASENA}
        className="flex min-h-12 items-center justify-center text-cuerpo font-semibold text-texto-primario underline"
      >
        Olvidé mi contraseña
      </Link>
    </form>
  );
}

interface RegistroSolicitado {
  correo: string;
  mensaje: string;
}

function RegistroCompra({ codigoEmpresa }: { codigoEmpresa: string }) {
  const condiciones = useQuery({
    queryKey: ['compra', 'condiciones-registro', codigoEmpresa],
    queryFn: condicionesRegistroCliente,
    staleTime: 60_000,
  });
  const [registro, asignarRegistro] = useState<RegistroSolicitado | null>(null);

  if (condiciones.isPending) {
    return <IndicadorCarga />;
  }
  if (condiciones.isError) {
    return <ErroresApi error={condiciones.error} />;
  }
  if (registro) {
    return (
      <CompletarRegistro
        codigoEmpresa={codigoEmpresa}
        registro={registro}
        textos={condiciones.data.textos}
        alVolver={function () {
          asignarRegistro(null);
        }}
      />
    );
  }
  return <FormularioCorreo codigoEmpresa={codigoEmpresa} alSolicitar={asignarRegistro} />;
}

interface PropiedadesFormularioCorreo {
  codigoEmpresa: string;
  alSolicitar: (registro: RegistroSolicitado) => void;
}

function FormularioCorreo({ codigoEmpresa, alSolicitar }: PropiedadesFormularioCorreo) {
  const [correo, asignarCorreo] = useState('');
  const [enviando, asignarEnviando] = useState(false);
  const [error, asignarError] = useState<unknown>(null);

  async function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    asignarError(null);
    asignarEnviando(true);
    try {
      const datos = { codigoEmpresa, correo: correo.trim() };
      const respuesta = await registrarCuentaCliente(datos);
      alSolicitar({ correo: datos.correo, mensaje: respuesta.mensaje });
    } catch (motivo) {
      asignarError(motivo);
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
        id="correo-registro"
        etiqueta="Correo"
        name="correo"
        type="email"
        autoComplete="email"
        ayuda="Te enviaremos un código para verificarlo. Después eliges tu contraseña."
        required
        maxLength={254}
        value={correo}
        onChange={function (evento) {
          asignarCorreo(evento.target.value);
        }}
      />
      <ErroresApi error={error} />
      <button type="submit" disabled={enviando} className={CLASES_BOTON_PRINCIPAL}>
        {enviando ? 'Enviando…' : 'Enviar código'}
      </button>
    </form>
  );
}

interface PropiedadesCompletar {
  codigoEmpresa: string;
  registro: RegistroSolicitado;
  textos: TextoLegal[];
  alVolver: () => void;
}

function CompletarRegistro({ codigoEmpresa, registro, textos, alVolver }: PropiedadesCompletar) {
  const { aplicarResultadoCentral } = useSesion();
  const [codigo, asignarCodigo] = useState('');
  const [nombre, asignarNombre] = useState('');
  const [contrasena, asignarContrasena] = useState('');
  const [confirmacion, asignarConfirmacion] = useState('');
  const [errorConfirmacion, asignarErrorConfirmacion] = useState<string | undefined>();
  const [aceptados, asignarAceptados] = useState<Record<string, boolean>>({});
  const [mensaje, asignarMensaje] = useState(registro.mensaje);
  const [enviando, asignarEnviando] = useState(false);
  const [error, asignarError] = useState<unknown>(null);
  const todosAceptados = textos.every(function (texto) {
    return aceptados[texto.finalidad] === true;
  });

  async function verificar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    asignarError(null);
    if (contrasena !== confirmacion) {
      asignarErrorConfirmacion(MENSAJE_CONFIRMACION_DISTINTA);
      return;
    }
    asignarEnviando(true);
    try {
      const resultado = await verificarRegistroCliente({
        codigoEmpresa,
        correo: registro.correo,
        codigo,
        nombre: nombre.trim(),
        contrasena,
        aceptaciones: {
          terminos: versionDe(textos, 'terminos'),
          avisoTratamiento: versionDe(textos, 'aviso_tratamiento'),
        },
      });
      await aplicarResultadoCentral(resultado);
    } catch (motivo) {
      asignarError(motivo);
      asignarCodigo('');
      asignarEnviando(false);
    }
  }

  async function reenviar() {
    asignarError(null);
    try {
      const respuesta = await registrarCuentaCliente({ codigoEmpresa, correo: registro.correo });
      asignarMensaje(respuesta.mensaje);
    } catch (motivo) {
      asignarError(motivo);
    }
  }

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={function (evento) {
        void verificar(evento);
      }}
    >
      <p role="status" className="text-cuerpo text-texto">
        {mensaje}
      </p>
      <CampoTexto
        id="codigo-verificacion"
        etiqueta="Código de verificación"
        name="codigo"
        inputMode="numeric"
        autoComplete="one-time-code"
        pattern="[0-9]{6}"
        required
        maxLength={6}
        value={codigo}
        onChange={function (evento) {
          asignarCodigo(evento.target.value.replace(/\D/g, ''));
        }}
      />
      <CampoTexto
        id="nombre-registro"
        etiqueta="Nombre"
        name="nombre"
        autoComplete="name"
        required
        maxLength={100}
        value={nombre}
        onChange={function (evento) {
          asignarNombre(evento.target.value);
        }}
      />
      <CamposContrasenaNueva
        contrasena={contrasena}
        confirmacion={confirmacion}
        errorConfirmacion={errorConfirmacion}
        alCambiarContrasena={asignarContrasena}
        alCambiarConfirmacion={function (valor) {
          asignarConfirmacion(valor);
          asignarErrorConfirmacion(undefined);
        }}
      />
      <AceptacionesLegales textos={textos} aceptados={aceptados} alCambiar={asignarAceptados} />
      <ErroresApi error={error} />
      <button
        type="submit"
        disabled={enviando || codigo.length !== 6 || !todosAceptados}
        className={CLASES_BOTON_PRINCIPAL}
      >
        {enviando ? 'Creando cuenta…' : 'Crear cuenta y continuar'}
      </button>
      <div className="flex flex-col gap-2 sm:flex-row sm:justify-between">
        <button
          type="button"
          onClick={function () {
            void reenviar();
          }}
          className={CLASES_BOTON_TEXTO}
        >
          Enviar otro código
        </button>
        <button type="button" onClick={alVolver} className={CLASES_BOTON_TEXTO}>
          Usar otro correo
        </button>
      </div>
    </form>
  );
}
