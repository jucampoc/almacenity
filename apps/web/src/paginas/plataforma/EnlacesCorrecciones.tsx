import { useQuery } from '@tanstack/react-query';
import { ChevronRight } from 'lucide-react';
import { EnlaceTexto } from '../../componentes/formulario/EnlaceTexto';
import { clavesSoporte, listarCorrecciones } from '../../api/soporte';
import { Etiqueta } from '../../componentes/Etiqueta';
import { MensajeError } from '../../componentes/MensajeError';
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
            <EnlaceTexto
              to={`${RUTA_CORRECCIONES}/${correccion.id}`}
              iconoFinal={ChevronRight}
              className="flex min-h-control text-boton"
            >
              Corrección {correccion.id}
            </EnlaceTexto>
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
