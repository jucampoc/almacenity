import { CLASES_BOTON_SECUNDARIO } from '../../componentes/formulario/estilos';
import { CONTACTO_COMERCIAL, PASOS_INICIO, type ContactoComercial } from './contenido';

interface PropiedadesContacto {
  contacto: ContactoComercial | null;
}

function Contacto({ contacto }: PropiedadesContacto) {
  if (!contacto) {
    return (
      <p className="text-cuerpo">
        Aún no hemos publicado un canal de contacto para solicitar el servicio.
      </p>
    );
  }
  return (
    <a
      href={contacto.enlace}
      className={`${CLASES_BOTON_SECUNDARIO} self-start focus-visible:outline-superficie`}
    >
      {contacto.etiqueta}
    </a>
  );
}

export function SeccionContratar() {
  return (
    <section
      id="contratar"
      aria-labelledby="titulo-contratar"
      className="scroll-mt-16 bg-primario-presionado text-on-primario"
    >
      <div className="mx-auto grid max-w-6xl gap-10 px-4 py-12 md:px-6 lg:grid-cols-2 lg:gap-16 lg:py-20">
        <div data-entrada className="flex flex-col gap-4">
          <h2 id="titulo-contratar" className="text-titulo lg:text-titulo-grande">
            Cómo contratar Almacenity
          </h2>
          <p className="max-w-prose text-cuerpo-destacado">
            La contratación todavía no se hace en línea. Almacenity registra cada empresa y acuerda
            las condiciones del servicio directamente con ella.
          </p>
          <Contacto contacto={CONTACTO_COMERCIAL} />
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
                  <h3 className="text-subtitulo">{paso.titulo}</h3>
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
