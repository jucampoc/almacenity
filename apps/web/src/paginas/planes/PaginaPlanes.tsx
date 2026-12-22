import { useRef, useState } from 'react';
import { useInicioDePagina } from '../../utilidades/useInicioDePagina';
import { useTituloDocumento } from '../../utilidades/useTituloDocumento';
import { EncabezadoPortada } from '../portada/EncabezadoPortada';
import { PiePortada } from '../portada/PiePortada';
import { AvisoProvisional } from './AvisoProvisional';
import type { Modalidad } from './calculos';
import { DESCRIPCION_PLANES, ENLACES_PLANES } from './contenido';
import { PLANES, PLANES_APROBADOS, type ClavePlan } from './planes';
import { SeccionLimites } from './SeccionLimites';
import { SeccionModalidades } from './SeccionModalidades';
import { SeccionSolicitud } from './SeccionSolicitud';
import { SelectorModalidad } from './SelectorModalidad';
import { TarjetaPlan } from './TarjetaPlan';
import { useAnimacionesPlanes } from './useAnimacionesPlanes';

export function PaginaPlanes() {
  const contenedor = useRef<HTMLDivElement>(null);
  const [modalidad, asignarModalidad] = useState<Modalidad>('mensual');
  const [plan, asignarPlan] = useState<ClavePlan | ''>('');
  useTituloDocumento('Planes');
  useInicioDePagina();
  useAnimacionesPlanes(contenedor, modalidad);

  return (
    <div ref={contenedor} className="min-h-dvh bg-fondo">
      <meta name="description" content={DESCRIPCION_PLANES} />
      {!PLANES_APROBADOS && <meta name="robots" content="noindex" />}
      <EncabezadoPortada enlaces={ENLACES_PLANES} volverAPortada />
      <main id="contenido" tabIndex={-1} className="scroll-mt-20 focus:outline-none">
        <section
          id="planes"
          aria-labelledby="titulo-planes"
          className="mx-auto flex max-w-6xl scroll-mt-16 flex-col gap-8 px-4 py-10 md:px-6 lg:py-16"
        >
          <div className="grid items-end gap-6 lg:grid-cols-5 lg:gap-16">
            <div className="flex flex-col gap-4 lg:col-span-3">
              <h1
                id="titulo-planes"
                className="text-portada text-balance text-primario-presionado lg:text-portada-grande"
              >
                Un plan según el tamaño de tu bodega
              </h1>
              <p className="max-w-prose text-cuerpo-destacado text-texto-suave">
                Los dos planes tienen las mismas funciones. Se diferencian en cuántas personas,
                productos y fotos puedes tener.
              </p>
            </div>
            <div className="lg:col-span-2">
              <AvisoProvisional />
            </div>
          </div>
          <h2 className="sr-only">Precios</h2>
          <SelectorModalidad modalidad={modalidad} alCambiar={asignarModalidad} />
          <ul className="grid gap-4 md:grid-cols-2 lg:gap-6">
            {PLANES.map(function (opcion) {
              return (
                <TarjetaPlan
                  key={opcion.clave}
                  plan={opcion}
                  modalidad={modalidad}
                  alSolicitar={function () {
                    asignarPlan(opcion.clave);
                  }}
                />
              );
            })}
          </ul>
        </section>
        <SeccionModalidades />
        <SeccionLimites />
        <SeccionSolicitud
          plan={plan}
          modalidad={modalidad}
          alCambiarPlan={asignarPlan}
          alCambiarModalidad={asignarModalidad}
        />
      </main>
      <PiePortada />
    </div>
  );
}
