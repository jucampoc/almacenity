import type { UseQueryResult } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { EstadoConsulta } from './EstadoConsulta';

interface PropiedadesPanelConsulta<T> {
  titulo: string;
  consulta: UseQueryResult<T>;
  textoCarga: string;
  textoVacio: string;
  estaVacio: (datos: T) => boolean;
  className?: string;
  children: (datos: T) => ReactNode;
}

export function PanelConsulta<T>({
  titulo,
  consulta,
  textoCarga,
  textoVacio,
  estaVacio,
  className = '',
  children,
}: PropiedadesPanelConsulta<T>) {
  if (consulta.isSuccess && !estaVacio(consulta.data)) {
    return children(consulta.data);
  }
  return (
    <section
      aria-label={titulo}
      className={`flex min-w-0 flex-col gap-2 rounded-lg border border-borde bg-superficie p-4 ${className}`}
    >
      <p className="text-cuerpo-destacado font-semibold text-texto">{titulo}</p>
      <EstadoConsulta
        consulta={consulta}
        habilitado
        textoCarga={textoCarga}
        textoVacio={textoVacio}
        estaVacio={estaVacio}
      >
        {function () {
          return null;
        }}
      </EstadoConsulta>
    </section>
  );
}
