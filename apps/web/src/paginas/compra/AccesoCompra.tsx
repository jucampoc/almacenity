import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router';
import type { AceptacionesAcceso, TextoLegal } from '@almacenity/tipos';
import { registrarCuentaCliente } from '../../api/compra';
import { EntrarConGoogle } from '../../componentes/cuentas/EntrarConGoogle';
import { PasoAceptaciones } from '../../componentes/cuentas/PasoAceptaciones';
import { CampoTexto } from '../../componentes/formulario/CampoTexto';
import { ErroresApi } from '../../componentes/formulario/ErroresApi';
import {
  CLASES_BOTON_PRINCIPAL,
  CLASES_BOTON_SECUNDARIO,
  CLASES_BOTON_TEXTO,
} from '../../componentes/formulario/estilos';
import { RUTA_OLVIDE_CONTRASENA } from '../../rutas/navegacion';
import { textosPendientesDe } from '../../sesion/aceptaciones';
import { RUTA_VERIFICACION_MFA } from '../../sesion/almacenamiento';
import { useSesion } from '../../sesion/useSesion';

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
        <RegistroCompra
          codigoEmpresa={codigoEmpresa}
          alEntrar={function () {
            asignarModo('entrar');
          }}
        />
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
  const [textos, asignarTextos] = useState<TextoLegal[] | null>(null);

  async function entrar(aceptaciones?: AceptacionesAcceso) {
    asignarError(null);
    asignarEnviando(true);
    try {
      const resultado = await (aceptaciones
        ? iniciarSesionCentral(codigoEmpresa, correo, contrasena, aceptaciones)
        : iniciarSesionCentral(codigoEmpresa, correo, contrasena));
      if (resultado === 'mfa') {
        navegar(RUTA_VERIFICACION_MFA, { replace: true, state: { origen: rutaRetorno } });
      }
    } catch (motivo) {
      const pendientes = textosPendientesDe(motivo);
      asignarTextos(pendientes);
      if (pendientes) {
        asignarError(aceptaciones ? motivo : null);
        asignarEnviando(false);
        return;
      }
      asignarError(motivo);
      asignarContrasena('');
      asignarEnviando(false);
    }
  }

  if (textos) {
    return (
      <PasoAceptaciones
        key={JSON.stringify(textos)}
        textos={textos}
        enviando={enviando}
        error={error}
        alAceptar={function (aceptaciones) {
          void entrar(aceptaciones);
        }}
        alCancelar={function () {
          asignarTextos(null);
          asignarError(null);
          asignarContrasena('');
        }}
      />
    );
  }

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={function (evento) {
        evento.preventDefault();
        void entrar();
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
      <EntrarConGoogle
        codigoEmpresa={codigoEmpresa}
        origen={rutaRetorno}
        deshabilitado={enviando}
      />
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

interface PropiedadesRegistro {
  codigoEmpresa: string;
  alEntrar: () => void;
}

function RegistroCompra({ codigoEmpresa, alEntrar }: PropiedadesRegistro) {
  const [registro, asignarRegistro] = useState<RegistroSolicitado | null>(null);
  if (registro) {
    return (
      <EnlaceEnviado
        codigoEmpresa={codigoEmpresa}
        registro={registro}
        alEntrar={alEntrar}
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
        ayuda="Te enviaremos un enlace para confirmarlo. Al abrirlo eliges tu contraseña."
        required
        maxLength={254}
        value={correo}
        onChange={function (evento) {
          asignarCorreo(evento.target.value);
        }}
      />
      <ErroresApi error={error} />
      <button type="submit" disabled={enviando} className={CLASES_BOTON_PRINCIPAL}>
        {enviando ? 'Enviando…' : 'Enviar enlace'}
      </button>
    </form>
  );
}

interface PropiedadesEnlaceEnviado {
  codigoEmpresa: string;
  registro: RegistroSolicitado;
  alEntrar: () => void;
  alVolver: () => void;
}

function EnlaceEnviado({ codigoEmpresa, registro, alEntrar, alVolver }: PropiedadesEnlaceEnviado) {
  const [mensaje, asignarMensaje] = useState(registro.mensaje);
  const [enviando, asignarEnviando] = useState(false);
  const [error, asignarError] = useState<unknown>(null);

  async function reenviar() {
    asignarError(null);
    asignarEnviando(true);
    try {
      const respuesta = await registrarCuentaCliente({ codigoEmpresa, correo: registro.correo });
      asignarMensaje(respuesta.mensaje);
    } catch (motivo) {
      asignarError(motivo);
    }
    asignarEnviando(false);
  }

  return (
    <div className="flex flex-col gap-4">
      <p role="status" className="text-cuerpo text-texto">
        {mensaje}
      </p>
      <p className="text-cuerpo text-texto-suave">
        Abre el enlace, crea tu cuenta y vuelve a esta pestaña para terminar el pedido. No la
        cierres: aquí sigue tu compra.
      </p>
      <ErroresApi error={error} />
      <button type="button" onClick={alEntrar} className={CLASES_BOTON_PRINCIPAL}>
        Ya creé mi cuenta
      </button>
      <div className="flex flex-col gap-2 sm:flex-row sm:justify-between">
        <button
          type="button"
          disabled={enviando}
          onClick={function () {
            void reenviar();
          }}
          className={CLASES_BOTON_TEXTO}
        >
          {enviando ? 'Enviando…' : 'Enviar otro enlace'}
        </button>
        <button type="button" onClick={alVolver} className={CLASES_BOTON_TEXTO}>
          Usar otro correo
        </button>
      </div>
    </div>
  );
}
