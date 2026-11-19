import { ArrowLeft } from 'lucide-react';
import { useQuery, type UseQueryResult } from '@tanstack/react-query';
import { useState } from 'react';
import { useSearchParams } from 'react-router';
import type { FiltroProductos, ProductoResumen, UbicacionConConteo } from '@almacenity/tipos';
import { clavesInventario, listarProductos, listarUbicaciones } from '../../api/inventario';
import { AvisoExito } from '../../componentes/AvisoExito';
import { ControlesPaginacion } from '../../componentes/ControlesPaginacion';
import { EstadoVacio } from '../../componentes/EstadoVacio';
import { Etiqueta } from '../../componentes/Etiqueta';
import { MensajeError } from '../../componentes/MensajeError';
import { MiniaturaProducto } from '../../componentes/MiniaturaProducto';
import {
  CLASES_BOTON_PRINCIPAL,
  CLASES_BOTON_TEXTO,
  CLASES_CONTROL,
  CLASES_ETIQUETA,
} from '../../componentes/formulario/estilos';
import { useTienePermiso } from '../../sesion/useTienePermiso';
import { useFiltrosUrl } from '../../utilidades/useFiltrosUrl';
import { AdministrarUbicaciones } from './AdministrarUbicaciones';
import { AsignarUbicacion } from './AsignarUbicacion';
import { textoUbicacion } from './sugerencias';
import { TAMANO_ICONO } from '../../componentes/iconos';

const FILTRO_SIN_UBICACION: FiltroProductos = { activo: true, sinUbicacion: true };
const TARJETAS_POR_PAGINA = 9;

const VISTAS = [
  { id: 'sin-ubicacion', etiqueta: 'Sin ubicación' },
  { id: 'por-caja', etiqueta: 'Por caja' },
  { id: 'buscar', etiqueta: 'Buscar' },
];
const VISTA_ADMINISTRAR = { id: 'administrar', etiqueta: 'Administrar' };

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
    <p role="status" className="text-texto-suave">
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
  enCuadricula: boolean;
}

function TarjetaProducto({ producto, aviso, alTerminar, enCuadricula }: PropiedadesTarjeta) {
  const [abierto, asignarAbierto] = useState(false);
  const puedeAsignar = useTienePermiso('ubicaciones.gestionar');
  return (
    <li
      aria-label={producto.nombre}
      className={`flex flex-col gap-3 rounded-lg bg-superficie p-3 border border-borde${
        enCuadricula ? ' h-full min-w-0' : ''
      }`}
    >
      <div className="flex items-center gap-3">
        <MiniaturaProducto foto={producto.fotoPrincipal} nombre={producto.nombre} tamano="grande" />
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <span className="text-cuerpo-destacado font-semibold text-texto">{producto.nombre}</span>
          <span className="text-cuerpo-pequeno text-texto-suave">{producto.codigo}</span>
          {producto.ubicacion ? (
            <span className="text-cuerpo-pequeno text-texto">
              {textoUbicacion(producto.ubicacion)}
            </span>
          ) : (
            <span>
              <Etiqueta variante="advertencia">Sin ubicación</Etiqueta>
            </span>
          )}
        </div>
      </div>
      {aviso && <AvisoExito mensaje={aviso} />}
      <div className={enCuadricula ? 'mt-auto' : 'contents'}>
        {!puedeAsignar ? null : abierto ? (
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
            className={`${CLASES_BOTON_PRINCIPAL} w-full py-3 text-cuerpo-destacado`}
          >
            {producto.ubicacion ? 'Cambiar ubicación' : 'Asignar ubicación'}
          </button>
        )}
      </div>
    </li>
  );
}

interface PropiedadesLista {
  consulta: UseQueryResult<ProductoResumen[]>;
  vacio: string;
  etiqueta: string;
  paginada?: boolean;
}

function ListaProductos({ consulta, vacio, etiqueta, paginada = false }: PropiedadesLista) {
  const [aviso, asignarAviso] = useState<Aviso | null>(null);
  const [paginaPedida, asignarPagina] = useState(1);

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
  const totalPaginas = paginada ? Math.ceil(productos.length / TARJETAS_POR_PAGINA) : 1;
  const pagina = Math.max(1, Math.min(paginaPedida, totalPaginas));
  const visibles = paginada
    ? productos.slice((pagina - 1) * TARJETAS_POR_PAGINA, pagina * TARJETAS_POR_PAGINA)
    : productos;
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
        <ul
          aria-label={etiqueta}
          className={
            paginada
              ? 'grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3'
              : 'flex flex-col gap-3'
          }
        >
          {visibles.map(function (producto) {
            return (
              <TarjetaProducto
                key={producto.id}
                producto={producto}
                aviso={aviso && aviso.productoId === producto.id ? aviso.mensaje : null}
                alTerminar={asignarAviso}
                enCuadricula={paginada}
              />
            );
          })}
        </ul>
      )}
      {totalPaginas > 1 && (
        <ControlesPaginacion
          etiqueta={`Páginas de ${etiqueta.toLowerCase()}`}
          pagina={pagina}
          total={totalPaginas}
          alCambiar={asignarPagina}
        />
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
      paginada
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
      <button type="button" onClick={alVolver} className={`${CLASES_BOTON_TEXTO} -ml-2 self-start`}>
        <ArrowLeft size={TAMANO_ICONO.control} aria-hidden="true" />
        Volver a las cajas
      </button>
      <h2 className="text-cuerpo-destacado font-semibold text-texto">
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
            <h2 className="text-cuerpo-destacado font-semibold text-texto">{cuarto}</h2>
            <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {cajas.map(function (ubicacion) {
                return (
                  <li key={ubicacion.id}>
                    <button
                      type="button"
                      onClick={function () {
                        actualizarParametro('caja', String(ubicacion.id));
                      }}
                      className="flex w-full flex-col items-start rounded-lg bg-superficie p-4 text-left border border-borde hover:bg-fondo"
                    >
                      <span className="text-cuerpo-destacado font-semibold text-texto">
                        {ubicacion.caja}
                      </span>
                      <span className="text-cuerpo-pequeno text-texto-suave">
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
  const puedeAdministrar = useTienePermiso('ubicaciones.administrar');
  const vistas = puedeAdministrar ? [...VISTAS, VISTA_ADMINISTRAR] : VISTAS;
  const activa =
    vistas.find(function (vista) {
      return vista.id === parametros.get('vista');
    }) ?? vistas[0];

  function elegir(id: string) {
    asignarParametros(
      function () {
        return new URLSearchParams({ vista: id });
      },
      { replace: true },
    );
  }

  return (
    <div className={`flex flex-col gap-4${activa.id === 'sin-ubicacion' ? '' : ' max-w-3xl'}`}>
      <h1 className="text-titulo font-bold text-texto">Ubicaciones</h1>
      <div role="tablist" aria-label="Vista" className="flex gap-1 border-b border-borde">
        {vistas.map(function (vista) {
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
                  ? '-mb-px border-b-2 border-primario px-3 py-3 text-cuerpo-pequeno font-semibold text-texto'
                  : 'px-3 py-3 text-cuerpo-pequeno text-texto-suave hover:text-texto'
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
        {activa.id === 'administrar' && <AdministrarUbicaciones />}
      </div>
    </div>
  );
}
