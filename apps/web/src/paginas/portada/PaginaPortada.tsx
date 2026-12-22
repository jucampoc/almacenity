import { ArrowRight, Check } from 'lucide-react';
import { useRef } from 'react';
import {
  CLASES_BOTON_PRINCIPAL,
  CLASES_BOTON_SECUNDARIO,
} from '../../componentes/formulario/estilos';
import { TAMANO_ICONO } from '../../componentes/iconos';
import { useTituloDocumento } from '../../utilidades/useTituloDocumento';
import {
  AREAS_FUNCIONES,
  CAMBIOS_DE_TRABAJO,
  DESCRIPCION_PORTADA,
  ROLES_PORTADA,
} from './contenido';
import { EncabezadoPortada } from './EncabezadoPortada';
import { IlustracionBodega } from './IlustracionBodega';
import { SeccionContratar } from './SeccionContratar';
import { SeccionRecorrido } from './SeccionRecorrido';
import { useAnimacionesPortada } from './useAnimacionesPortada';

const CLASES_CONTENEDOR = 'mx-auto max-w-6xl px-4 py-12 md:px-6 lg:py-20';
const CLASES_TITULO_SECCION = 'text-titulo text-texto lg:text-titulo-grande';

function Presentacion() {
  return (
    <section
      aria-labelledby="titulo-portada"
      className="mx-auto grid max-w-6xl items-center gap-8 px-4 py-10 md:grid-cols-2 md:px-6 lg:gap-16 lg:pt-16 lg:pb-8"
    >
      <div className="flex flex-col gap-5">
        <h1
          id="titulo-portada"
          className="text-portada text-balance text-primario-presionado lg:text-portada-grande"
        >
          Tu bodega en orden, del estante a la entrega
        </h1>
        <p className="max-w-prose text-cuerpo-destacado text-texto-suave">
          Almacenity es un sistema web para bodegas. Reúne inventario, catálogo, pedidos,
          facturación interna, entregas y cobros para que todo tu equipo trabaje con la misma
          información.
        </p>
        <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap">
          <a href="#contratar" className={CLASES_BOTON_PRINCIPAL}>
            Ver cómo contratar
          </a>
          <a href="#recorrido" className={CLASES_BOTON_SECUNDARIO}>
            Ver cómo funciona
          </a>
        </div>
      </div>
      <div className="mx-auto w-full max-w-sm md:max-w-none">
        <IlustracionBodega />
      </div>
    </section>
  );
}

function QueEs() {
  return (
    <section id="que-es" aria-labelledby="titulo-que-es" className="scroll-mt-20">
      <div className={`${CLASES_CONTENEDOR} grid gap-8 lg:grid-cols-5 lg:gap-16`}>
        <div data-entrada className="flex flex-col gap-4 lg:col-span-2">
          <h2 id="titulo-que-es" className={CLASES_TITULO_SECCION}>
            Lo que hoy está en papel y en chats, en un solo sistema
          </h2>
          <p className="max-w-prose text-cuerpo-destacado text-texto-suave">
            Está pensado para bodegas que venden a tiendas y otros clientes frecuentes, con personas
            que reciben mercancía, empacan, reparten y cobran.
          </p>
          <p className="max-w-prose text-cuerpo text-texto-suave">
            Se abre en el navegador del celular o del computador. Necesita conexión a internet.
          </p>
        </div>
        <ul data-entrada className="divide-y divide-borde border-y border-borde lg:col-span-3">
          {CAMBIOS_DE_TRABAJO.map(function (cambio) {
            return (
              <li key={cambio.antes} className="grid gap-1 py-5 sm:grid-cols-2 sm:gap-6">
                <p className="text-cuerpo text-texto-suave">
                  <span className="sr-only">Antes: </span>
                  {cambio.antes}
                </p>
                <p className="flex gap-2 text-cuerpo-destacado text-texto">
                  <ArrowRight
                    size={TAMANO_ICONO.control}
                    aria-hidden="true"
                    className="mt-[3px] shrink-0 text-texto-primario"
                  />
                  <span>
                    <span className="sr-only">Con Almacenity: </span>
                    {cambio.ahora}
                  </span>
                </p>
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}

function Funciones() {
  return (
    <section id="funciones" aria-labelledby="titulo-funciones" className="scroll-mt-20">
      <div className={`${CLASES_CONTENEDOR} flex flex-col gap-8`}>
        <h2 id="titulo-funciones" data-entrada className={CLASES_TITULO_SECCION}>
          Qué puedes hacer con Almacenity
        </h2>
        <ul data-entrada className="grid gap-4 md:grid-cols-2 lg:gap-6">
          {AREAS_FUNCIONES.map(function ({ titulo, icono: Icono, funciones }) {
            return (
              <li
                key={titulo}
                className="flex flex-col gap-4 rounded-lg border border-borde bg-superficie p-5 lg:p-6"
              >
                <h3 className="flex items-center gap-3 text-subtitulo text-texto">
                  <Icono
                    size={TAMANO_ICONO.nav}
                    aria-hidden="true"
                    className="shrink-0 text-texto-primario"
                  />
                  {titulo}
                </h3>
                <ul className="flex flex-col gap-3">
                  {funciones.map(function (funcion) {
                    return (
                      <li key={funcion} className="flex gap-2 text-cuerpo text-texto">
                        <Check
                          size={TAMANO_ICONO.control}
                          aria-hidden="true"
                          className="mt-0.5 shrink-0 text-texto-primario"
                        />
                        {funcion}
                      </li>
                    );
                  })}
                </ul>
              </li>
            );
          })}
        </ul>
        <p className="max-w-prose text-cuerpo text-texto-suave">
          Las facturas de Almacenity son documentos internos de la bodega. No reemplazan la factura
          electrónica de la DIAN.
        </p>
      </div>
    </section>
  );
}

function Roles() {
  return (
    <section aria-labelledby="titulo-roles" className="border-t border-borde bg-superficie">
      <div className={`${CLASES_CONTENEDOR} grid gap-8 lg:grid-cols-5 lg:gap-16`}>
        <div data-entrada className="flex flex-col gap-4 lg:col-span-2">
          <h2 id="titulo-roles" className={CLASES_TITULO_SECCION}>
            Cada persona ve lo que necesita
          </h2>
          <p className="max-w-prose text-cuerpo-destacado text-texto-suave">
            Empieza con estos roles y ajusta sus permisos, o crea otros para tu equipo.
          </p>
        </div>
        <dl data-entrada className="divide-y divide-borde border-y border-borde lg:col-span-3">
          {ROLES_PORTADA.map(function (rol) {
            return (
              <div key={rol.nombre} className="grid gap-1 py-4 sm:grid-cols-5 sm:gap-6">
                <dt className="text-cuerpo font-semibold text-texto sm:col-span-2">{rol.nombre}</dt>
                <dd className="text-cuerpo text-texto-suave sm:col-span-3">{rol.descripcion}</dd>
              </div>
            );
          })}
        </dl>
      </div>
    </section>
  );
}

export function PaginaPortada() {
  const contenedor = useRef<HTMLDivElement>(null);
  useTituloDocumento('Sistema para bodegas');
  useAnimacionesPortada(contenedor);

  return (
    <div ref={contenedor} className="min-h-dvh bg-fondo">
      <meta name="description" content={DESCRIPCION_PORTADA} />
      <EncabezadoPortada />
      <main id="contenido" tabIndex={-1} className="scroll-mt-20 focus:outline-none">
        <Presentacion />
        <QueEs />
        <SeccionRecorrido />
        <Funciones />
        <Roles />
        <SeccionContratar />
      </main>
      <footer className="mx-auto flex max-w-6xl flex-col gap-1 px-4 py-8 md:px-6">
        <p className="text-cuerpo font-semibold text-texto">Almacenity</p>
        <p className="text-cuerpo-pequeno text-texto-suave">
          Sistema web de inventario, pedidos y cobros para bodegas.
        </p>
      </footer>
    </div>
  );
}
