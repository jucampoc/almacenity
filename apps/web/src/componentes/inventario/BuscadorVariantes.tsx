import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useId, useRef, useState } from 'react';
import type {
  FiltroProductos,
  ProductoDetalleConCostos,
  ProductoResumen,
  VarianteConCosto,
} from '@almacenity/tipos';
import { clavesInventario, listarProductos, obtenerProducto } from '../../api/inventario';
import { useValorDiferido } from '../../utilidades/useValorDiferido';
import { Etiqueta } from '../Etiqueta';
import { MiniaturaProducto } from '../MiniaturaProducto';
import { ErroresApi } from '../formulario/ErroresApi';
import { CLASES_CONTROL, CLASES_ETIQUETA } from '../formulario/estilos';

const ESPERA_BUSQUEDA_MS = 300;
const MAXIMO_RESULTADOS = 10;

export interface VarianteElegida {
  varianteId: number;
  producto: { id: number; codigo: string; nombre: string };
  variante: string | null;
  stockActual: number;
  stockDisponible: number;
  costoPromedio: number;
  activo: boolean;
}

interface PropiedadesBuscadorVariantes {
  etiqueta?: string;
  incluirInactivos?: boolean;
  alElegir: (elegida: VarianteElegida) => void;
}

export function BuscadorVariantes({
  etiqueta = 'Agregar producto',
  incluirInactivos = false,
  alElegir,
}: PropiedadesBuscadorVariantes) {
  const clienteConsultas = useQueryClient();
  const idCampo = useId();
  const campo = useRef<HTMLInputElement>(null);
  const [texto, asignarTexto] = useState('');
  const [productoAbierto, asignarProductoAbierto] = useState<ProductoDetalleConCostos | null>(null);
  const [cargandoDetalle, asignarCargandoDetalle] = useState(false);
  const [errorDetalle, asignarErrorDetalle] = useState<unknown>(null);
  const busqueda = useValorDiferido(texto.trim(), ESPERA_BUSQUEDA_MS);
  const filtro: FiltroProductos = incluirInactivos ? { busqueda } : { busqueda, activo: true };

  const consulta = useQuery({
    queryKey: clavesInventario.listaProductos(filtro),
    queryFn: function () {
      return listarProductos(filtro);
    },
    enabled: busqueda !== '' && productoAbierto === null,
  });

  const resultados = (consulta.data ?? []).slice(0, MAXIMO_RESULTADOS);

  function entregar(producto: ProductoDetalleConCostos, variante: VarianteConCosto) {
    const enfocadoAntes = document.activeElement;
    alElegir({
      varianteId: variante.id,
      producto: { id: producto.id, codigo: producto.codigo, nombre: producto.nombre },
      variante: producto.manejaVariantes ? variante.nombre : null,
      stockActual: variante.stockActual,
      stockDisponible: variante.stockDisponible,
      costoPromedio: variante.costoPromedio,
      activo: producto.activo && variante.activo,
    });
    asignarTexto('');
    asignarProductoAbierto(null);
    if (document.activeElement === enfocadoAntes) {
      campo.current?.focus();
    }
  }

  async function elegirProducto(resumen: ProductoResumen) {
    asignarErrorDetalle(null);
    asignarCargandoDetalle(true);
    try {
      const producto = await clienteConsultas.fetchQuery({
        queryKey: clavesInventario.detalleProducto(resumen.id),
        queryFn: function () {
          return obtenerProducto(resumen.id);
        },
      });
      if (producto.manejaVariantes) {
        asignarProductoAbierto(producto);
      } else {
        entregar(producto, producto.variantes[0]);
      }
    } catch (error) {
      asignarErrorDetalle(error);
    } finally {
      asignarCargandoDetalle(false);
    }
  }

  let anuncio = '';
  if (productoAbierto) {
    anuncio = `Elige una variante de ${productoAbierto.nombre}`;
  } else if (busqueda && consulta.isSuccess) {
    anuncio =
      resultados.length === 0
        ? 'No hay productos que coincidan'
        : `${resultados.length} ${resultados.length === 1 ? 'resultado' : 'resultados'}`;
  }

  const variantesVisibles = productoAbierto
    ? productoAbierto.variantes.filter(function (variante) {
        return incluirInactivos || variante.activo;
      })
    : [];

  return (
    <div className="flex flex-col gap-2">
      <label htmlFor={idCampo} className={CLASES_ETIQUETA}>
        {etiqueta}
      </label>
      <input
        ref={campo}
        id={idCampo}
        type="search"
        autoComplete="off"
        placeholder="Nombre, código del producto o de la variante"
        value={texto}
        onChange={function (evento) {
          asignarTexto(evento.target.value);
          asignarProductoAbierto(null);
        }}
        className={CLASES_CONTROL}
      />
      <p aria-live="polite" className="text-cuerpo-pequeno text-texto-suave">
        {anuncio}
      </p>
      {cargandoDetalle && (
        <p role="status" className="text-cuerpo-pequeno text-texto-suave">
          Cargando producto…
        </p>
      )}
      <ErroresApi error={errorDetalle} />
      {productoAbierto ? (
        <div className="flex flex-col gap-2 rounded-md border border-borde p-2">
          <div className="flex items-center justify-between gap-2 px-1">
            <span className="text-cuerpo-pequeno font-medium text-texto">
              {productoAbierto.nombre}
            </span>
            <button
              type="button"
              onClick={function () {
                asignarProductoAbierto(null);
              }}
              className="text-cuerpo-pequeno text-texto-suave underline"
            >
              Volver a los resultados
            </button>
          </div>
          <ul aria-label={`Variantes de ${productoAbierto.nombre}`} className="flex flex-col gap-1">
            {variantesVisibles.map(function (variante) {
              return (
                <li key={variante.id}>
                  <button
                    type="button"
                    onClick={function () {
                      entregar(productoAbierto, variante);
                    }}
                    className="flex w-full justify-between gap-3 rounded-sm px-3 py-2 text-left hover:bg-fondo focus:bg-fondo"
                  >
                    <span className="flex items-center gap-2 text-texto">
                      {variante.nombre}
                      {!(productoAbierto.activo && variante.activo) && (
                        <Etiqueta variante="neutra">Inactivo</Etiqueta>
                      )}
                    </span>
                    <span className="text-cuerpo-pequeno text-texto-suave">
                      Stock: {variante.stockActual}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      ) : (
        resultados.length > 0 && (
          <ul aria-label="Resultados de la búsqueda" className="flex flex-col gap-1">
            {resultados.map(function (producto) {
              return (
                <li key={producto.id}>
                  <button
                    type="button"
                    disabled={cargandoDetalle}
                    onClick={function () {
                      void elegirProducto(producto);
                    }}
                    className="flex w-full items-center gap-3 rounded-sm border border-borde bg-superficie px-2 py-2 text-left hover:bg-fondo focus:bg-fondo disabled:opacity-60"
                  >
                    <MiniaturaProducto
                      foto={producto.fotoPrincipal}
                      nombre={producto.nombre}
                      tamano="pequena"
                    />
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className="truncate text-texto">{producto.nombre}</span>
                      <span className="flex items-center gap-2 text-cuerpo-pequeno text-texto-suave">
                        {producto.codigo}
                        {!producto.activo && <Etiqueta variante="neutra">Inactivo</Etiqueta>}
                      </span>
                    </span>
                    <span className="text-cuerpo-pequeno text-texto-suave">
                      Disponible: {producto.stockDisponibleTotal}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )
      )}
    </div>
  );
}
