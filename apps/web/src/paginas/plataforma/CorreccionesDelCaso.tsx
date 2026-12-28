import { Heading } from '@astryxdesign/core/Heading';
import { useQuery } from '@tanstack/react-query';
import { Link2 } from 'lucide-react';
import type { DetalleCasoReclamo } from '@almacenity/tipos';
import { EnlaceBoton } from '../../componentes/formulario/EnlaceBoton';
import { clavesSoporte, listarCorrecciones } from '../../api/soporte';
import { EnlacesCorrecciones } from './EnlacesCorrecciones';
import { CLASES_TARJETA, PERMISO_REVISAR, RUTA_REVINCULAR, admiteRevinculacion } from './textos';
import { useOperador } from './useOperador';

export function CorreccionesDelCaso({ caso }: { caso: DetalleCasoReclamo }) {
  const { permisos } = useOperador();
  const filtro = { reclamoId: caso.id };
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
  const correcciones = consulta.data?.correcciones ?? [];
  const sePuedeProponer =
    consulta.isSuccess &&
    admiteRevinculacion(caso) &&
    permisos.includes(PERMISO_REVISAR) &&
    !correcciones.some(function (correccion) {
      return correccion.estado === 'por_aprobar';
    });
  if (consulta.isSuccess && correcciones.length === 0 && !sePuedeProponer) {
    return null;
  }
  return (
    <section aria-labelledby="titulo-correcciones" className={CLASES_TARJETA}>
      <Heading level={2} id="titulo-correcciones" className="text-subtitulo font-semibold">
        Revincular el perfil
      </Heading>
      <p className="text-cuerpo text-texto-suave">
        Es una operación excepcional, aparte de este reclamo: el perfil pasa a la cuenta que
        demostró control de su contacto. Los pedidos siguen en el perfil.
      </p>
      <EnlacesCorrecciones filtro={filtro} />
      {sePuedeProponer && (
        <EnlaceBoton
          to={`${RUTA_REVINCULAR}/${caso.id}`}
          variante="secundario"
          icono={Link2}
          className="self-start"
        >
          Proponer la revinculación
        </EnlaceBoton>
      )}
    </section>
  );
}
