import type { ResumenCuadre } from '@almacenity/tipos';
import { useInfiniteQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { clavesFinanzas, listarCuadres } from '../../api/finanzas';
import { EstadoVacio } from '../../componentes/EstadoVacio';
import { CLASES_BOTON_SECUNDARIO } from '../../componentes/formulario/estilos';
import { MensajeError } from '../../componentes/MensajeError';
import { formatearFechaHora } from '../../utilidades/fechas';
import { formatearPesos } from '../../utilidades/formato';
import { DetalleCuadre } from './DetalleCuadre';
import { describirDiferencia } from './textos';

function describirTotal(total: number): string {
  return total === 1 ? '1 cuadre' : `${total} cuadres`;
}

function capitalizar(texto: string): string {
  return texto.charAt(0).toUpperCase() + texto.slice(1);
}

function Dato({ etiqueta, valor }: { etiqueta: string; valor: string }) {
  return (
    <>
      <dt className="text-texto-suave">{etiqueta}</dt>
      <dd className="text-right break-words text-texto tabular-nums">{valor}</dd>
    </>
  );
}

function TarjetaCuadre({ cuadre }: { cuadre: ResumenCuadre }) {
  const [abierto, asignarAbierto] = useState(false);
  const idPanel = `detalle-cuadre-${cuadre.id}`;
  return (
    <li
      aria-label={`Cuadre #${cuadre.id}`}
      className="flex flex-col gap-3 rounded-lg border border-borde bg-superficie p-4"
    >
      <div className="flex flex-col gap-1">
        <h3 className="break-words text-cuerpo-destacado font-semibold text-texto">
          {cuadre.repartidor.nombre}
        </h3>
        <span className="text-cuerpo-pequeno text-texto-suave">
          {formatearFechaHora(cuadre.fecha)}
        </span>
      </div>
      <dl className="grid grid-cols-2 gap-x-3 gap-y-1 text-cuerpo-pequeno">
        <Dato etiqueta="Recibió" valor={cuadre.recibidoPor.nombre} />
        <Dato etiqueta="Monto esperado" valor={formatearPesos(cuadre.montoEsperado)} />
        <Dato etiqueta="Monto entregado" valor={formatearPesos(cuadre.montoEntregado)} />
        <Dato etiqueta="Diferencia" valor={capitalizar(describirDiferencia(cuadre.diferencia))} />
        <Dato etiqueta="Pagos" valor={String(cuadre.cantidadPagos)} />
      </dl>
      <button
        type="button"
        aria-expanded={abierto}
        aria-controls={abierto ? idPanel : undefined}
        aria-label={`${abierto ? 'Ocultar' : 'Ver'} detalle del cuadre #${cuadre.id}`}
        onClick={function () {
          asignarAbierto(!abierto);
        }}
        className={`${CLASES_BOTON_SECUNDARIO} w-full`}
      >
        {abierto ? 'Ocultar detalle' : 'Ver detalle'}
      </button>
      {abierto && <DetalleCuadre id={cuadre.id} idPanel={idPanel} />}
    </li>
  );
}

export function BandejaHistorialCuadres() {
  const consulta = useInfiniteQuery({
    queryKey: clavesFinanzas.listaCuadres({}),
    queryFn: function ({ pageParam }) {
      return listarCuadres({ pagina: pageParam });
    },
    initialPageParam: 1,
    getNextPageParam: function (ultima) {
      return ultima.pagina < ultima.totalPaginas ? ultima.pagina + 1 : undefined;
    },
  });

  const paginas = consulta.data?.pages ?? [];
  const cuadres = paginas.flatMap(function (pagina) {
    return pagina.cuadres;
  });

  let contenido;
  if (consulta.isPending) {
    contenido = (
      <p role="status" className="py-8 text-center text-cuerpo text-texto-suave">
        Cargando historial de cuadres…
      </p>
    );
  } else if (consulta.isError && cuadres.length === 0) {
    contenido = (
      <MensajeError
        error={consulta.error}
        alReintentar={function () {
          void consulta.refetch();
        }}
      />
    );
  } else if (cuadres.length === 0) {
    contenido = <EstadoVacio mensaje="Todavía no hay cuadres registrados" />;
  } else {
    contenido = (
      <>
        <p className="text-cuerpo-pequeno text-texto-suave">{describirTotal(paginas[0].total)}</p>
        <ul aria-label="Historial de cuadres" className="flex flex-col gap-3">
          {cuadres.map(function (cuadre) {
            return <TarjetaCuadre key={cuadre.id} cuadre={cuadre} />;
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
            <button
              type="button"
              disabled={consulta.isFetchingNextPage}
              onClick={function () {
                void consulta.fetchNextPage();
              }}
              className={`${CLASES_BOTON_SECUNDARIO} w-full sm:w-auto sm:self-center`}
            >
              {consulta.isFetchingNextPage ? 'Cargando…' : 'Cargar más'}
            </button>
          )
        )}
      </>
    );
  }

  return (
    <section aria-labelledby="titulo-historial-cuadres" className="flex flex-col gap-4">
      <h2 id="titulo-historial-cuadres" className="text-subtitulo font-semibold text-texto">
        Historial de cuadres
      </h2>
      {contenido}
    </section>
  );
}
