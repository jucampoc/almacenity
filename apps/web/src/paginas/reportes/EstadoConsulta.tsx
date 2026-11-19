import type { UseQueryResult } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { EstadoVacio } from '../../componentes/EstadoVacio';
import { MensajeError } from '../../componentes/MensajeError';

interface PropiedadesEstadoConsulta<T> {
  consulta: UseQueryResult<T>;
  habilitado: boolean;
  textoCarga: string;
  textoVacio: string;
  estaVacio: (datos: T) => boolean;
  children: (datos: T) => ReactNode;
}

export function EstadoConsulta<T>({
  consulta,
  habilitado,
  textoCarga,
  textoVacio,
  estaVacio,
  children,
}: PropiedadesEstadoConsulta<T>) {
  if (!habilitado) {
    return null;
  }
  if (consulta.isPending) {
    return (
      <p role="status" className="py-6 text-center text-cuerpo text-texto-suave">
        {textoCarga}
      </p>
    );
  }
  if (consulta.isError) {
    return (
      <MensajeError
        error={consulta.error}
        alReintentar={function () {
          void consulta.refetch();
        }}
      />
    );
  }
  if (estaVacio(consulta.data)) {
    return <EstadoVacio mensaje={textoVacio} />;
  }
  return children(consulta.data);
}
