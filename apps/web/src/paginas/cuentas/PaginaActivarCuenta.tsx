import { ExternalLink } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router';
import type { DatosActivacion, TextoLegal } from '@almacenity/tipos';
import { activarCuenta, consultarActivacion } from '../../api/cuentas';
import {
  CamposContrasenaNueva,
  MENSAJE_CONFIRMACION_DISTINTA,
} from '../../componentes/cuentas/CamposContrasenaNueva';
import { EnlaceIncompleto } from '../../componentes/cuentas/EnlaceIncompleto';
import { MarcoPublico } from '../../componentes/cuentas/MarcoPublico';
import { useEnlaceCuenta } from '../../componentes/cuentas/useEnlaceCuenta';
import { IndicadorCarga } from '../../componentes/IndicadorCarga';
import { CampoTexto } from '../../componentes/formulario/CampoTexto';
import { ErroresApi } from '../../componentes/formulario/ErroresApi';
import { CLASES_BOTON_PRINCIPAL } from '../../componentes/formulario/estilos';
import { TAMANO_ICONO } from '../../componentes/iconos';
import { RUTA_INICIO } from '../../rutas/navegacion';
import { RUTA_INICIAR_SESION } from '../../sesion/almacenamiento';
import { useSesion } from '../../sesion/useSesion';
import { useTituloDocumento } from '../../utilidades/useTituloDocumento';

const ETIQUETAS_TEXTOS: Record<TextoLegal['finalidad'], string> = {
  terminos: 'Acepto los términos y condiciones',
  aviso_tratamiento: 'Acepto el aviso de tratamiento de datos personales',
};

const NOMBRES_TEXTOS: Record<TextoLegal['finalidad'], string> = {
  terminos: 'Leer los términos y condiciones',
  aviso_tratamiento: 'Leer el aviso de tratamiento de datos',
};

function versionDe(textos: TextoLegal[], finalidad: TextoLegal['finalidad']): string {
  return (
    textos.find(function (texto) {
      return texto.finalidad === finalidad;
    })?.version ?? ''
  );
}

export function PaginaActivarCuenta() {
  useTituloDocumento('Activar cuenta');
  const enlace = useEnlaceCuenta();
  const navegar = useNavigate();
  const { aplicarResultadoCentral } = useSesion();
  const [datos, asignarDatos] = useState<DatosActivacion | null>(null);
  const [errorConsulta, asignarErrorConsulta] = useState<unknown>(null);
  const [nombre, asignarNombre] = useState('');
  const [contrasena, asignarContrasena] = useState('');
  const [confirmacion, asignarConfirmacion] = useState('');
  const [errorConfirmacion, asignarErrorConfirmacion] = useState<string | undefined>();
  const [aceptados, asignarAceptados] = useState<Record<string, boolean>>({});
  const [enviando, asignarEnviando] = useState(false);
  const [error, asignarError] = useState<unknown>(null);

  useEffect(
    function () {
      if (!enlace) {
        return;
      }
      let vigente = true;
      consultarActivacion(enlace)
        .then(function (respuesta) {
          if (vigente) {
            asignarDatos(respuesta);
            asignarNombre(respuesta.nombre);
          }
        })
        .catch(function (motivo: unknown) {
          if (vigente) {
            asignarErrorConsulta(motivo);
          }
        });
      return function () {
        vigente = false;
      };
    },
    [enlace],
  );

  if (!enlace) {
    return (
      <MarcoPublico titulo="Activar cuenta">
        <EnlaceIncompleto />
      </MarcoPublico>
    );
  }
  if (errorConsulta) {
    return (
      <MarcoPublico titulo="Activar cuenta">
        <ErroresApi error={errorConsulta} />
        <p className="text-cuerpo text-texto-suave">
          Pide a quien administra tu empresa que te envíe una invitación nueva.
        </p>
      </MarcoPublico>
    );
  }
  if (!datos) {
    return <IndicadorCarga />;
  }
  const textos = datos.textos;
  const todosAceptados = textos.every(function (texto) {
    return aceptados[texto.finalidad] === true;
  });

  async function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    if (!enlace) {
      return;
    }
    asignarError(null);
    if (contrasena !== confirmacion) {
      asignarErrorConfirmacion(MENSAJE_CONFIRMACION_DISTINTA);
      return;
    }
    asignarEnviando(true);
    try {
      const resultado = await activarCuenta({
        codigoEmpresa: enlace.codigoEmpresa,
        token: enlace.token,
        nombre: nombre.trim(),
        contrasena,
        aceptaciones: {
          terminos: versionDe(textos, 'terminos'),
          avisoTratamiento: versionDe(textos, 'aviso_tratamiento'),
        },
      });
      const acceso = await aplicarResultadoCentral(resultado);
      if (acceso === 'mfa') {
        navegar(RUTA_INICIAR_SESION, { replace: true, state: { origen: RUTA_INICIO } });
        return;
      }
      navegar(RUTA_INICIO, { replace: true });
    } catch (motivo) {
      asignarError(motivo);
      asignarContrasena('');
      asignarConfirmacion('');
      asignarEnviando(false);
    }
  }

  return (
    <MarcoPublico
      titulo="Activar cuenta"
      descripcion={`Elige tu contraseña para activar la cuenta de ${datos.correo}. Al activarla, este correo queda verificado.`}
    >
      <form
        className="flex flex-col gap-4"
        onSubmit={function (evento) {
          void enviar(evento);
        }}
      >
        <CampoTexto
          id="nombre"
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
        <CampoTexto
          id="correo"
          etiqueta="Correo de acceso"
          name="correo"
          type="email"
          autoComplete="username"
          readOnly
          value={datos.correo}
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
        <fieldset className="flex flex-col gap-3">
          <legend className="mb-2 text-cuerpo font-semibold text-texto">
            Términos y tratamiento de datos
          </legend>
          {textos.map(function (texto) {
            return (
              <div key={texto.finalidad} className="flex flex-col gap-1">
                <a
                  href={texto.url}
                  target="_blank"
                  rel="noreferrer"
                  className="flex min-h-12 items-center gap-2 text-cuerpo font-semibold text-texto-primario underline"
                >
                  <ExternalLink size={TAMANO_ICONO.control} aria-hidden="true" />
                  {NOMBRES_TEXTOS[texto.finalidad]}
                </a>
                <label className="flex min-h-12 items-center gap-2 text-cuerpo text-texto">
                  <input
                    type="checkbox"
                    name={texto.finalidad}
                    required
                    checked={aceptados[texto.finalidad] === true}
                    onChange={function (evento) {
                      asignarAceptados({
                        ...aceptados,
                        [texto.finalidad]: evento.target.checked,
                      });
                    }}
                    className="h-5 w-5 rounded-sm border-borde-interactivo"
                  />
                  {ETIQUETAS_TEXTOS[texto.finalidad]}
                </label>
              </div>
            );
          })}
        </fieldset>
        {datos.requiereMfa && (
          <p className="text-cuerpo-pequeno text-texto-suave">
            Tu cuenta administra la empresa: después de elegir la contraseña configurarás la
            verificación en dos pasos antes de entrar.
          </p>
        )}
        <ErroresApi error={error} />
        <button
          type="submit"
          disabled={enviando || !todosAceptados}
          className={CLASES_BOTON_PRINCIPAL}
        >
          {enviando ? 'Activando…' : 'Activar cuenta'}
        </button>
      </form>
    </MarcoPublico>
  );
}
