import { Heading } from '@astryxdesign/core/Heading';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Boton } from '../../componentes/formulario/Boton';
import { CampoSelector } from '../../componentes/formulario/CampoSelector';
import { CampoTexto } from '../../componentes/formulario/CampoTexto';
import { CLASES_CONTROL, CLASES_ETIQUETA } from '../../componentes/formulario/estilos';
import { CONTACTO_COMERCIAL } from '../portada/contenido';
import { ETIQUETAS_MODALIDAD, MODALIDADES, type Modalidad } from './calculos';
import { PLANES, type ClavePlan } from './planes';
import { redactarSolicitud, SOLICITUD_VACIA, type DatosSolicitud } from './solicitud';
import { SolicitudPreparada } from './SolicitudPreparada';

const MAXIMO_NOMBRE = 80;
const MAXIMO_MENSAJE = 500;

interface PropiedadesSeccionSolicitud {
  plan: ClavePlan | '';
  modalidad: Modalidad;
  alCambiarPlan: (plan: ClavePlan | '') => void;
  alCambiarModalidad: (modalidad: Modalidad) => void;
}

export function SeccionSolicitud({
  plan,
  modalidad,
  alCambiarPlan,
  alCambiarModalidad,
}: PropiedadesSeccionSolicitud) {
  const [datos, asignarDatos] = useState<DatosSolicitud>(SOLICITUD_VACIA);
  const [preparada, asignarPreparada] = useState(false);
  const resultado = useRef<HTMLDivElement>(null);
  const planElegido =
    PLANES.find(function (opcion) {
      return opcion.clave === plan;
    }) ?? null;

  useEffect(
    function () {
      if (preparada) {
        resultado.current?.focus();
      }
    },
    [preparada],
  );

  function cambiar(campo: keyof DatosSolicitud, valor: string) {
    asignarDatos(function (anteriores) {
      return { ...anteriores, [campo]: valor };
    });
  }

  function preparar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    asignarPreparada(true);
    resultado.current?.focus();
  }

  return (
    <section
      id="solicitar"
      aria-labelledby="titulo-solicitar"
      className="scroll-mt-16 bg-primario-presionado text-on-primario"
    >
      <div className="mx-auto grid max-w-6xl items-start gap-8 px-4 py-12 md:px-6 lg:grid-cols-5 lg:gap-16 lg:py-20">
        <div data-entrada className="flex flex-col gap-4 lg:col-span-2">
          <Heading
            level={2}
            color="inherit"
            id="titulo-solicitar"
            className="text-titulo lg:text-titulo-grande"
          >
            Pide información sobre los planes
          </Heading>
          <p className="max-w-prose text-cuerpo-destacado">
            Esta solicitud no es una contratación y no genera ningún cobro.
          </p>
          <p className="max-w-prose text-cuerpo">
            {CONTACTO_COMERCIAL
              ? 'Con tus datos preparamos un mensaje. Tú lo revisas y lo envías; esta página no los guarda.'
              : 'Todavía no hay un canal de contacto publicado, así que desde esta página no se puede enviar. Puedes preparar el mensaje y copiarlo; tus datos no se guardan.'}
          </p>
        </div>
        <div className="flex flex-col gap-6 rounded-lg bg-superficie p-5 text-texto lg:col-span-3 lg:p-8">
          <form onSubmit={preparar} className="grid gap-5 md:grid-cols-2">
            <CampoTexto
              id="solicitud-bodega"
              etiqueta="Nombre de la bodega"
              autoComplete="organization"
              required
              maxLength={MAXIMO_NOMBRE}
              value={datos.bodega}
              onChange={function (evento) {
                cambiar('bodega', evento.target.value);
              }}
            />
            <CampoTexto
              id="solicitud-nombre"
              etiqueta="Tu nombre"
              autoComplete="name"
              required
              maxLength={MAXIMO_NOMBRE}
              value={datos.nombre}
              onChange={function (evento) {
                cambiar('nombre', evento.target.value);
              }}
            />
            <CampoSelector
              id="solicitud-plan"
              etiqueta="Plan que te interesa"
              value={plan}
              onChange={function (evento) {
                alCambiarPlan(evento.target.value as ClavePlan | '');
              }}
            >
              <option value="">Todavía no lo sé</option>
              {PLANES.map(function (opcion) {
                return (
                  <option key={opcion.clave} value={opcion.clave}>
                    {opcion.nombre}
                  </option>
                );
              })}
            </CampoSelector>
            <CampoSelector
              id="solicitud-modalidad"
              etiqueta="Forma de pago"
              value={modalidad}
              onChange={function (evento) {
                alCambiarModalidad(evento.target.value as Modalidad);
              }}
            >
              {MODALIDADES.map(function (opcion) {
                return (
                  <option key={opcion} value={opcion}>
                    {ETIQUETAS_MODALIDAD[opcion]}
                  </option>
                );
              })}
            </CampoSelector>
            <div className="md:col-span-2">
              <CampoTexto
                id="solicitud-personas"
                etiqueta="Cuántas personas usarían el sistema (opcional)"
                ayuda="Cuenta a tu equipo, no a tus clientes."
                type="number"
                inputMode="numeric"
                min={1}
                value={datos.personas}
                onChange={function (evento) {
                  cambiar('personas', evento.target.value);
                }}
              />
            </div>
            <div className="flex flex-col gap-1 md:col-span-2">
              <label htmlFor="solicitud-mensaje" className={CLASES_ETIQUETA}>
                Qué quieres saber (opcional)
              </label>
              <textarea
                id="solicitud-mensaje"
                rows={3}
                maxLength={MAXIMO_MENSAJE}
                value={datos.mensaje}
                onChange={function (evento) {
                  cambiar('mensaje', evento.target.value);
                }}
                className={CLASES_CONTROL}
              />
            </div>
            <Boton type="submit" variante="principal" className="md:col-span-2">
              Preparar mensaje
            </Boton>
          </form>
          {preparada && (
            <SolicitudPreparada
              ref={resultado}
              contacto={CONTACTO_COMERCIAL}
              texto={redactarSolicitud(datos, planElegido, modalidad)}
            />
          )}
        </div>
      </div>
    </section>
  );
}
