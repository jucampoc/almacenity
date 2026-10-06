import { useNavigate } from 'react-router';
import { useSesion } from '../sesion/useSesion';

export function PaginaInicio() {
  const { usuario, cerrarSesion } = useSesion();
  const navegar = useNavigate();

  function salir() {
    cerrarSesion();
    navegar('/iniciar-sesion', { replace: true });
  }

  return (
    <main className="mx-auto flex max-w-md flex-col gap-4 p-6">
      <h1 className="text-2xl font-bold text-slate-800">Hola, {usuario?.nombre}</h1>
      <p className="text-slate-600">Rol: {usuario?.rol}</p>
      <button
        type="button"
        onClick={salir}
        className="self-start rounded-lg border border-slate-300 px-4 py-2 font-medium text-slate-700"
      >
        Cerrar sesión
      </button>
    </main>
  );
}
