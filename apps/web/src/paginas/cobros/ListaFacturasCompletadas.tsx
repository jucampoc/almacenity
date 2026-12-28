import { Heading } from '@astryxdesign/core/Heading';
import type { FacturaCompletada } from '@almacenity/tipos';
import { useInfiniteQuery } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { Boton } from '../../componentes/formulario/Boton';
import { clavesFinanzas, listarFacturasCompletadas } from '../../api/finanzas';
import { EstadoVacio } from '../../componentes/EstadoVacio';
import { MensajeError } from '../../componentes/MensajeError';
import { formatearFecha } from '../../utilidades/fechas';
import { formatearPesos } from '../../utilidades/formato';
import { AreaResumen, ResumenFacturasCompletadas } from './ResumenFacturasPorCobrar';

function describirTotal(total: number): string {
  return total === 1 ? '1 factura completada' : `${total} facturas completadas`;
}

function TarjetaCompletada({ factura }: { factura: FacturaCompletada }) {
  return (
    <li
      aria-label={`Factura #${factura.numero}`}
      className="flex min-w-0 flex-col gap-2 rounded-lg border border-borde bg-superficie p-4"
    >
      <div className="flex flex-col gap-1">
        <Heading level={3} className="text-cuerpo-pequeno font-semibold text-texto-suave">
          Factura #{factura.numero}
        </Heading>
        <p className="break-words text-cuerpo-destacado font-semibold text-texto">
          {factura.cliente.nombre}
        </p>
      </div>
      <dl className="grid grid-cols-2 gap-x-3 gap-y-1 text-cuerpo-pequeno">
        <dt className="text-texto-suave">Pedido</dt>
        <dd className="text-right text-texto">Pedido #{factura.pedido.numero}</dd>
        <dt className="text-texto-suave">Fecha</dt>
        <dd className="text-right text-texto">{formatearFecha(factura.fecha)}</dd>
        <dt className="text-texto-suave">Total</dt>
        <dd className="text-right break-words text-texto tabular-nums">
          {formatearPesos(factura.total)}
        </dd>
        <dt className="text-texto-suave">Abonado</dt>
        <dd className="text-right break-words font-semibold text-exito-texto tabular-nums">
          {formatearPesos(factura.totalAbonado)}
        </dd>
      </dl>
    </li>
  );
}

interface PropiedadesListaFacturasCompletadas {
  busqueda: string;
  alLimpiarBusqueda: () => void;
  buscador: ReactNode;
}

export function ListaFacturasCompletadas({
  busqueda,
  alLimpiarBusqueda,
  buscador,
}: PropiedadesListaFacturasCompletadas) {
  const consulta = useInfiniteQuery({
    queryKey: clavesFinanzas.listaFacturasCompletadas({ busqueda }),
    queryFn: function ({ pageParam }) {
      return listarFacturasCompletadas(
        busqueda ? { pagina: pageParam, busqueda } : { pagina: pageParam },
      );
    },
    initialPageParam: 1,
    getNextPageParam: function (ultima) {
      return ultima.pagina < ultima.totalPaginas ? ultima.pagina + 1 : undefined;
    },
  });

  const paginas = consulta.data?.pages ?? [];
  const facturas = paginas.flatMap(function (pagina) {
    return pagina.facturas;
  });

  let contenido;
  if (consulta.isPending) {
    contenido = (
      <p role="status" className="py-8 text-center text-cuerpo text-texto-suave">
        Cargando facturas completadas…
      </p>
    );
  } else if (consulta.isError && facturas.length === 0) {
    contenido = (
      <MensajeError
        error={consulta.error}
        alReintentar={function () {
          void consulta.refetch();
        }}
      />
    );
  } else if (facturas.length === 0 && busqueda) {
    contenido = (
      <EstadoVacio
        mensaje={`Ninguna factura completada coincide con “${busqueda}”`}
        accion={
          <Boton onClick={alLimpiarBusqueda} variante="secundario">
            Limpiar búsqueda
          </Boton>
        }
      />
    );
  } else if (facturas.length === 0) {
    contenido = <EstadoVacio mensaje="Aún no hay facturas completadas" />;
  } else {
    contenido = (
      <>
        <p className="text-cuerpo-pequeno text-texto-suave">{describirTotal(paginas[0].total)}</p>
        <ul
          aria-label="Facturas completadas"
          className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,16rem),1fr))] gap-3"
        >
          {facturas.map(function (factura) {
            return <TarjetaCompletada key={factura.numero} factura={factura} />;
          })}
        </ul>
        {consulta.isFetchNextPageError ? (
          <MensajeError
            error={consulta.error}
            alReintentar={function () {
              void consulta.fetchNextPage();
            }}
          />
        ) : (
          consulta.hasNextPage && (
            <Boton
              disabled={consulta.isFetchingNextPage}
              onClick={function () {
                void consulta.fetchNextPage();
              }}
              variante="secundario"
              className="w-full sm:w-auto sm:self-center"
            >
              {consulta.isFetchingNextPage ? 'Cargando…' : 'Cargar más'}
            </Boton>
          )
        )}
      </>
    );
  }

  const ultimaPagina = paginas.length > 0 ? paginas[paginas.length - 1] : null;
  return (
    <div className="flex flex-col gap-3">
      <AreaResumen
        metricas={
          !consulta.isPending && ultimaPagina ? (
            <ResumenFacturasCompletadas pagina={ultimaPagina} />
          ) : null
        }
        buscador={buscador}
      />
      {contenido}
    </div>
  );
}
