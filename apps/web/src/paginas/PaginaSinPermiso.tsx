import { Link } from 'react-router';

export function PaginaSinPermiso() {
  return (
    <main className="mx-auto flex max-w-md flex-col gap-4 p-6">
      <h1 className="text-2xl font-bold text-slate-800">Sin permiso</h1>
      <p className="text-slate-600">Tu rol no tiene acceso a esta sección.</p>
      <Link to="/" className="font-medium text-slate-800 underline">
        Volver al inicio
      </Link>
    </main>
  );
}
