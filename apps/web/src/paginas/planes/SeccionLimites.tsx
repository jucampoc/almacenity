import { CONDICIONES } from './contenido';

export function SeccionLimites() {
  return (
    <section
      id="limites"
      aria-labelledby="titulo-limites"
      className="scroll-mt-16 border-t border-borde bg-superficie"
    >
      <div className="mx-auto grid max-w-6xl gap-8 px-4 py-12 md:px-6 lg:grid-cols-5 lg:gap-16 lg:py-20">
        <div data-entrada className="flex flex-col gap-4 lg:col-span-2">
          <h2 id="titulo-limites" className="text-titulo text-texto lg:text-titulo-grande">
            Qué pasa si llegas al límite
          </h2>
          <p className="max-w-prose text-cuerpo-destacado text-texto-suave">
            Un límite no borra ni bloquea lo que ya registraste. Solo detiene lo nuevo.
          </p>
        </div>
        <dl data-entrada className="divide-y divide-borde border-y border-borde lg:col-span-3">
          {CONDICIONES.map(function (condicion) {
            return (
              <div key={condicion.pregunta} className="flex flex-col gap-1 py-4">
                <dt className="text-cuerpo-destacado font-semibold text-texto">
                  {condicion.pregunta}
                </dt>
                <dd className="max-w-prose text-cuerpo text-texto-suave">{condicion.respuesta}</dd>
              </div>
            );
          })}
        </dl>
      </div>
    </section>
  );
}
