import { ArrowLeft, ImageOff, PackageX } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, useLocation, useParams } from 'react-router';
import type { FotoCatalogo, ProductoCatalogoDetalle, VarianteCatalogo } from '@almacenity/tipos';
import { ErrorApi } from '../../api/cliente';
import { clavesCatalogo, obtenerProductoCatalogo } from '../../api/catalogo';
import { useCarrito } from '../../carrito/useCarrito';
import type { ResultadoAgregarCarrito } from '../../carrito/contexto';
import { AvisoExito } from '../../componentes/AvisoExito';
import { SelectorCantidad } from '../../componentes/catalogo/SelectorCantidad';
import { Etiqueta } from '../../componentes/Etiqueta';
import { MensajeError } from '../../componentes/MensajeError';
import {
  CLASES_BOTON_PRINCIPAL,
  CLASES_BOTON_SECUNDARIO,
  CLASES_BOTON_TEXTO,
  CLASES_CONTROL,
} from '../../componentes/formulario/estilos';
import { TAMANO_ICONO } from '../../componentes/iconos';
import { formatearPesos } from '../../utilidades/formato';
import type { EstadoDesdeCatalogo } from '../../utilidades/navegacion';
import { useTituloDocumento } from '../../utilidades/useTituloDocumento';
import { fotosParaVariante } from './fotos';

type ResultadoCompartir = 'compartido' | 'copiado' | 'manual' | null;

function varianteInicial(producto: ProductoCatalogoDetalle): number | null {
  if (producto.variantes.length === 0 || producto.variantes[0].nombre === null) {
    return null;
  }
  const disponible = producto.variantes.find(function (variante) {
    return variante.disponible > 0;
  });
  return disponible ? disponible.id : null;
}

interface PropiedadesGaleria {
  nombre: string;
  fotos: FotoCatalogo[];
}

function Galeria({ nombre, fotos }: PropiedadesGaleria) {
  const [indice, asignarIndice] = useState(0);
  const actual = fotos[Math.min(indice, fotos.length - 1)];

  if (!actual) {
    return (
      <div
        role="img"
        aria-label={`${nombre} sin foto`}
        className="flex aspect-square w-full items-center justify-center rounded-lg border border-borde bg-fondo text-texto-suave"
      >
        <ImageOff size={TAMANO_ICONO.vacio} aria-hidden="true" />
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-2">
      <img
        src={actual.url}
        alt={nombre}
        className="aspect-square w-full rounded-lg bg-fondo object-cover"
      />
      {fotos.length > 1 && (
        <ul aria-label="Fotos" className="flex gap-2 overflow-x-auto">
          {fotos.map(function (foto, posicion) {
            return (
              <li key={foto.url} className="shrink-0">
                <button
                  type="button"
                  aria-label={`Ver foto ${posicion + 1} de ${fotos.length}`}
                  aria-pressed={foto === actual}
                  onClick={function () {
                    asignarIndice(posicion);
                  }}
                  className={`overflow-hidden rounded-md border-2 ${foto === actual ? 'border-primario' : 'border-transparent'}`}
                >
                  <img
                    src={foto.urlMiniatura}
                    alt=""
                    loading="lazy"
                    className="h-16 w-16 object-cover"
                  />
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

interface PropiedadesCompartir {
  titulo: string;
}

function Compartir({ titulo }: PropiedadesCompartir) {
  const [resultado, asignarResultado] = useState<ResultadoCompartir>(null);
  const url = window.location.href;

  async function compartir() {
    if (typeof navigator.share === 'function') {
      try {
        await navigator.share({ title: titulo, url });
        asignarResultado('compartido');
      } catch {
        asignarResultado(null);
      }
      return;
    }
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      try {
        await navigator.clipboard.writeText(url);
        asignarResultado('copiado');
        return;
      } catch {
        asignarResultado('manual');
        return;
      }
    }
    asignarResultado('manual');
  }

  return (
    <div className="flex flex-col gap-2">
      <button
        type="button"
        onClick={function () {
          void compartir();
        }}
        className={`${CLASES_BOTON_SECUNDARIO} self-start`}
      >
        Compartir
      </button>
      {resultado === 'copiado' && <AvisoExito mensaje="Enlace copiado" />}
      {resultado === 'manual' && (
        <div className="flex flex-col gap-1">
          <label htmlFor="enlace-producto" className="text-cuerpo-pequeno text-texto-suave">
            Copia este enlace para compartirlo
          </label>
          <input
            id="enlace-producto"
            readOnly
            value={url}
            onFocus={function (evento) {
              evento.target.select();
            }}
            className={CLASES_CONTROL}
          />
        </div>
      )}
    </div>
  );
}

interface PropiedadesAnadir {
  producto: ProductoCatalogoDetalle;
  variante: VarianteCatalogo | undefined;
}

function AnadirAlCarrito({ producto, variante }: PropiedadesAnadir) {
  const { lineas, agregar } = useCarrito();
  const [cantidad, asignarCantidad] = useState(1);
  const [resultado, asignarResultado] = useState<ResultadoAgregarCarrito | null>(null);
  const disponible = variante ? variante.disponible : 0;
  const enCarrito = variante
    ? lineas.find(function (linea) {
        return linea.varianteId === variante.id && !linea.noDisponible;
      })
    : undefined;

  function anadir() {
    if (!variante) {
      return;
    }
    asignarResultado(
      agregar(
        {
          varianteId: variante.id,
          productoId: producto.id,
          codigo: producto.codigo,
          nombre: producto.nombre,
          variante: variante.nombre,
          codigoVariante: variante.codigo,
          precio: producto.precio,
          disponible: variante.disponible,
          fotoMiniatura: producto.fotoPrincipal ? producto.fotoPrincipal.urlMiniatura : null,
        },
        cantidad,
      ),
    );
    asignarCantidad(1);
  }

  return (
    <div className="flex flex-col gap-3 rounded-lg border border-borde bg-superficie p-4">
      <div className="flex flex-wrap items-center gap-3">
        <SelectorCantidad
          etiqueta="Cantidad"
          valor={cantidad}
          maximo={disponible}
          deshabilitado={disponible <= 0}
          alCambiar={asignarCantidad}
        />
        <button
          type="button"
          disabled={disponible <= 0}
          onClick={anadir}
          className={CLASES_BOTON_PRINCIPAL}
        >
          Añadir al carrito
        </button>
      </div>
      {enCarrito && !resultado && (
        <p className="text-cuerpo-pequeno text-texto-suave">
          Ya tienes {enCarrito.cantidad} en el carrito
        </p>
      )}
      {resultado?.maximoLineas && (
        <p
          role="status"
          className="rounded-md bg-advertencia-suave px-3 py-2 text-cuerpo-pequeno text-advertencia-texto"
        >
          Tu carrito ya tiene el máximo de productos distintos
        </p>
      )}
      {resultado?.agregado && (
        <div
          role="status"
          className="flex flex-wrap items-center gap-2 rounded-md bg-exito-suave px-3 py-2 text-cuerpo-pequeno text-exito-texto"
        >
          <span>
            {resultado.limitada
              ? `Solo hay ${disponible} disponibles; tu carrito tiene ${resultado.cantidadEnCarrito}`
              : 'Añadido al carrito'}
          </span>
          <Link to="/catalogo/carrito" className="font-semibold text-texto-primario underline">
            Ver carrito
          </Link>
        </div>
      )}
    </div>
  );
}

interface PropiedadesFicha {
  producto: ProductoCatalogoDetalle;
}

function FichaProducto({ producto }: PropiedadesFicha) {
  const [varianteId, asignarVarianteId] = useState<number | null>(function () {
    return varianteInicial(producto);
  });
  const manejaVariantes = producto.variantes.length > 0 && producto.variantes[0].nombre !== null;
  const seleccionada = producto.variantes.find(function (variante) {
    return variante.id === varianteId;
  });
  const disponible = manejaVariantes ? (seleccionada?.disponible ?? 0) : producto.disponible;
  const fotos = fotosParaVariante(producto.fotos, manejaVariantes ? varianteId : null);

  return (
    <div className="grid gap-6 md:grid-cols-2">
      <Galeria key={varianteId ?? 'general'} nombre={producto.nombre} fotos={fotos} />
      <div className="flex flex-col gap-4">
        <div className="flex flex-col gap-1">
          <h1 className="text-titulo font-bold text-texto">{producto.nombre}</h1>
          <span className="text-cuerpo-pequeno text-texto-suave">{producto.codigo}</span>
        </div>
        <span className="text-titulo-grande font-bold text-texto">
          {formatearPesos(producto.precio)}
        </span>
        {producto.descripcion && (
          <p className="whitespace-pre-line text-texto">{producto.descripcion}</p>
        )}
        {manejaVariantes && (
          <div role="group" aria-label="Variantes" className="flex flex-wrap gap-2">
            {producto.variantes.map(function (variante) {
              const agotada = variante.disponible <= 0;
              const elegida = variante.id === varianteId;
              return (
                <button
                  key={variante.id}
                  type="button"
                  disabled={agotada}
                  aria-pressed={elegida}
                  onClick={function () {
                    asignarVarianteId(variante.id);
                  }}
                  className={
                    elegida
                      ? 'flex min-h-12 flex-col items-start rounded-md border-2 border-primario bg-primario-suave px-3 py-2 text-left text-on-primario-suave'
                      : 'flex min-h-12 flex-col items-start rounded-md border-[1.5px] border-borde-interactivo bg-superficie px-3 py-2 text-left disabled:border-borde disabled:bg-fondo disabled:text-texto-deshabilitado'
                  }
                >
                  <span className="font-medium">{variante.nombre}</span>
                  <span className="text-cuerpo-pequeno">
                    {agotada ? 'Agotada' : `Disponible: ${variante.disponible}`}
                  </span>
                </button>
              );
            })}
          </div>
        )}
        <div>
          {disponible > 0 ? (
            <span className="text-texto">Disponible: {disponible}</span>
          ) : (
            <Etiqueta variante="peligro" icono={PackageX}>
              {' '}
              Agotado{' '}
            </Etiqueta>
          )}
        </div>
        <AnadirAlCarrito
          key={seleccionada?.id ?? 'sin-variante'}
          producto={producto}
          variante={manejaVariantes ? seleccionada : producto.variantes[0]}
        />
        <Compartir titulo={producto.nombre} />
      </div>
    </div>
  );
}

export function PaginaProductoCatalogo() {
  const id = Number(useParams().id);
  const ubicacion = useLocation();
  const busquedaCatalogo = (ubicacion.state as EstadoDesdeCatalogo | null)?.busquedaCatalogo ?? '';
  const consulta = useQuery({
    queryKey: clavesCatalogo.producto(id),
    queryFn: function () {
      return obtenerProductoCatalogo(id);
    },
  });
  useTituloDocumento(consulta.data ? consulta.data.nombre : null);

  const volver = (
    <Link to={`/catalogo${busquedaCatalogo}`} className={`${CLASES_BOTON_TEXTO} -ml-2 self-start`}>
      <ArrowLeft size={TAMANO_ICONO.control} aria-hidden="true" />
      Volver al catálogo
    </Link>
  );

  let contenido;
  if (consulta.isPending) {
    contenido = (
      <p role="status" className="text-texto-suave">
        Cargando producto…
      </p>
    );
  } else if (
    consulta.isError &&
    consulta.error instanceof ErrorApi &&
    consulta.error.estado === 404
  ) {
    contenido = (
      <div className="flex flex-col items-start gap-3 rounded-lg bg-superficie p-6 border border-borde">
        <p className="text-texto">Este producto ya no está disponible</p>
        <Link to="/catalogo" className={CLASES_BOTON_PRINCIPAL}>
          Ir al catálogo
        </Link>
      </div>
    );
  } else if (consulta.isError) {
    contenido = (
      <MensajeError
        error={consulta.error}
        alReintentar={function () {
          void consulta.refetch();
        }}
      />
    );
  } else {
    contenido = <FichaProducto key={consulta.data.id} producto={consulta.data} />;
  }

  return (
    <div className="flex flex-col gap-4">
      {volver}
      {contenido}
    </div>
  );
}
