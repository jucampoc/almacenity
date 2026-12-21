import type { ReactNode } from 'react';
import { Link } from 'react-router';

interface PropiedadesMarcoPublico {
  titulo: string;
  descripcion?: string;
  children: ReactNode;
}

export function MarcoPublico({ titulo, descripcion, children }: PropiedadesMarcoPublico) {
  return (
    <main className="flex min-h-dvh items-center justify-center bg-fondo px-4 py-8">
      <div className="flex w-full max-w-md flex-col gap-4 rounded-lg border border-borde bg-superficie p-6">
        <img
          src="/logo-completo.webp"
          alt="Almacenity"
          width={120}
          height={96}
          className="mx-auto"
        />
        <h1 className="text-center text-titulo text-texto">{titulo}</h1>
        {descripcion && (
          <p className="text-center text-cuerpo-pequeno text-texto-suave">{descripcion}</p>
        )}
        {children}
        <Link
          to="/iniciar-sesion"
          className="flex min-h-12 items-center justify-center text-cuerpo font-semibold text-texto-primario underline"
        >
          Ir a «Iniciar sesión»
        </Link>
      </div>
    </main>
  );
}
