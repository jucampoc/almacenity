import { Heading } from '@astryxdesign/core/Heading';
import { ImageOff, PackageX } from 'lucide-react';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router';
import type { FiltroCatalogo, ProductoCatalogo } from '@almacenity/tipos';
import { BotonFiltro } from '../../componentes/BotonFiltro';
import { Boton } from '../../componentes/formulario/Boton';
import { EnlaceBoton } from '../../componentes/formulario/EnlaceBoton';
import { clavesCatalogo } from '../../api/catalogo';
import { useCatalogo } from '../../catalogo/contexto';
import { AvisoCompraMinima } from '../../componentes/catalogo/AvisoCompraMinima';
import { useCarrito } from '../../carrito/useCarrito';
import { Etiqueta } from '../../componentes/Etiqueta';
import { MensajeError } from '../../componentes/MensajeError';
import { CLASES_CONTROL } from '../../componentes/formulario/estilos';
import { TAMANO_ICONO } from '../../componentes/iconos';
import type { EstadoDesdeCatalogo } from '../../utilidades/navegacion';
import { useFiltrosUrl } from '../../utilidades/useFiltrosUrl';
import { PrecioConDescuento } from '../../componentes/precios/PrecioConDescuento';
import { useTituloDocumento } from '../../utilidades/useTituloDocumento';

const PARAMETRO_CATEGORIA = 'categoria';
const PARAMETRO_DISPONIBLES = 'disponibles';
const ESQUELETOS = [1, 2, 3, 4, 5, 6, 7, 8];

function leerCategoria(valor: string | null): number | undefined {
  const numero = Number(valor);
  return valor && Number.isInteger(numero) && numero > 0 ? numero : undefined;
}

interface PropiedadesTarjeta {
  producto: ProductoCatalogo;
  estado: EstadoDesdeCatalogo;
}

const DURACION_AVISO_MS = 2500;

function AccionTarjeta({ producto, estado }: PropiedadesTarjeta) {
  const { agregar } = useCarrito();
  const { base } = useCatalogo();
  const [aviso, asignarAviso] = useState('');

  useEffect(
    function () {
      if (!aviso) {
        return;
      }
      const temporizador = setTimeout(function () {
        asignarAviso('');
      }, DURACION_AVISO_MS);
      return function () {
        clearTimeout(temporizador);
      };
    },
    [aviso],
  );

  if (producto.varianteId === null) {
    return (
      <EnlaceBoton
        to={`${base}/${producto.id}`}
        state={estado}
        aria-label={`Elegir variante de ${producto.nombre}`}
        variante="secundario"
        className="w-full"
      >
        Elegir
      </EnlaceBoton>
    );
  }
  if (producto.agotado) {
    return null;
  }
  const varianteId = producto.varianteId;

  function anadir() {
    const resultado = agregar(
      {
        varianteId,
        productoId: producto.id,
        codigo: producto.codigo,
        nombre: producto.nombre,
        variante: null,
        codigoVariante: null,
        precio: producto.precio,
        disponible: producto.disponible,
        fotoMiniatura: producto.fotoPrincipal ? producto.fotoPrincipal.urlMiniatura : null,
      },
      1,
    );
    if (resultado.maximoLineas) {
      asignarAviso('Tu carrito está lleno');
    } else if (resultado.limitada) {
      asignarAviso(`Solo hay ${producto.disponible} disponibles`);
    } else {
      asignarAviso('Añadido');
    }
  }

  return (
    <div className="flex flex-col gap-1">
      <Boton
        aria-label={`Añadir ${producto.nombre} al carrito`}
        onClick={anadir}
        variante="principal"
        className="w-full"
      >
        Añadir
      </Boton>
      <span role="status" className="min-h-4 text-center text-cuerpo-pequeno text-exito-texto">
        {aviso}
      </span>
    </div>
  );
}

function TarjetaCatalogo({ producto, estado }: PropiedadesTarjeta) {
  const { base } = useCatalogo();
  const atenuada = producto.agotado ? 'opacity-50 grayscale' : '';
  return (
    <li className="flex flex-col overflow-hidden rounded-lg bg-superficie border border-borde hover:border-borde-interactivo">
      <Link
        to={`${base}/${producto.id}`}
        state={estado}
        aria-label={producto.nombre}
        className="flex flex-1 flex-col"
      >
        {producto.fotoPrincipal ? (
          <img
            src={producto.fotoPrincipal.urlMiniatura}
            alt={producto.nombre}
            loading="lazy"
            className={`aspect-square w-full bg-fondo object-cover ${atenuada}`}
          />
        ) : (
          <div
            role="img"
            aria-label={`${producto.nombre} sin foto`}
            className={`flex aspect-square w-full items-center justify-center bg-fondo text-texto-suave ${atenuada}`}
          >
            <ImageOff size={TAMANO_ICONO.vacio} aria-hidden="true" />
          </div>
        )}
        <div className="flex flex-1 flex-col gap-1 p-3">
          <span className="line-clamp-2 font-medium text-texto">{producto.nombre}</span>
          <PrecioConDescuento
            precio={producto.precio}
            precioNormal={producto.precioNormal}
            descuentoPorcentaje={producto.descuentoPorcentaje}
          />
          {producto.agotado ? (
            <span>
              <Etiqueta variante="peligro" icono={PackageX}>
                {' '}
                Agotado{' '}
              </Etiqueta>
            </span>
          ) : (
            <span className="text-cuerpo-pequeno text-texto-suave">
              Disponible: {producto.disponible}
            </span>
          )}
        </div>
      </Link>
      <div className="px-3 pb-3">
        <AccionTarjeta producto={producto} estado={estado} />
      </div>
    </li>
  );
}

const CLASES_CUADRICULA_CATALOGO =
  'grid grid-cols-2 gap-3 sm:grid-cols-[repeat(auto-fill,minmax(13rem,1fr))] sm:gap-4';

function Esqueletos() {
  return (
    <div role="status" aria-label="Cargando productos" className={CLASES_CUADRICULA_CATALOGO}>
      {ESQUELETOS.map(function (numero) {
        return (
          <div
            key={numero}
            className="flex animate-pulse flex-col overflow-hidden rounded-lg bg-superficie border border-borde"
          >
            <div className="aspect-square w-full bg-borde" />
            <div className="flex flex-col gap-2 p-3">
              <div className="h-4 w-3/4 rounded-sm bg-borde" />
              <div className="h-5 w-1/2 rounded-sm bg-borde" />
            </div>
          </div>
        );
      })}
    </div>
  );
}

export function PaginaCatalogo() {
  const { codigoMayorista, compraMinima, listarCategorias, listarProductos } = useCatalogo();
  const titulo = codigoMayorista ? 'Catálogo mayorista' : 'Catálogo';
  const ambito = codigoMayorista ? [codigoMayorista] : [];
  useTituloDocumento(titulo);
  const ubicacion = useLocation();
  const {
    parametros,
    busqueda,
    textoBusqueda,
    asignarTextoBusqueda,
    actualizarParametro,
    quitarParametros,
  } = useFiltrosUrl();
  const categoriaId = leerCategoria(parametros.get(PARAMETRO_CATEGORIA));
  const soloDisponibles = parametros.get(PARAMETRO_DISPONIBLES) === '1';
  const hayFiltros = busqueda !== '' || categoriaId !== undefined || soloDisponibles;
  const estadoDesdeCatalogo: EstadoDesdeCatalogo = { busquedaCatalogo: ubicacion.search };

  const filtro: FiltroCatalogo = {};
  if (busqueda) {
    filtro.busqueda = busqueda;
  }
  if (categoriaId !== undefined) {
    filtro.categoriaId = categoriaId;
  }
  if (soloDisponibles) {
    filtro.soloDisponibles = true;
  }

  const categorias = useQuery({
    queryKey: [...clavesCatalogo.categorias, ...ambito],
    queryFn: listarCategorias,
  });

  const consulta = useInfiniteQuery({
    queryKey: [...clavesCatalogo.productos(filtro), ...ambito],
    queryFn: function ({ pageParam }) {
      return listarProductos({ ...filtro, pagina: pageParam });
    },
    initialPageParam: 1,
    getNextPageParam: function (ultima) {
      return ultima.pagina < ultima.totalPaginas ? ultima.pagina + 1 : undefined;
    },
  });

  function limpiarFiltros() {
    asignarTextoBusqueda('');
    quitarParametros(['busqueda', PARAMETRO_CATEGORIA, PARAMETRO_DISPONIBLES]);
  }

  const paginas = consulta.data?.pages ?? [];
  const productos = paginas.flatMap(function (pagina) {
    return pagina.productos;
  });
  const total = paginas.length > 0 ? paginas[0].total : 0;

  let contenido;
  if (consulta.isPending) {
    contenido = <Esqueletos />;
  } else if (consulta.isError) {
    contenido = (
      <MensajeError
        error={consulta.error}
        alReintentar={function () {
          void consulta.refetch();
        }}
      />
    );
  } else if (productos.length === 0) {
    contenido = (
      <div className="flex flex-col items-center gap-3 rounded-lg border border-dashed border-borde-interactivo p-8 text-center">
        <p className="text-texto-suave">No encontramos productos</p>
        {hayFiltros && (
          <Boton onClick={limpiarFiltros} variante="secundario">
            Limpiar filtros
          </Boton>
        )}
      </div>
    );
  } else {
    contenido = (
      <>
        <ul aria-label="Productos" className={CLASES_CUADRICULA_CATALOGO}>
          {productos.map(function (producto) {
            return (
              <TarjetaCatalogo key={producto.id} producto={producto} estado={estadoDesdeCatalogo} />
            );
          })}
        </ul>
        {consulta.hasNextPage && (
          <Boton
            disabled={consulta.isFetchingNextPage}
            onClick={function () {
              void consulta.fetchNextPage();
            }}
            variante="secundario"
            className="self-center"
          >
            {consulta.isFetchingNextPage ? 'Cargando…' : 'Cargar más'}
          </Boton>
        )}
      </>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <Heading level={1}>{titulo}</Heading>
      {compraMinima !== null && <AvisoCompraMinima minimo={compraMinima} />}
      <section
        aria-label="Filtros del catálogo"
        className="flex flex-col gap-3 rounded-lg border border-borde bg-superficie p-4"
      >
        <div className="flex flex-col gap-3 md:flex-row md:items-center">
          <input
            type="search"
            aria-label="Buscar productos"
            placeholder="Buscar por nombre o código"
            autoComplete="off"
            value={textoBusqueda}
            onChange={function (evento) {
              asignarTextoBusqueda(evento.target.value);
            }}
            className={`${CLASES_CONTROL} md:max-w-xl md:flex-1`}
          />
          <label className="flex min-h-control items-center gap-2 self-start text-cuerpo-pequeno text-texto md:self-auto">
            <input
              type="checkbox"
              role="switch"
              checked={soloDisponibles}
              onChange={function (evento) {
                actualizarParametro(PARAMETRO_DISPONIBLES, evento.target.checked ? '1' : '');
              }}
              className="h-5 w-5 rounded-sm border-borde-interactivo"
            />
            Solo disponibles
          </label>
        </div>
        <div
          role="group"
          aria-label="Categorías"
          className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0 sm:pb-0"
        >
          {[{ id: undefined, nombre: 'Todas' }, ...(categorias.data ?? [])].map(
            function (categoria) {
              const seleccionada = categoria.id === categoriaId;
              return (
                <BotonFiltro
                  key={categoria.id ?? 'todas'}
                  etiqueta={categoria.nombre}
                  seleccionado={seleccionada}
                  alElegir={function () {
                    actualizarParametro(
                      PARAMETRO_CATEGORIA,
                      categoria.id === undefined ? '' : String(categoria.id),
                    );
                  }}
                />
              );
            },
          )}
        </div>
      </section>
      <p aria-live="polite" className="text-cuerpo-pequeno text-texto-suave">
        {consulta.isSuccess ? `${productos.length} de ${total} productos` : ''}
      </p>
      {contenido}
    </div>
  );
}
