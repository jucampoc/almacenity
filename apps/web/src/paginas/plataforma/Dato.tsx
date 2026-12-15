import type { ReactNode } from 'react';

export function Dato({ etiqueta, children }: { etiqueta: string; children: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col">
      <dt className="text-cuerpo-pequeno text-texto-suave">{etiqueta}</dt>
      <dd className="break-words text-cuerpo text-texto">{children}</dd>
    </div>
  );
}
