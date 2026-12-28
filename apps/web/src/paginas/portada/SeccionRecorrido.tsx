import { Heading } from '@astryxdesign/core/Heading';
import { TAMANO_ICONO } from '../../componentes/iconos';
import { ESTADOS_PEDIDO_INTERNOS } from '../../pedidos/estados';
import { PASOS_RECORRIDO } from './contenido';

export function SeccionRecorrido() {
  return (
    <section
      id="recorrido"
      aria-labelledby="titulo-recorrido"
      className="scroll-mt-20 border-y border-borde bg-superficie"
    >
      <div className="mx-auto flex max-w-6xl flex-col gap-8 px-4 py-12 md:px-6 lg:gap-12 lg:py-20">
        <div data-entrada className="flex max-w-prose flex-col gap-3">
          <Heading level={2} id="titulo-recorrido" className="text-titulo lg:text-titulo-grande">
            Un pedido, del estante a la entrega
          </Heading>
          <p className="text-cuerpo-destacado text-texto-suave">
            Cada pedido avanza por cinco estados y siempre se sabe qué falta.
          </p>
        </div>
        <ol data-recorrido className="grid lg:grid-cols-5">
          {PASOS_RECORRIDO.map(function (paso, indice) {
            const { etiqueta, icono: Icono } = ESTADOS_PEDIDO_INTERNOS[paso.estado];
            const esUltimo = indice === PASOS_RECORRIDO.length - 1;
            return (
              <li
                key={paso.estado}
                className={`relative pl-16 lg:pt-16 lg:pr-6 lg:pb-0 lg:pl-0 ${esUltimo ? '' : 'pb-8'}`}
              >
                {!esUltimo && (
                  <span
                    aria-hidden="true"
                    className="absolute top-12 bottom-0 left-[23px] w-0.5 bg-borde lg:top-[23px] lg:right-0 lg:bottom-auto lg:left-12 lg:h-0.5 lg:w-auto"
                  >
                    <span data-tramo className="block h-full w-full bg-primario" />
                  </span>
                )}
                <span className="absolute top-0 left-0 inline-flex h-12 w-12 items-center justify-center rounded-full bg-primario text-on-primario">
                  <Icono size={TAMANO_ICONO.nav} aria-hidden="true" />
                </span>
                <Heading level={3} className="text-subtitulo">
                  {etiqueta}
                </Heading>
                <p className="mt-1 max-w-prose text-cuerpo text-texto-suave">{paso.descripcion}</p>
              </li>
            );
          })}
        </ol>
      </div>
    </section>
  );
}
