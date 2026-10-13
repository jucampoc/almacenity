import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router';
import type { FiltroCatalogo, ProductoCatalogo } from '@almacenity/tipos';
import { clavesCatalogo, listarCatalogo, listarCategoriasCatalogo } from '../../api/catalogo';
import { useCarrito } from '../../carrito/useCarrito';
import { Etiqueta } from '../../componentes/Etiqueta';
import { MensajeError } from '../../componentes/MensajeError';
import { CLASES_BOTON_SECUNDARIO, CLASES_CONTROL } from '../../componentes/formulario/estilos';
import { formatearPesos } from '../../utilidades/formato';
import type { EstadoDesdeCatalogo } from '../../utilidades/navegacion';
import { useFiltrosUrl } from '../../utilidades/useFiltrosUrl';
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
      <Link
        to={`/catalogo/${producto.id}`}
        state={estado}
        aria-label={`Elegir variante de ${producto.nombre}`}
        className="rounded-lg border border-slate-300 px-3 py-2 text-center text-sm font-medium text-slate-700"
      >
        Elegir
      </Link>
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
      <button
        type="button"
        aria-label={`Añadir ${producto.nombre} al carrito`}
        onClick={anadir}
        className="rounded-lg bg-slate-800 px-3 py-2 text-sm font-semibold text-white"
      >
        Añadir
      </button>
      <span role="status" className="min-h-4 text-center text-xs text-emerald-700">
        {aviso}
      </span>
    </div>
  );
}

function TarjetaCatalogo({ producto, estado }: PropiedadesTarjeta) {
  const atenuada = producto.agotado ? 'opacity-50 grayscale' : '';
  return (
    <li className="flex flex-col overflow-hidden rounded-xl bg-white shadow-sm hover:shadow-md">
      <Link
        to={`/catalogo/${producto.id}`}
        state={estado}
        aria-label={producto.nombre}
        className="flex flex-1 flex-col"
      >
        {producto.fotoPrincipal ? (
          <img
            src={producto.fotoPrincipal.urlMiniatura}
            alt={producto.nombre}
            loading="lazy"
            className={`aspect-square w-full bg-slate-100 object-cover ${atenuada}`}
          />
        ) : (
          <div
            role="img"
            aria-label={`${producto.nombre} sin foto`}
            className={`flex aspect-square w-full items-center justify-center bg-slate-200 p-3 text-center text-sm text-slate-500 ${atenuada}`}
          >
            {producto.nombre}
          </div>
        )}
        <div className="flex flex-1 flex-col gap-1 p-3">
          <span className="line-clamp-2 font-medium text-slate-800">{producto.nombre}</span>
          <span className="text-lg font-bold text-slate-900">
            {formatearPesos(producto.precio)}
          </span>
          {producto.agotado ? (
            <span>
              <Etiqueta variante="peligro">Agotado</Etiqueta>
            </span>
          ) : (
            <span className="text-sm text-slate-600">Disponible: {producto.disponible}</span>
          )}
        </div>
      </Link>
      <div className="px-3 pb-3">
        <AccionTarjeta producto={producto} estado={estado} />
      </div>
    </li>
  );
}

function Esqueletos() {
  return (
    <div
      role="status"
      aria-label="Cargando productos"
      className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-4"
    >
      {ESQUELETOS.map(function (numero) {
        return (
          <div
            key={numero}
            className="flex animate-pulse flex-col overflow-hidden rounded-xl bg-white shadow-sm"
          >
            <div className="aspect-square w-full bg-slate-200" />
            <div className="flex flex-col gap-2 p-3">
              <div className="h-4 w-3/4 rounded bg-slate-200" />
              <div className="h-5 w-1/2 rounded bg-slate-200" />
            </div>
          </div>
        );
      })}
    </div>
  );
}

export function PaginaCatalogo() {
  useTituloDocumento('Catálogo');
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
    queryKey: clavesCatalogo.categorias,
    queryFn: listarCategoriasCatalogo,
  });

  const consulta = useInfiniteQuery({
    queryKey: clavesCatalogo.productos(filtro),
    queryFn: function ({ pageParam }) {
      return listarCatalogo({ ...filtro, pagina: pageParam });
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
      <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed border-slate-300 p-8 text-center">
        <p className="text-slate-600">No encontramos productos</p>
        {hayFiltros && (
          <button type="button" onClick={limpiarFiltros} className={CLASES_BOTON_SECUNDARIO}>
            Limpiar filtros
          </button>
        )}
      </div>
    );
  } else {
    contenido = (
      <>
        <ul aria-label="Productos" className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-4">
          {productos.map(function (producto) {
            return (
              <TarjetaCatalogo key={producto.id} producto={producto} estado={estadoDesdeCatalogo} />
            );
          })}
        </ul>
        {consulta.hasNextPage && (
          <button
            type="button"
            disabled={consulta.isFetchingNextPage}
            onClick={function () {
              void consulta.fetchNextPage();
            }}
            className={`${CLASES_BOTON_SECUNDARIO} self-center`}
          >
            {consulta.isFetchingNextPage ? 'Cargando…' : 'Cargar más'}
          </button>
        )}
      </>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-2xl font-bold text-slate-800">Catálogo</h1>
      <div className="flex flex-col gap-3">
        <input
          type="search"
          aria-label="Buscar productos"
          placeholder="Buscar por nombre o código"
          autoComplete="off"
          value={textoBusqueda}
          onChange={function (evento) {
            asignarTextoBusqueda(evento.target.value);
          }}
          className={CLASES_CONTROL}
        />
        <div
          role="group"
          aria-label="Categorías"
          className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1"
        >
          {[{ id: undefined, nombre: 'Todas' }, ...(categorias.data ?? [])].map(
            function (categoria) {
              const seleccionada = categoria.id === categoriaId;
              return (
                <button
                  key={categoria.id ?? 'todas'}
                  type="button"
                  aria-pressed={seleccionada}
                  onClick={function () {
                    actualizarParametro(
                      PARAMETRO_CATEGORIA,
                      categoria.id === undefined ? '' : String(categoria.id),
                    );
                  }}
                  className={
                    seleccionada
                      ? 'shrink-0 rounded-full bg-slate-800 px-4 py-2 text-sm font-medium text-white'
                      : 'shrink-0 rounded-full border border-slate-300 bg-white px-4 py-2 text-sm text-slate-700'
                  }
                >
                  {categoria.nombre}
                </button>
              );
            },
          )}
        </div>
        <label className="flex items-center gap-2 self-start text-sm text-slate-700">
          <input
            type="checkbox"
            role="switch"
            checked={soloDisponibles}
            onChange={function (evento) {
              actualizarParametro(PARAMETRO_DISPONIBLES, evento.target.checked ? '1' : '');
            }}
            className="h-5 w-5 rounded border-slate-300"
          />
          Solo disponibles
        </label>
      </div>
      <p aria-live="polite" className="text-sm text-slate-500">
        {consulta.isSuccess ? `${productos.length} de ${total} productos` : ''}
      </p>
      {contenido}
    </div>
  );
}
