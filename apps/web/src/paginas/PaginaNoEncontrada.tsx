import { Link } from 'react-router';

export function PaginaNoEncontrada() {
  return (
    <main className="mx-auto flex max-w-md flex-col gap-4 p-6">
      <h1 className="text-titulo font-bold text-texto">Página no encontrada</h1>
      <p className="text-texto-suave">La dirección que buscas no existe.</p>
      <Link to="/" className="font-semibold text-texto-primario underline">
        Volver al inicio
      </Link>
    </main>
  );
}
