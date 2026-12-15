import { useQuery } from '@tanstack/react-query';
import { Link2 } from 'lucide-react';
import { Link } from 'react-router';
import type { DetalleCasoReclamo } from '@almacenity/tipos';
import { clavesSoporte, listarCorrecciones } from '../../api/soporte';
import { CLASES_BOTON_SECUNDARIO } from '../../componentes/formulario/estilos';
import { TAMANO_ICONO } from '../../componentes/iconos';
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
      <h2 id="titulo-correcciones" className="text-subtitulo font-semibold text-texto">
        Revincular el perfil
      </h2>
      <p className="text-cuerpo text-texto-suave">
        Es una operación excepcional, aparte de este reclamo: el perfil pasa a la cuenta que
        demostró control de su contacto. Los pedidos siguen en el perfil.
      </p>
      <EnlacesCorrecciones filtro={filtro} />
      {sePuedeProponer && (
        <Link
          to={`${RUTA_REVINCULAR}/${caso.id}`}
          className={`${CLASES_BOTON_SECUNDARIO} self-start`}
        >
          <Link2 size={TAMANO_ICONO.control} aria-hidden="true" />
          Proponer la revinculación
        </Link>
      )}
    </section>
  );
}
