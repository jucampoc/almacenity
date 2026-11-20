import type { FiltroCuadres, ResumenCuadre } from '@almacenity/tipos';
import { useInfiniteQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { clavesFinanzas, listarCuadres } from '../../api/finanzas';
import { EstadoVacio } from '../../componentes/EstadoVacio';
import {
  CLASES_BOTON_SECUNDARIO,
  CLASES_CONTROL,
  CLASES_ETIQUETA,
} from '../../componentes/formulario/estilos';
import { MensajeError } from '../../componentes/MensajeError';
import { formatearFechaHora } from '../../utilidades/fechas';
import { formatearPesos } from '../../utilidades/formato';
import { useFiltrosUrl } from '../../utilidades/useFiltrosUrl';
import { DetalleCuadre } from './DetalleCuadre';
import { SelectorRepartidorCuadres } from './SelectorRepartidorCuadres';
import { describirDiferencia } from './textos';

const PATRON_FECHA = /^\d{4}-\d{2}-\d{2}$/;
const PARAMETRO_DESDE = 'desde';
const PARAMETRO_HASTA = 'hasta';
const PARAMETRO_REPARTIDOR = 'repartidorId';
const PATRON_ID = /^[1-9]\d*$/;
const MAXIMO_ID = 2147483647;
const MENSAJE_RANGO_INVALIDO = 'La fecha desde no puede ser posterior a la fecha hasta';

type FiltroHistorial = Pick<FiltroCuadres, 'repartidorId' | 'desde' | 'hasta'>;

function leerRepartidorId(valor: string | null): number | undefined {
  if (!valor || !PATRON_ID.test(valor)) {
    return undefined;
  }
  const id = Number(valor);
  return id <= MAXIMO_ID ? id : undefined;
}

function mismoFiltro(a: FiltroHistorial, b: FiltroHistorial): boolean {
  return a.repartidorId === b.repartidorId && a.desde === b.desde && a.hasta === b.hasta;
}

function leerFecha(valor: string | null): string | undefined {
  if (!valor || !PATRON_FECHA.test(valor)) {
    return undefined;
  }
  const instante = new Date(`${valor}T00:00:00.000Z`);
  return !Number.isNaN(instante.getTime()) && instante.toISOString().startsWith(valor)
    ? valor
    : undefined;
}

function filtroDefinido(filtro: FiltroHistorial): FiltroHistorial {
  return {
    ...(filtro.repartidorId === undefined ? {} : { repartidorId: filtro.repartidorId }),
    ...(filtro.desde === undefined ? {} : { desde: filtro.desde }),
    ...(filtro.hasta === undefined ? {} : { hasta: filtro.hasta }),
  };
}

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
        <span className="text-cuerpo-pequeno text-texto-suave">Persona responsable</span>
        <h3 className="break-words text-cuerpo-destacado font-semibold text-texto">
          {cuadre.repartidor.nombre}
        </h3>
        <span className="text-cuerpo-pequeno text-texto-suave">
          {formatearFechaHora(cuadre.fecha)}
        </span>
      </div>
      <dl className="grid grid-cols-2 gap-x-3 gap-y-1 text-cuerpo-pequeno">
        <Dato etiqueta="Registró el cuadre" valor={cuadre.recibidoPor.nombre} />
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
  const clienteConsultas = useQueryClient();
  const { parametros, actualizarParametro } = useFiltrosUrl();
  const filtro = filtroDefinido({
    repartidorId: leerRepartidorId(parametros.get(PARAMETRO_REPARTIDOR)),
    desde: leerFecha(parametros.get(PARAMETRO_DESDE)),
    hasta: leerFecha(parametros.get(PARAMETRO_HASTA)),
  });
  const rangoInvalido =
    filtro.desde !== undefined && filtro.hasta !== undefined && filtro.desde > filtro.hasta;
  const conFiltros =
    filtro.repartidorId !== undefined || filtro.desde !== undefined || filtro.hasta !== undefined;

  const consulta = useInfiniteQuery({
    queryKey: clavesFinanzas.listaCuadres(filtro),
    queryFn: function ({ pageParam }) {
      return listarCuadres({ ...filtro, pagina: pageParam });
    },
    enabled: !rangoInvalido,
    initialPageParam: 1,
    getNextPageParam: function (ultima) {
      return ultima.pagina < ultima.totalPaginas ? ultima.pagina + 1 : undefined;
    },
  });

  const paginas = consulta.data?.pages ?? [];
  const cuadres = paginas.flatMap(function (pagina) {
    return pagina.cuadres;
  });

  function reiniciar(siguiente: FiltroHistorial) {
    if (!mismoFiltro(siguiente, filtro)) {
      clienteConsultas.removeQueries({
        queryKey: clavesFinanzas.listaCuadres(siguiente),
        exact: true,
      });
    }
  }

  function cambiarFecha(parametro: typeof PARAMETRO_DESDE | typeof PARAMETRO_HASTA, valor: string) {
    const fecha = leerFecha(valor);
    reiniciar(filtroDefinido({ ...filtro, [parametro]: fecha }));
    actualizarParametro(parametro, fecha ?? '');
  }

  function cambiarRepartidor(repartidorId: number | undefined) {
    reiniciar(filtroDefinido({ ...filtro, repartidorId }));
    actualizarParametro(
      PARAMETRO_REPARTIDOR,
      repartidorId === undefined ? '' : String(repartidorId),
    );
  }

  let contenido;
  if (rangoInvalido) {
    contenido = null;
  } else if (consulta.isPending) {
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
    contenido = (
      <EstadoVacio
        mensaje={
          conFiltros ? 'No hay cuadres con estos filtros' : 'Todavía no hay cuadres registrados'
        }
      />
    );
  } else {
    contenido = (
      <>
        <p className="text-cuerpo-pequeno text-texto-suave">{describirTotal(paginas[0].total)}</p>
        <ul
          aria-label="Historial de cuadres"
          className="grid items-start gap-3 @3xl:grid-cols-2 @6xl:grid-cols-3"
        >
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
    <section
      aria-labelledby="titulo-historial-cuadres"
      className="@container flex min-w-0 flex-col gap-4"
    >
      <h2 id="titulo-historial-cuadres" className="text-subtitulo font-semibold text-texto">
        Historial de cuadres
      </h2>
      <div
        role="group"
        aria-label="Filtros del historial"
        className="flex flex-col gap-3 @3xl:flex-row @3xl:items-start"
      >
        <div className="min-w-0 @3xl:flex-1">
          <SelectorRepartidorCuadres
            repartidorId={filtro.repartidorId}
            alCambiar={cambiarRepartidor}
          />
        </div>
        <div className="grid min-w-0 grid-cols-2 gap-3 sm:max-w-md @3xl:flex-1">
          <div className="flex min-w-0 flex-col gap-1">
            <label htmlFor="cuadres-desde" className={CLASES_ETIQUETA}>
              Desde
            </label>
            <input
              id="cuadres-desde"
              type="date"
              value={filtro.desde ?? ''}
              aria-invalid={rangoInvalido ? true : undefined}
              aria-describedby={rangoInvalido ? 'cuadres-rango-error' : undefined}
              onChange={function (evento) {
                cambiarFecha(PARAMETRO_DESDE, evento.target.value);
              }}
              className={CLASES_CONTROL}
            />
          </div>
          <div className="flex min-w-0 flex-col gap-1">
            <label htmlFor="cuadres-hasta" className={CLASES_ETIQUETA}>
              Hasta
            </label>
            <input
              id="cuadres-hasta"
              type="date"
              value={filtro.hasta ?? ''}
              aria-invalid={rangoInvalido ? true : undefined}
              aria-describedby={rangoInvalido ? 'cuadres-rango-error' : undefined}
              onChange={function (evento) {
                cambiarFecha(PARAMETRO_HASTA, evento.target.value);
              }}
              className={CLASES_CONTROL}
            />
          </div>
          {rangoInvalido && (
            <p
              id="cuadres-rango-error"
              role="alert"
              className="col-span-2 text-cuerpo-pequeno text-error-texto"
            >
              {MENSAJE_RANGO_INVALIDO}
            </p>
          )}
        </div>
      </div>
      {contenido}
    </section>
  );
}
