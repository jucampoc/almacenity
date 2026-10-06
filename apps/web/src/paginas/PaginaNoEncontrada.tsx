import { Link } from 'react-router';

export function PaginaNoEncontrada() {
  return (
    <main className="mx-auto flex max-w-md flex-col gap-4 p-6">
      <h1 className="text-2xl font-bold text-slate-800">Página no encontrada</h1>
      <p className="text-slate-600">La dirección que buscas no existe.</p>
      <Link to="/" className="font-medium text-slate-800 underline">
        Volver al inicio
      </Link>
    </main>
  );
}
