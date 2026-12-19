import { useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router';
import type { AceptacionesAcceso, TextoLegal } from '@almacenity/tipos';
import { AvisoExito } from '../componentes/AvisoExito';
import { IndicadorCarga } from '../componentes/IndicadorCarga';
import { EntrarConGoogle } from '../componentes/cuentas/EntrarConGoogle';
import { PasoAceptaciones } from '../componentes/cuentas/PasoAceptaciones';
import { CampoTexto } from '../componentes/formulario/CampoTexto';
import { ErroresApi } from '../componentes/formulario/ErroresApi';
import { CLASES_BOTON_PRINCIPAL } from '../componentes/formulario/estilos';
import { RUTA_OLVIDE_CONTRASENA, type EstadoInicioSesion } from '../rutas/navegacion';
import { textosPendientesDe } from '../sesion/aceptaciones';
import { RUTA_VERIFICACION_MFA } from '../sesion/almacenamiento';
import { esMaximoSesiones } from '../sesion/maximoSesiones';
import { useSesion } from '../sesion/useSesion';
import { useTituloDocumento } from '../utilidades/useTituloDocumento';

export const AYUDA_MAXIMO_SESIONES =
  'Para cerrar una sesión, abre «Mis sesiones» en un dispositivo donde sigas conectado y elige «Cerrar» en la que ya no uses, o «Cerrar las demás».';

export function PaginaEntrar() {
  useTituloDocumento('Entrar');
  const { usuario, cargando, iniciarSesionCentral } = useSesion();
  const navegar = useNavigate();
  const ubicacion = useLocation();
  const estado = ubicacion.state as EstadoInicioSesion | null;
  const [codigoEmpresa, asignarCodigoEmpresa] = useState('');
  const [correo, asignarCorreo] = useState('');
  const [contrasena, asignarContrasena] = useState('');
  const [enviando, asignarEnviando] = useState(false);
  const [error, asignarError] = useState<unknown>(null);
  const [textos, asignarTextos] = useState<TextoLegal[] | null>(null);

  if (cargando) {
    return <IndicadorCarga />;
  }
  if (usuario && !enviando) {
    return <Navigate to="/" replace />;
  }

  async function entrar(aceptaciones?: AceptacionesAcceso) {
    asignarError(null);
    asignarEnviando(true);
    try {
      const resultado = await (aceptaciones
        ? iniciarSesionCentral(codigoEmpresa, correo, contrasena, aceptaciones)
        : iniciarSesionCentral(codigoEmpresa, correo, contrasena));
      if (resultado === 'mfa') {
        navegar(RUTA_VERIFICACION_MFA, { replace: true, state: { origen: estado?.origen } });
        return;
      }
      navegar(estado?.origen ?? '/', { replace: true });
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

  function volver() {
    asignarTextos(null);
    asignarError(null);
    asignarContrasena('');
  }

  if (textos) {
    return (
      <main className="flex min-h-dvh items-center justify-center bg-fondo px-4 py-8">
        <div className="flex w-full max-w-md flex-col gap-4 rounded-lg border border-borde bg-superficie p-6">
          <h1 className="text-titulo font-bold text-texto">Términos y tratamiento de datos</h1>
          <PasoAceptaciones
            key={JSON.stringify(textos)}
            textos={textos}
            enviando={enviando}
            error={error}
            alAceptar={function (aceptaciones) {
              void entrar(aceptaciones);
            }}
            alCancelar={volver}
          />
        </div>
      </main>
    );
  }

  return (
    <main className="flex min-h-dvh items-center justify-center bg-fondo px-4 py-8">
      <div className="w-full max-w-sm rounded-lg border border-borde bg-superficie p-6">
        <h1 className="mb-6 flex justify-center">
          <img src="/logo-completo.webp" alt="Almacenity" width={200} height={159} />
        </h1>
        {estado?.aviso && (
          <div className="mb-4">
            <AvisoExito mensaje={estado.aviso} />
          </div>
        )}
        <form
          className="flex flex-col gap-4"
          onSubmit={function (evento) {
            evento.preventDefault();
            void entrar();
          }}
        >
          <CampoTexto
            id="codigo-empresa"
            etiqueta="Código de empresa"
            name="codigoEmpresa"
            autoComplete="organization"
            autoCapitalize="none"
            spellCheck={false}
            required
            maxLength={60}
            ayuda="Te lo da la empresa donde trabajas o compras."
            value={codigoEmpresa}
            onChange={function (evento) {
              asignarCodigoEmpresa(evento.target.value);
            }}
          />
          <CampoTexto
            id="correo"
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
            id="contrasena"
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
          {esMaximoSesiones(error) && (
            <p className="text-cuerpo-pequeno text-texto-suave">{AYUDA_MAXIMO_SESIONES}</p>
          )}
          <button type="submit" disabled={enviando} className={CLASES_BOTON_PRINCIPAL}>
            {enviando ? 'Ingresando…' : 'Ingresar'}
          </button>
        </form>
        <p className="mt-4 text-cuerpo-pequeno text-texto-suave">
          Después de entrar por aquí por primera vez, ya no podrás entrar con tu teléfono.
        </p>
        <div className="mt-4">
          <EntrarConGoogle
            codigoEmpresa={codigoEmpresa}
            origen={estado?.origen ?? '/'}
            deshabilitado={enviando}
          />
        </div>
        <Link
          to={RUTA_OLVIDE_CONTRASENA}
          className="mt-4 flex min-h-12 items-center justify-center text-cuerpo font-semibold text-texto-primario underline"
        >
          Olvidé mi contraseña
        </Link>
        <Link
          to="/catalogo"
          className="mt-6 block text-center text-cuerpo font-semibold text-texto-primario underline"
        >
          Ver el catálogo sin iniciar sesión
        </Link>
      </div>
    </main>
  );
}
