import { Heading } from '@astryxdesign/core/Heading';
import { EnlaceBoton } from '../../componentes/formulario/EnlaceBoton';
import { PASOS_INICIO } from './contenido';
import { RUTA_PLANES } from './sitio';

export function SeccionContratar() {
  return (
    <section
      id="contratar"
      aria-labelledby="titulo-contratar"
      className="scroll-mt-16 bg-primario-presionado text-on-primario"
    >
      <div className="mx-auto grid max-w-6xl gap-10 px-4 py-12 md:px-6 lg:grid-cols-2 lg:gap-16 lg:py-20">
        <div data-entrada className="flex flex-col gap-4">
          <Heading
            level={2}
            color="inherit"
            id="titulo-contratar"
            className="text-titulo lg:text-titulo-grande"
          >
            Cómo contratar Almacenity
          </Heading>
          <p className="max-w-prose text-cuerpo-destacado">
            La contratación todavía no se hace en línea. Almacenity registra cada empresa y acuerda
            las condiciones del servicio directamente con ella.
          </p>
          <EnlaceBoton
            to={RUTA_PLANES}
            variante="secundario"
            className="self-start focus-visible:outline-superficie"
          >
            Ver planes y pedir información
          </EnlaceBoton>
        </div>
        <ol data-entrada className="flex flex-col gap-6">
          {PASOS_INICIO.map(function (paso, indice) {
            return (
              <li key={paso.titulo} className="flex gap-4">
                <span
                  aria-hidden="true"
                  className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-superficie text-boton text-primario-presionado"
                >
                  {indice + 1}
                </span>
                <div>
                  <Heading level={3} color="inherit" className="text-subtitulo">
                    {paso.titulo}
                  </Heading>
                  <p className="mt-1 max-w-prose text-cuerpo">{paso.descripcion}</p>
                </div>
              </li>
            );
          })}
        </ol>
      </div>
    </section>
  );
}
