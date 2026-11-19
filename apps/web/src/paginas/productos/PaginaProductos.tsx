import { TriangleAlert } from 'lucide-react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router';
import { tieneDescuento, type FiltroProductos, type ProductoResumen } from '@almacenity/tipos';
import { clavesInventario, listarCategorias, listarProductos } from '../../api/inventario';
import { ControlesPaginacion } from '../../componentes/ControlesPaginacion';
import { EstadoVacio } from '../../componentes/EstadoVacio';
import { Etiqueta } from '../../componentes/Etiqueta';
import { MensajeError } from '../../componentes/MensajeError';
import { MiniaturaProducto } from '../../componentes/MiniaturaProducto';
import { CLASES_CONTROL, CLASES_ETIQUETA } from '../../componentes/formulario/estilos';
import { formatearPesos } from '../../utilidades/formato';
import { formatearPorcentaje } from '../../utilidades/porcentajes';
import { useTienePermiso } from '../../sesion/useTienePermiso';
import { useFiltrosUrl } from '../../utilidades/useFiltrosUrl';

const ESTADOS = {
  activos: { etiqueta: 'Activos', activo: true },
  inactivos: { etiqueta: 'Inactivos', activo: false },
  todos: { etiqueta: 'Todos', activo: undefined },
};

type Estado = keyof typeof ESTADOS;

const PRODUCTOS_POR_PAGINA = 20;

function leerEstado(valor: string | null): Estado {
  return valor === 'inactivos' || valor === 'todos' ? valor : 'activos';
}

function leerCategoria(valor: string | null): number | undefined {
  const numero = Number(valor);
  return valor && Number.isInteger(numero) && numero > 0 ? numero : undefined;
}

function textoPrecio(producto: ProductoResumen): string {
  if (producto.precioVigente === null || producto.precioFinal === null) {
    return 'Sin precio';
  }
  if (!tieneDescuento(producto.descuentoPorcentaje)) {
    return formatearPesos(producto.precioVigente);
  }
  return `${formatearPesos(producto.precioFinal)} (-${formatearPorcentaje(producto.descuentoPorcentaje)})`;
}

function textoUbicacion(producto: ProductoResumen): string {
  return producto.ubicacion
    ? `${producto.ubicacion.cuarto} · ${producto.ubicacion.caja}`
    : 'Sin ubicación';
}

interface PropiedadesEtiquetasProducto {
  producto: ProductoResumen;
}

function EtiquetasProducto({ producto }: PropiedadesEtiquetasProducto) {
  return (
    <>
      {producto.bajoMinimo && (
        <Etiqueta variante="advertencia" icono={TriangleAlert}>
          Bajo mínimo
        </Etiqueta>
      )}
      {!producto.activo && <Etiqueta variante="neutra">Inactivo</Etiqueta>}
    </>
  );
}

export function PaginaProductos() {
  const puedeGestionar = useTienePermiso('productos.gestionar');
  const { parametros, busqueda, textoBusqueda, asignarTextoBusqueda, actualizarParametro } =
    useFiltrosUrl();
  const categoriaId = leerCategoria(parametros.get('categoria'));
  const estado = leerEstado(parametros.get('estado'));

  const filtro: FiltroProductos = {};
  if (busqueda) {
    filtro.busqueda = busqueda;
  }
  if (categoriaId !== undefined) {
    filtro.categoriaId = categoriaId;
  }
  if (ESTADOS[estado].activo !== undefined) {
    filtro.activo = ESTADOS[estado].activo;
  }

  const claveFiltro = `${busqueda}|${categoriaId ?? ''}|${estado}`;
  const [paginacion, asignarPaginacion] = useState({ clave: claveFiltro, pagina: 1 });
  const paginaPedida = paginacion.clave === claveFiltro ? paginacion.pagina : 1;

  function cambiarPagina(pagina: number) {
    asignarPaginacion({ clave: claveFiltro, pagina });
  }

  const categorias = useQuery({
    queryKey: clavesInventario.categorias,
    queryFn: listarCategorias,
  });

  const consulta = useQuery({
    queryKey: clavesInventario.listaProductos(filtro),
    queryFn: function () {
      return listarProductos(filtro);
    },
    placeholderData: keepPreviousData,
  });

  let contenido;
  if (consulta.isPending) {
    contenido = (
      <p role="status" className="text-texto-suave">
        Cargando productos…
      </p>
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
  } else if (consulta.data.length === 0) {
    contenido = <EstadoVacio mensaje="No hay productos que coincidan" />;
  } else {
    const totalPaginas = Math.ceil(consulta.data.length / PRODUCTOS_POR_PAGINA);
    const pagina = Math.min(paginaPedida, totalPaginas);
    const inicio = (pagina - 1) * PRODUCTOS_POR_PAGINA;
    const visibles = consulta.data.slice(inicio, inicio + PRODUCTOS_POR_PAGINA);
    contenido = (
      <>
        <ul className="flex flex-col gap-3 md:hidden">
          {visibles.map(function (producto) {
            return (
              <li key={producto.id}>
                <Link
                  to={`/productos/${producto.id}`}
                  className="flex gap-3 rounded-lg border border-borde bg-superficie p-3"
                >
                  <MiniaturaProducto
                    foto={producto.fotoPrincipal}
                    nombre={producto.nombre}
                    tamano="mediana"
                  />
                  <span className="flex min-w-0 flex-1 flex-col gap-1">
                    <span className="font-semibold text-texto">{producto.nombre}</span>
                    <span className="text-cuerpo-pequeno text-texto-suave">
                      {producto.codigo} · {producto.categoria.nombre}
                    </span>
                    <span className="flex flex-wrap items-center gap-x-3 gap-y-1 text-cuerpo-pequeno">
                      <span className="font-medium text-texto">{textoPrecio(producto)}</span>
                      <span className="text-texto-suave">
                        Disponible: {producto.stockDisponibleTotal}
                      </span>
                    </span>
                    <span className="text-cuerpo-pequeno text-texto-suave">
                      {textoUbicacion(producto)}
                    </span>
                    <span className="flex flex-wrap gap-1">
                      <EtiquetasProducto producto={producto} />
                    </span>
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
        <table className="hidden w-full overflow-hidden rounded-lg bg-superficie text-left text-cuerpo-pequeno border border-borde md:table">
          <thead className="bg-fondo text-texto-suave">
            <tr>
              <th className="px-4 py-3 font-medium">Producto</th>
              <th className="px-4 py-3 font-medium">Código</th>
              <th className="px-4 py-3 font-medium">Categoría</th>
              <th className="px-4 py-3 text-right font-medium">Precio</th>
              <th className="px-4 py-3 text-right font-medium">Disponible</th>
              <th className="px-4 py-3 font-medium">Ubicación</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-borde">
            {visibles.map(function (producto) {
              return (
                <tr key={producto.id} className="hover:bg-fondo">
                  <td className="px-4 py-3">
                    <span className="flex items-center gap-3">
                      <MiniaturaProducto
                        foto={producto.fotoPrincipal}
                        nombre={producto.nombre}
                        tamano="pequena"
                      />
                      <span className="flex flex-col gap-1">
                        <Link
                          to={`/productos/${producto.id}`}
                          className="font-medium text-texto underline-offset-2 hover:underline"
                        >
                          {producto.nombre}
                        </Link>
                        <span className="flex flex-wrap gap-1">
                          <EtiquetasProducto producto={producto} />
                        </span>
                      </span>
                    </span>
                  </td>
                  <td className="px-4 py-3 text-texto-suave">{producto.codigo}</td>
                  <td className="px-4 py-3 text-texto-suave">{producto.categoria.nombre}</td>
                  <td className="px-4 py-3 text-right text-texto">{textoPrecio(producto)}</td>
                  <td className="px-4 py-3 text-right text-texto">
                    {producto.stockDisponibleTotal}
                  </td>
                  <td className="px-4 py-3 text-texto-suave">{textoUbicacion(producto)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {totalPaginas > 1 && (
          <ControlesPaginacion
            etiqueta="Páginas de productos"
            pagina={pagina}
            total={totalPaginas}
            alCambiar={cambiarPagina}
          />
        )}
      </>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-titulo font-bold text-texto">Productos</h1>
        {puedeGestionar && (
          <Link
            to="/productos/nuevo"
            className="rounded-md bg-primario px-4 py-2 text-cuerpo-pequeno font-semibold text-on-primario"
          >
            Nuevo producto
          </Link>
        )}
      </div>
      <div className="flex flex-col gap-3 sm:flex-row">
        <div className="flex flex-1 flex-col gap-1">
          <label htmlFor="busqueda-productos" className={CLASES_ETIQUETA}>
            Buscar
          </label>
          <input
            id="busqueda-productos"
            type="search"
            placeholder="Nombre o código"
            value={textoBusqueda}
            onChange={function (evento) {
              asignarTextoBusqueda(evento.target.value);
            }}
            className={CLASES_CONTROL}
          />
        </div>
        <div className="flex flex-col gap-1 sm:w-48">
          <label htmlFor="categoria-productos" className={CLASES_ETIQUETA}>
            Categoría
          </label>
          <select
            id="categoria-productos"
            value={categoriaId ?? ''}
            onChange={function (evento) {
              actualizarParametro('categoria', evento.target.value);
            }}
            className={CLASES_CONTROL}
          >
            <option value="">Todas</option>
            {(categorias.data ?? []).map(function (categoria) {
              return (
                <option key={categoria.id} value={categoria.id}>
                  {categoria.nombre}
                </option>
              );
            })}
          </select>
        </div>
        <div className="flex flex-col gap-1 sm:w-40">
          <label htmlFor="estado-productos" className={CLASES_ETIQUETA}>
            Estado
          </label>
          <select
            id="estado-productos"
            value={estado}
            onChange={function (evento) {
              actualizarParametro(
                'estado',
                evento.target.value === 'activos' ? '' : evento.target.value,
              );
            }}
            className={CLASES_CONTROL}
          >
            {Object.entries(ESTADOS).map(function ([clave, opcion]) {
              return (
                <option key={clave} value={clave}>
                  {opcion.etiqueta}
                </option>
              );
            })}
          </select>
        </div>
      </div>
      {contenido}
    </div>
  );
}
