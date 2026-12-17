import { TriangleAlert } from 'lucide-react';
import { CLASES_BOTON_PRINCIPAL } from '../formulario/estilos';
import { TAMANO_ICONO } from '../iconos';

interface PropiedadesCodigosRecuperacion {
  codigos: string[];
  textoBoton: string;
  reemplazo?: boolean;
  alContinuar: () => void;
}

export function CodigosRecuperacion({
  codigos,
  textoBoton,
  reemplazo = false,
  alContinuar,
}: PropiedadesCodigosRecuperacion) {
  return (
    <section aria-labelledby="titulo-codigos" className="flex flex-col gap-4">
      <h2 id="titulo-codigos" className="text-subtitulo font-semibold text-texto">
        {reemplazo ? 'Guarda tu código nuevo' : 'Guarda tus códigos de recuperación'}
      </h2>
      <p className="flex items-start gap-2 rounded-md bg-advertencia-suave px-4 py-3 text-cuerpo text-advertencia-texto">
        <TriangleAlert size={TAMANO_ICONO.control} className="mt-0.5 shrink-0" aria-hidden="true" />
        {reemplazo
          ? 'Reemplaza al código que acabas de usar, que ya no sirve. Los demás siguen vigentes. No se volverá a mostrar: guárdalo en un lugar seguro, fuera de este dispositivo.'
          : 'Cada código sirve una sola vez si pierdes tu llave de acceso o tu app. No se volverán a mostrar: guárdalos en un lugar seguro, fuera de este dispositivo.'}
      </p>
      <ul
        className="grid grid-cols-1 gap-2 font-mono text-cuerpo-destacado text-texto sm:grid-cols-2"
        translate="no"
      >
        {codigos.map(function (codigo) {
          return (
            <li key={codigo} className="rounded-sm border border-borde bg-fondo px-3 py-2">
              {codigo}
            </li>
          );
        })}
      </ul>
      <button type="button" onClick={alContinuar} className={CLASES_BOTON_PRINCIPAL}>
        {textoBoton}
      </button>
    </section>
  );
}
