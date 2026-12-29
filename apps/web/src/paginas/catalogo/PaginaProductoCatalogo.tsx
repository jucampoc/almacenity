import { Heading } from '@astryxdesign/core/Heading';
import { ArrowLeft, ImageOff, PackageX } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useLocation, useParams } from 'react-router';
import type { FotoCatalogo, ProductoCatalogoDetalle, VarianteCatalogo } from '@almacenity/tipos';
import { EnlaceTexto } from '../../componentes/formulario/EnlaceTexto';
import { Aviso } from '../../componentes/Aviso';
import { Boton } from '../../componentes/formulario/Boton';
import { EnlaceBoton } from '../../componentes/formulario/EnlaceBoton';
import { ErrorApi } from '../../api/cliente';
import { clavesCatalogo } from '../../api/catalogo';
import { useCatalogo } from '../../catalogo/contexto';
import { useCarrito } from '../../carrito/useCarrito';
import type { ResultadoAgregarCarrito } from '../../carrito/contexto';
import { AvisoExito } from '../../componentes/AvisoExito';
import { SelectorCantidad } from '../../componentes/catalogo/SelectorCantidad';
import { SelectorVariante } from '../../componentes/catalogo/SelectorVariante';
import { manejaVariantes, varianteInicial } from '../../componentes/catalogo/variantes';
import { Etiqueta } from '../../componentes/Etiqueta';
import { MensajeError } from '../../componentes/MensajeError';
import { CLASES_CONTROL } from '../../componentes/formulario/estilos';
import { TAMANO_ICONO } from '../../componentes/iconos';
import type { EstadoDesdeCatalogo } from '../../utilidades/navegacion';
import { PrecioConDescuento } from '../../componentes/precios/PrecioConDescuento';
import { useTituloDocumento } from '../../utilidades/useTituloDocumento';
import { fotosParaVariante } from './fotos';

type ResultadoCompartir = 'compartido' | 'copiado' | 'manual' | null;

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
      <Boton
        onClick={function () {
          void compartir();
        }}
        variante="secundario"
        className="self-start"
      >
        Compartir
      </Boton>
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
  const { base } = useCatalogo();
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
        <Boton disabled={disponible <= 0} onClick={anadir} variante="principal">
          Añadir al carrito
        </Boton>
      </div>
      {enCarrito && !resultado && (
        <p className="text-cuerpo-pequeno text-texto-suave">
          Ya tienes {enCarrito.cantidad} en el carrito
        </p>
      )}
      {resultado?.maximoLineas && (
        <Aviso role="status" variante="advertencia">
          Tu carrito ya tiene el máximo de productos distintos
        </Aviso>
      )}
      {resultado?.agregado && (
        <Aviso role="status" variante="exito">
          <div className="flex flex-wrap items-center gap-2">
            <span>
              {resultado.limitada
                ? `Solo hay ${disponible} disponibles; tu carrito tiene ${resultado.cantidadEnCarrito}`
                : 'Añadido al carrito'}
            </span>
            <EnlaceTexto to={`${base}/carrito`} subrayado className="font-semibold">
              Ver carrito
            </EnlaceTexto>
          </div>
        </Aviso>
      )}
    </div>
  );
}

interface PropiedadesFicha {
  producto: ProductoCatalogoDetalle;
}

function FichaProducto({ producto }: PropiedadesFicha) {
  const { codigoMayorista } = useCatalogo();
  const [varianteId, asignarVarianteId] = useState<number | null>(function () {
    return varianteInicial(producto);
  });
  const conVariantes = manejaVariantes(producto);
  const seleccionada = producto.variantes.find(function (variante) {
    return variante.id === varianteId;
  });
  const disponible = conVariantes ? (seleccionada?.disponible ?? 0) : producto.disponible;
  const fotos = fotosParaVariante(producto.fotos, conVariantes ? varianteId : null);

  return (
    <div className="grid gap-6 md:grid-cols-2">
      <Galeria key={varianteId ?? 'general'} nombre={producto.nombre} fotos={fotos} />
      <div className="flex flex-col gap-4">
        <div className="flex flex-col gap-1">
          <Heading level={1}>{producto.nombre}</Heading>
          <span className="text-cuerpo-pequeno text-texto-suave">{producto.codigo}</span>
        </div>
        <PrecioConDescuento
          precio={producto.precio}
          precioNormal={producto.precioNormal}
          descuentoPorcentaje={producto.descuentoPorcentaje}
          tamano="detalle"
        />
        {producto.descripcion && (
          <p className="whitespace-pre-line text-texto">{producto.descripcion}</p>
        )}
        {conVariantes && (
          <SelectorVariante
            variantes={producto.variantes}
            seleccionada={varianteId}
            alElegir={asignarVarianteId}
          />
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
          variante={conVariantes ? seleccionada : producto.variantes[0]}
        />
        {!codigoMayorista && <Compartir titulo={producto.nombre} />}
      </div>
    </div>
  );
}

export function PaginaProductoCatalogo() {
  const id = Number(useParams().id);
  const { base, codigoMayorista, obtenerProducto } = useCatalogo();
  const ubicacion = useLocation();
  const busquedaCatalogo = (ubicacion.state as EstadoDesdeCatalogo | null)?.busquedaCatalogo ?? '';
  const consulta = useQuery({
    queryKey: [...clavesCatalogo.producto(id), ...(codigoMayorista ? [codigoMayorista] : [])],
    queryFn: function () {
      return obtenerProducto(id);
    },
  });
  useTituloDocumento(consulta.data ? consulta.data.nombre : null);

  const volver = (
    <EnlaceBoton
      to={`${base}${busquedaCatalogo}`}
      variante="texto"
      icono={ArrowLeft}
      className="-ml-3 self-start"
    >
      Volver al catálogo
    </EnlaceBoton>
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
        <EnlaceBoton to={base} variante="principal">
          Ir al catálogo
        </EnlaceBoton>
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
