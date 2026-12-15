import { useQuery } from '@tanstack/react-query';
import { ChevronRight, Unlink } from 'lucide-react';
import { Link } from 'react-router';
import type { DetalleCasoReclamo } from '@almacenity/tipos';
import { clavesSoporte, listarCorrecciones } from '../../api/soporte';
import { Etiqueta } from '../../componentes/Etiqueta';
import { MensajeError } from '../../componentes/MensajeError';
import { CLASES_BOTON_SECUNDARIO } from '../../componentes/formulario/estilos';
import { TAMANO_ICONO } from '../../componentes/iconos';
import {
  CLASES_TARJETA,
  PERMISO_REVISAR,
  RUTA_CORRECCIONES,
  TEXTO_ESTADO_CORRECCION,
  VARIANTE_ESTADO_CORRECCION,
} from './textos';
import { useOperador } from './useOperador';

export function CorreccionesDelCaso({ caso }: { caso: DetalleCasoReclamo }) {
  const { permisos } = useOperador();
  const filtro = { estado: '', reclamoId: caso.id, pagina: 1 } as const;
  const consulta = useQuery({
    queryKey: clavesSoporte.correcciones(filtro),
    queryFn: function () {
      return listarCorrecciones(filtro);
    },
    enabled: caso.evidencia !== null,
  });
  if (caso.evidencia === null || consulta.isPending) {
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
  const { correcciones } = consulta.data;
  const sePuedeProponer =
    caso.perfilDeOtraCuenta &&
    caso.estado === 'pendiente' &&
    permisos.includes(PERMISO_REVISAR) &&
    !correcciones.some(function (correccion) {
      return correccion.estado === 'por_aprobar';
    });
  if (correcciones.length === 0 && !sePuedeProponer) {
    return null;
  }
  return (
    <section aria-labelledby="titulo-correcciones" className={CLASES_TARJETA}>
      <h2 id="titulo-correcciones" className="text-subtitulo font-semibold text-texto">
        Corrección del vínculo actual
      </h2>
      <p className="text-cuerpo text-texto-suave">
        Es una operación excepcional, aparte de este reclamo. Solo separa el perfil de la cuenta que
        lo tiene; no mueve pedidos ni vincula a quien reclama.
      </p>
      {correcciones.length > 0 && (
        <ul className="flex flex-col gap-2">
          {correcciones.map(function (correccion) {
            return (
              <li key={correccion.id} className="flex flex-wrap items-center gap-3">
                <Link
                  to={`${RUTA_CORRECCIONES}/${correccion.id}`}
                  className="flex min-h-12 items-center gap-1 text-boton text-texto-primario hover:underline"
                >
                  Corrección {correccion.id}
                  <ChevronRight size={TAMANO_ICONO.control} aria-hidden="true" />
                </Link>
                <Etiqueta variante={VARIANTE_ESTADO_CORRECCION[correccion.estado]}>
                  {TEXTO_ESTADO_CORRECCION[correccion.estado]}
                </Etiqueta>
              </li>
            );
          })}
        </ul>
      )}
      {sePuedeProponer && (
        <Link
          to={`${RUTA_CORRECCIONES}/nueva/${caso.id}`}
          className={`${CLASES_BOTON_SECUNDARIO} self-start`}
        >
          <Unlink size={TAMANO_ICONO.control} aria-hidden="true" />
          Proponer la corrección
        </Link>
      )}
    </section>
  );
}
