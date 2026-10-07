import { useQuery, type UseQueryResult } from '@tanstack/react-query';
import { useState } from 'react';
import { useSearchParams } from 'react-router';
import type { FiltroProductos, ProductoResumen, UbicacionConConteo } from '@almacenity/tipos';
import { clavesInventario, listarProductos, listarUbicaciones } from '../../api/inventario';
import { AvisoExito } from '../../componentes/AvisoExito';
import { EstadoVacio } from '../../componentes/EstadoVacio';
import { Etiqueta } from '../../componentes/Etiqueta';
import { MensajeError } from '../../componentes/MensajeError';
import { MiniaturaProducto } from '../../componentes/MiniaturaProducto';
import {
  CLASES_BOTON_PRINCIPAL,
  CLASES_CONTROL,
  CLASES_ETIQUETA,
} from '../../componentes/formulario/estilos';
import { useFiltrosUrl } from '../../utilidades/useFiltrosUrl';
import { AsignarUbicacion } from './AsignarUbicacion';
import { textoUbicacion } from './sugerencias';

const FILTRO_SIN_UBICACION: FiltroProductos = { activo: true, sinUbicacion: true };

const VISTAS = [
  { id: 'sin-ubicacion', etiqueta: 'Sin ubicación' },
  { id: 'por-caja', etiqueta: 'Por caja' },
  { id: 'buscar', etiqueta: 'Buscar' },
];

function leerCaja(valor: string | null): number | undefined {
  const numero = Number(valor);
  return valor && Number.isInteger(numero) && numero > 0 ? numero : undefined;
}

function useProductos(filtro: FiltroProductos, habilitado = true) {
  return useQuery({
    queryKey: clavesInventario.listaProductos(filtro),
    queryFn: function () {
      return listarProductos(filtro);
    },
    enabled: habilitado,
  });
}

function Cargando({ texto }: { texto: string }) {
  return (
    <p role="status" className="text-slate-500">
      {texto}
    </p>
  );
}

interface Aviso {
  productoId: number;
  mensaje: string;
}

interface PropiedadesTarjeta {
  producto: ProductoResumen;
  aviso: string | null;
  alTerminar: (aviso: Aviso) => void;
}

function TarjetaProducto({ producto, aviso, alTerminar }: PropiedadesTarjeta) {
  const [abierto, asignarAbierto] = useState(false);
  return (
    <li
      aria-label={producto.nombre}
      className="flex flex-col gap-3 rounded-xl bg-white p-3 shadow-sm"
    >
      <div className="flex items-center gap-3">
        <MiniaturaProducto foto={producto.fotoPrincipal} nombre={producto.nombre} tamano="grande" />
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <span className="text-lg font-semibold text-slate-800">{producto.nombre}</span>
          <span className="text-sm text-slate-500">{producto.codigo}</span>
          {producto.ubicacion ? (
            <span className="text-sm text-slate-700">{textoUbicacion(producto.ubicacion)}</span>
          ) : (
            <span>
              <Etiqueta variante="advertencia">Sin ubicación</Etiqueta>
            </span>
          )}
        </div>
      </div>
      {aviso && <AvisoExito mensaje={aviso} />}
      {abierto ? (
        <AsignarUbicacion
          producto={producto}
          alTerminar={function (mensaje) {
            asignarAbierto(false);
            alTerminar({ productoId: producto.id, mensaje });
          }}
          alCancelar={function () {
            asignarAbierto(false);
          }}
        />
      ) : (
        <button
          type="button"
          onClick={function () {
            asignarAbierto(true);
          }}
          className={`${CLASES_BOTON_PRINCIPAL} w-full py-3 text-lg`}
        >
          {producto.ubicacion ? 'Cambiar ubicación' : 'Asignar ubicación'}
        </button>
      )}
    </li>
  );
}

interface PropiedadesLista {
  consulta: UseQueryResult<ProductoResumen[]>;
  vacio: string;
  etiqueta: string;
}

function ListaProductos({ consulta, vacio, etiqueta }: PropiedadesLista) {
  const [aviso, asignarAviso] = useState<Aviso | null>(null);

  if (consulta.isPending) {
    return <Cargando texto="Cargando productos…" />;
  }
  if (consulta.isError) {
    return (
      <MensajeError
        error={consulta.error}
        alReintentar={function () {
          void consulta.refetch();
        }}
      />
    );
  }
  const productos = consulta.data;
  const avisoSuelto =
    aviso &&
    !productos.some(function (producto) {
      return producto.id === aviso.productoId;
    });

  return (
    <div className="flex flex-col gap-3">
      {avisoSuelto && <AvisoExito mensaje={aviso.mensaje} />}
      {productos.length === 0 ? (
        <EstadoVacio mensaje={vacio} />
      ) : (
        <ul aria-label={etiqueta} className="flex flex-col gap-3">
          {productos.map(function (producto) {
            return (
              <TarjetaProducto
                key={producto.id}
                producto={producto}
                aviso={aviso && aviso.productoId === producto.id ? aviso.mensaje : null}
                alTerminar={asignarAviso}
              />
            );
          })}
        </ul>
      )}
    </div>
  );
}

function VistaSinUbicacion() {
  return (
    <ListaProductos
      consulta={useProductos(FILTRO_SIN_UBICACION)}
      vacio="Todos los productos tienen ubicación"
      etiqueta="Productos sin ubicación"
    />
  );
}

function agruparPorCuarto(ubicaciones: UbicacionConConteo[]): [string, UbicacionConConteo[]][] {
  const grupos = new Map<string, UbicacionConConteo[]>();
  for (const ubicacion of ubicaciones) {
    grupos.set(ubicacion.cuarto, [...(grupos.get(ubicacion.cuarto) ?? []), ubicacion]);
  }
  return [...grupos.entries()];
}

interface PropiedadesCaja {
  ubicacionId: number;
  ubicaciones: UbicacionConConteo[];
  alVolver: () => void;
}

function ContenidoCaja({ ubicacionId, ubicaciones, alVolver }: PropiedadesCaja) {
  const consulta = useProductos({ activo: true, ubicacionId });
  const ubicacion = ubicaciones.find(function (item) {
    return item.id === ubicacionId;
  });
  return (
    <div className="flex flex-col gap-3">
      <button
        type="button"
        onClick={alVolver}
        className="self-start text-sm font-medium text-slate-700 underline"
      >
        Volver a las cajas
      </button>
      <h2 className="text-lg font-semibold text-slate-800">
        {ubicacion ? textoUbicacion(ubicacion) : 'Caja'}
      </h2>
      <ListaProductos
        consulta={consulta}
        vacio="Esta caja está vacía"
        etiqueta="Productos de la caja"
      />
    </div>
  );
}

function VistaPorCaja() {
  const { parametros, actualizarParametro } = useFiltrosUrl();
  const cajaAbierta = leerCaja(parametros.get('caja'));
  const consulta = useQuery({ queryKey: clavesInventario.ubicaciones, queryFn: listarUbicaciones });

  if (consulta.isPending) {
    return <Cargando texto="Cargando cajas…" />;
  }
  if (consulta.isError) {
    return (
      <MensajeError
        error={consulta.error}
        alReintentar={function () {
          void consulta.refetch();
        }}
      />
    );
  }
  if (cajaAbierta !== undefined) {
    return (
      <ContenidoCaja
        ubicacionId={cajaAbierta}
        ubicaciones={consulta.data}
        alVolver={function () {
          actualizarParametro('caja', '');
        }}
      />
    );
  }
  if (consulta.data.length === 0) {
    return <EstadoVacio mensaje="Todavía no hay cajas registradas" />;
  }
  return (
    <div className="flex flex-col gap-4">
      {agruparPorCuarto(consulta.data).map(function ([cuarto, cajas]) {
        return (
          <section key={cuarto} aria-label={cuarto} className="flex flex-col gap-2">
            <h2 className="text-lg font-semibold text-slate-800">{cuarto}</h2>
            <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {cajas.map(function (ubicacion) {
                return (
                  <li key={ubicacion.id}>
                    <button
                      type="button"
                      onClick={function () {
                        actualizarParametro('caja', String(ubicacion.id));
                      }}
                      className="flex w-full flex-col items-start rounded-xl bg-white p-4 text-left shadow-sm hover:bg-slate-50"
                    >
                      <span className="text-lg font-semibold text-slate-800">{ubicacion.caja}</span>
                      <span className="text-sm text-slate-500">
                        {ubicacion.productos} {ubicacion.productos === 1 ? 'producto' : 'productos'}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}
    </div>
  );
}

function VistaBuscar() {
  const { busqueda, textoBusqueda, asignarTextoBusqueda } = useFiltrosUrl();
  const consulta = useProductos({ activo: true, busqueda }, busqueda !== '');
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-1">
        <label htmlFor="busqueda-ubicaciones" className={CLASES_ETIQUETA}>
          Buscar producto
        </label>
        <input
          id="busqueda-ubicaciones"
          type="search"
          autoComplete="off"
          placeholder="Nombre o código"
          value={textoBusqueda}
          onChange={function (evento) {
            asignarTextoBusqueda(evento.target.value);
          }}
          className={CLASES_CONTROL}
        />
      </div>
      {busqueda === '' ? (
        <EstadoVacio mensaje="Escribe el nombre o el código de un producto." />
      ) : (
        <ListaProductos
          consulta={consulta}
          vacio="No hay productos que coincidan"
          etiqueta="Resultados de la búsqueda"
        />
      )}
    </div>
  );
}

export function PaginaUbicaciones() {
  const [parametros, asignarParametros] = useSearchParams();
  const sinUbicacion = useProductos(FILTRO_SIN_UBICACION);
  const activa =
    VISTAS.find(function (vista) {
      return vista.id === parametros.get('vista');
    }) ?? VISTAS[0];

  function elegir(id: string) {
    asignarParametros(
      function () {
        return new URLSearchParams({ vista: id });
      },
      { replace: true },
    );
  }

  return (
    <div className="flex max-w-3xl flex-col gap-4">
      <h1 className="text-2xl font-bold text-slate-800">Ubicaciones</h1>
      <div role="tablist" aria-label="Vista" className="flex gap-1 border-b border-slate-200">
        {VISTAS.map(function (vista) {
          const seleccionada = vista.id === activa.id;
          const contador =
            vista.id === 'sin-ubicacion' && sinUbicacion.data
              ? ` (${sinUbicacion.data.length})`
              : '';
          return (
            <button
              key={vista.id}
              id={`vista-${vista.id}`}
              type="button"
              role="tab"
              aria-selected={seleccionada}
              aria-controls={`panel-${vista.id}`}
              tabIndex={seleccionada ? 0 : -1}
              onClick={function () {
                elegir(vista.id);
              }}
              className={
                seleccionada
                  ? '-mb-px border-b-2 border-slate-800 px-3 py-3 text-sm font-semibold text-slate-800'
                  : 'px-3 py-3 text-sm text-slate-600 hover:text-slate-800'
              }
            >
              {vista.etiqueta}
              {contador}
            </button>
          );
        })}
      </div>
      <div role="tabpanel" id={`panel-${activa.id}`} aria-labelledby={`vista-${activa.id}`}>
        {activa.id === 'sin-ubicacion' && <VistaSinUbicacion />}
        {activa.id === 'por-caja' && <VistaPorCaja />}
        {activa.id === 'buscar' && <VistaBuscar />}
      </div>
    </div>
  );
}
