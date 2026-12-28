import { Heading } from '@astryxdesign/core/Heading';
import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router';
import { Aviso } from '../../componentes/Aviso';
import { Boton } from '../../componentes/formulario/Boton';
import { registrarCuentaCliente } from '../../api/compra';
import { CampoTexto } from '../../componentes/formulario/CampoTexto';
import { ErroresApi } from '../../componentes/formulario/ErroresApi';
import type { EstadoInicioSesion } from '../../rutas/navegacion';
import { RUTA_INICIAR_SESION } from '../../sesion/almacenamiento';

interface PropiedadesAcceso {
  codigoEmpresa: string;
  rutaRetorno: string;
  otraEmpresa: boolean;
}

export function AccesoCompra({ codigoEmpresa, rutaRetorno, otraEmpresa }: PropiedadesAcceso) {
  const [registro, asignarRegistro] = useState(false);
  const navegar = useNavigate();

  function entrar() {
    const estado: EstadoInicioSesion = { origen: rutaRetorno };
    navegar(
      { pathname: RUTA_INICIAR_SESION, search: `?empresa=${encodeURIComponent(codigoEmpresa)}` },
      { state: estado },
    );
  }

  return (
    <section aria-labelledby="titulo-acceso" className="flex flex-col gap-4">
      <Heading level={2} id="titulo-acceso" className="text-subtitulo font-semibold">
        Tu cuenta de cliente
      </Heading>
      {otraEmpresa && (
        <Aviso role="note" variante="informacion">
          En esta pestaña tienes abierta la sesión de otra empresa. Para comprar en esta tienda,
          entra con tu cuenta de cliente de esta tienda; la sesión de la otra empresa sigue abierta
          en sus pestañas.
        </Aviso>
      )}
      <div role="group" aria-label="Elige cómo continuar" className="grid grid-cols-2 gap-2">
        <Boton onClick={entrar} variante="secundario">
          Ya tengo cuenta
        </Boton>
        <Boton
          aria-pressed={registro}
          onClick={function () {
            asignarRegistro(true);
          }}
          variante={registro ? 'principal' : 'secundario'}
        >
          Crear cuenta
        </Boton>
      </div>
      {registro && <RegistroCompra codigoEmpresa={codigoEmpresa} alEntrar={entrar} />}
    </section>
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
      <Boton type="submit" disabled={enviando} variante="principal">
        {enviando ? 'Enviando…' : 'Enviar enlace'}
      </Boton>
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
      <Boton onClick={alEntrar} variante="principal">
        Ya creé mi cuenta
      </Boton>
      <div className="flex flex-col gap-2 sm:flex-row sm:justify-between">
        <Boton
          disabled={enviando}
          onClick={function () {
            void reenviar();
          }}
          variante="texto"
        >
          {enviando ? 'Enviando…' : 'Enviar otro enlace'}
        </Boton>
        <Boton onClick={alVolver} variante="texto">
          Usar otro correo
        </Boton>
      </div>
    </div>
  );
}
