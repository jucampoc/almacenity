import { Heading } from '@astryxdesign/core/Heading';
import { Aviso } from '../Aviso';
import { Boton } from '../formulario/Boton';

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
      <Heading level={2} id="titulo-codigos" className="text-subtitulo font-semibold">
        {reemplazo ? 'Guarda tu código nuevo' : 'Guarda tus códigos de recuperación'}
      </Heading>
      <Aviso variante="advertencia">
        {reemplazo
          ? 'Reemplaza al código que acabas de usar, que ya no sirve. Los demás siguen vigentes. No se volverá a mostrar: guárdalo en un lugar seguro, fuera de este dispositivo.'
          : 'Cada código sirve una sola vez si pierdes tu llave de acceso o tu app. No se volverán a mostrar: guárdalos en un lugar seguro, fuera de este dispositivo.'}
      </Aviso>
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
      <Boton onClick={alContinuar} variante="principal">
        {textoBoton}
      </Boton>
    </section>
  );
}
