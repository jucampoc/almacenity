import { useQuery } from '@tanstack/react-query';
import { ChevronRight } from 'lucide-react';
import { Link } from 'react-router';
import { clavesSoporte, listarCorrecciones } from '../../api/soporte';
import { Etiqueta } from '../../componentes/Etiqueta';
import { MensajeError } from '../../componentes/MensajeError';
import { TAMANO_ICONO } from '../../componentes/iconos';
import {
  RUTA_CORRECCIONES,
  TEXTO_ESTADO_CORRECCION,
  TEXTO_OPERACION,
  VARIANTE_ESTADO_CORRECCION,
} from './textos';

export function EnlacesCorrecciones({
  filtro,
}: {
  filtro: { reclamoId: number } | { solicitudId: number };
}) {
  const consulta = useQuery({
    queryKey: clavesSoporte.correcciones(filtro),
    queryFn: function () {
      return listarCorrecciones(filtro);
    },
  });
  if (consulta.isPending) {
    return null;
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
  if (consulta.data.correcciones.length === 0) {
    return null;
  }
  return (
    <ul className="flex flex-col gap-2">
      {consulta.data.correcciones.map(function (correccion) {
        return (
          <li key={correccion.id} className="flex flex-wrap items-center gap-3">
            <Link
              to={`${RUTA_CORRECCIONES}/${correccion.id}`}
              className="flex min-h-12 items-center gap-1 text-boton text-texto-primario hover:underline"
            >
              Corrección {correccion.id}
              <ChevronRight size={TAMANO_ICONO.control} aria-hidden="true" />
            </Link>
            <span className="text-cuerpo-pequeno text-texto-suave">
              {TEXTO_OPERACION[correccion.operacion]}
            </span>
            <Etiqueta variante={VARIANTE_ESTADO_CORRECCION[correccion.estado]}>
              {TEXTO_ESTADO_CORRECCION[correccion.estado]}
            </Etiqueta>
          </li>
        );
      })}
    </ul>
  );
}
