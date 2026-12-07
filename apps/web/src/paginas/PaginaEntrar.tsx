import { useState, type FormEvent } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router';
import { CODIGO_MAXIMO_SESIONES } from '@almacenity/tipos';
import { ErrorApi } from '../api/cliente';
import { IndicadorCarga } from '../componentes/IndicadorCarga';
import { CampoTexto } from '../componentes/formulario/CampoTexto';
import { ErroresApi } from '../componentes/formulario/ErroresApi';
import { CLASES_BOTON_PRINCIPAL } from '../componentes/formulario/estilos';
import { RUTA_OLVIDE_CONTRASENA, type EstadoInicioSesion } from '../rutas/navegacion';
import { RUTA_VERIFICACION_MFA } from '../sesion/almacenamiento';
import { useSesion } from '../sesion/useSesion';
import { useTituloDocumento } from '../utilidades/useTituloDocumento';

export const AYUDA_MAXIMO_SESIONES =
  'Para cerrar una sesión, abre «Mis sesiones» en un dispositivo donde sigas conectado y elige «Cerrar» en la que ya no uses, o «Cerrar las demás».';

function esMaximoSesiones(error: unknown): boolean {
  if (!(error instanceof ErrorApi) || error.estado !== 409) {
    return false;
  }
  const datos = error.datos;
  return (
    datos !== null &&
    typeof datos === 'object' &&
    (datos as Record<string, unknown>).codigo === CODIGO_MAXIMO_SESIONES
  );
}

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

  if (cargando) {
    return <IndicadorCarga />;
  }
  if (usuario && !enviando) {
    return <Navigate to="/" replace />;
  }

  async function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    asignarError(null);
    asignarEnviando(true);
    try {
      const resultado = await iniciarSesionCentral(codigoEmpresa, correo, contrasena);
      if (resultado === 'mfa') {
        navegar(RUTA_VERIFICACION_MFA, { replace: true, state: { origen: estado?.origen } });
        return;
      }
      navegar(estado?.origen ?? '/', { replace: true });
    } catch (motivo) {
      asignarError(motivo);
      asignarContrasena('');
      asignarEnviando(false);
    }
  }

  return (
    <main className="flex min-h-dvh items-center justify-center bg-fondo px-4 py-8">
      <div className="w-full max-w-sm rounded-lg border border-borde bg-superficie p-6">
        <h1 className="mb-6 flex justify-center">
          <img src="/logo-completo.webp" alt="Almacenity" width={200} height={159} />
        </h1>
        <form
          className="flex flex-col gap-4"
          onSubmit={function (evento) {
            void enviar(evento);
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
