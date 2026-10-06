import { useState, type FormEvent } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router';
import { ErrorApi } from '../api/cliente';
import { IndicadorCarga } from '../componentes/IndicadorCarga';
import type { EstadoInicioSesion } from '../rutas/navegacion';
import { useSesion } from '../sesion/useSesion';

const MENSAJE_SIN_CONEXION = 'No se pudo conectar con el servidor';

export function PaginaIniciarSesion() {
  const { usuario, cargando, iniciarSesion } = useSesion();
  const navegar = useNavigate();
  const ubicacion = useLocation();
  const [telefono, asignarTelefono] = useState('');
  const [contrasena, asignarContrasena] = useState('');
  const [enviando, asignarEnviando] = useState(false);
  const [errores, asignarErrores] = useState<string[]>([]);

  const origen = (ubicacion.state as EstadoInicioSesion | null)?.origen ?? '/';

  if (cargando) {
    return <IndicadorCarga />;
  }
  if (usuario && !enviando) {
    return <Navigate to="/" replace />;
  }

  async function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    asignarErrores([]);
    asignarEnviando(true);
    try {
      await iniciarSesion(telefono, contrasena);
      navegar(origen, { replace: true });
    } catch (error) {
      asignarErrores(error instanceof ErrorApi ? error.mensajes : [MENSAJE_SIN_CONEXION]);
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
          <div className="flex flex-col gap-1">
            <label htmlFor="telefono" className="text-sm font-medium text-slate-700">
              Teléfono
            </label>
            <input
              id="telefono"
              name="telefono"
              type="tel"
              inputMode="numeric"
              autoComplete="username"
              value={telefono}
              onChange={function (evento) {
                asignarTelefono(evento.target.value);
              }}
              className="rounded-lg border border-slate-300 px-3 py-2 text-base focus:border-slate-500 focus:outline-none"
            />
          </div>
          <div className="flex flex-col gap-1">
            <label htmlFor="contrasena" className="text-sm font-medium text-slate-700">
              Contraseña
            </label>
            <input
              id="contrasena"
              name="contrasena"
              type="password"
              autoComplete="current-password"
              value={contrasena}
              onChange={function (evento) {
                asignarContrasena(evento.target.value);
              }}
              className="rounded-lg border border-slate-300 px-3 py-2 text-base focus:border-slate-500 focus:outline-none"
            />
          </div>
          {errores.length > 0 && (
            <ul role="alert" className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">
              {errores.map(function (mensaje) {
                return <li key={mensaje}>{mensaje}</li>;
              })}
            </ul>
          )}
          <button
            type="submit"
            disabled={enviando}
            className="rounded-lg bg-slate-800 px-4 py-2.5 font-semibold text-white disabled:opacity-60"
          >
            {enviando ? 'Ingresando…' : 'Ingresar'}
          </button>
        </form>
      </div>
    </main>
  );
}
