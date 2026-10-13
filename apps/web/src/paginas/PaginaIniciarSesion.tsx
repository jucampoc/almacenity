import { useState, type FormEvent } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router';
import { IndicadorCarga } from '../componentes/IndicadorCarga';
import { CampoTexto } from '../componentes/formulario/CampoTexto';
import { ErroresApi } from '../componentes/formulario/ErroresApi';
import { CLASES_BOTON_PRINCIPAL } from '../componentes/formulario/estilos';
import type { EstadoInicioSesion } from '../rutas/navegacion';
import { useSesion } from '../sesion/useSesion';

export function PaginaIniciarSesion() {
  const { usuario, cargando, iniciarSesion } = useSesion();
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
      await iniciarSesion(telefono, contrasena);
      navegar(origen, { replace: true });
    } catch (motivo) {
      asignarError(motivo);
      asignarEnviando(false);
    }
  }

  return (
    <main className="flex min-h-dvh items-center justify-center bg-slate-50 px-4">
      <div className="w-full max-w-sm rounded-2xl bg-white p-6 shadow-sm">
        <h1 className="mb-6 text-center text-3xl font-bold text-slate-800">Almacenity</h1>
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
        <p className="mt-6 text-center text-sm text-slate-600">
          ¿No tienes cuenta?{' '}
          <Link
            to="/registro"
            state={estado ? { origen: estado.origen } : undefined}
            className="font-medium text-slate-700 underline"
          >
            Créala
          </Link>
        </p>
        <Link
          to="/catalogo"
          className="mt-3 block text-center text-sm font-medium text-slate-700 underline"
        >
          Ver el catálogo sin iniciar sesión
        </Link>
      </div>
    </main>
  );
}
