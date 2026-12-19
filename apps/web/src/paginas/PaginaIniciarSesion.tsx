import { useState, type FormEvent } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router';
import { AvisoExito } from '../componentes/AvisoExito';
import { IndicadorCarga } from '../componentes/IndicadorCarga';
import { useConfiguracionCentral } from '../carrito/useCompraCentral';
import { CampoTexto } from '../componentes/formulario/CampoTexto';
import { ErroresApi } from '../componentes/formulario/ErroresApi';
import { CLASES_BOTON_PRINCIPAL } from '../componentes/formulario/estilos';
import type { EstadoInicioSesion } from '../rutas/navegacion';
import { RUTA_VERIFICACION_MFA } from '../sesion/almacenamiento';
import { useSesion } from '../sesion/useSesion';

const CLASES_ENLACE =
  'mt-3 block text-center text-cuerpo font-semibold text-texto-primario underline';

export function PaginaIniciarSesion() {
  const { usuario, cargando, iniciarSesion } = useSesion();
  const { compraCentral, entradaCentral } = useConfiguracionCentral();
  const navegar = useNavigate();
  const ubicacion = useLocation();
  const estado = ubicacion.state as EstadoInicioSesion | null;
  const [telefono, asignarTelefono] = useState(estado?.telefono ?? '');
  const [contrasena, asignarContrasena] = useState('');
  const [enviando, asignarEnviando] = useState(false);
  const [error, asignarError] = useState<unknown>(null);

  const origen = estado?.origen ?? '/';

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
      const resultado = await iniciarSesion(telefono, contrasena);
      if (resultado === 'mfa') {
        navegar(RUTA_VERIFICACION_MFA, { replace: true, state: { origen } });
        return;
      }
      navegar(origen, { replace: true });
    } catch (motivo) {
      asignarError(motivo);
      asignarEnviando(false);
    }
  }

  return (
    <main className="flex min-h-dvh items-center justify-center bg-fondo px-4">
      <div className="w-full max-w-sm rounded-lg bg-superficie p-6 border border-borde">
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
            void enviar(evento);
          }}
        >
          <CampoTexto
            id="telefono"
            etiqueta="Teléfono"
            name="telefono"
            type="tel"
            inputMode="numeric"
            autoComplete="username"
            value={telefono}
            onChange={function (evento) {
              asignarTelefono(evento.target.value);
            }}
          />
          <CampoTexto
            id="contrasena"
            etiqueta="Contraseña"
            name="contrasena"
            type="password"
            autoComplete="current-password"
            value={contrasena}
            onChange={function (evento) {
              asignarContrasena(evento.target.value);
            }}
          />
          <ErroresApi error={error} />
          <button type="submit" disabled={enviando} className={CLASES_BOTON_PRINCIPAL}>
            {enviando ? 'Ingresando…' : 'Ingresar'}
          </button>
        </form>
        {compraCentral === 'no_configurada' && (
          <p className="mt-6 text-center text-cuerpo-pequeno text-texto-suave">
            ¿No tienes cuenta?{' '}
            <Link
              to="/registro"
              state={estado ? { origen: estado.origen } : undefined}
              className="font-semibold text-texto-primario underline"
            >
              Créala
            </Link>
          </p>
        )}
        <p className="mt-6 text-center text-cuerpo-pequeno text-texto-suave">
          Si ya confirmaste tu correo o ya entraste por el acceso nuevo, entra con el código de tu
          empresa y tu correo.
        </p>
        {entradaCentral && new URL(entradaCentral).origin !== window.location.origin ? (
          <a href={entradaCentral} className={CLASES_ENLACE}>
            Entrar con código de empresa y correo
          </a>
        ) : (
          <Link
            to="/entrar"
            state={estado ? { origen: estado.origen } : undefined}
            className={CLASES_ENLACE}
          >
            Entrar con código de empresa y correo
          </Link>
        )}
        <Link to="/catalogo" className={CLASES_ENLACE}>
          Ver el catálogo sin iniciar sesión
        </Link>
      </div>
    </main>
  );
}
