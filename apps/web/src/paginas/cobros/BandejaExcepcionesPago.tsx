import type { ExcepcionPago } from '@almacenity/tipos';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router';
import { clavesFinanzas, listarExcepcionesPago } from '../../api/finanzas';
import { ControlesPaginacion } from '../../componentes/ControlesPaginacion';
import { EstadoVacio } from '../../componentes/EstadoVacio';
import { Etiqueta } from '../../componentes/Etiqueta';
import { MensajeError } from '../../componentes/MensajeError';
import { CLASES_BOTON_SECUNDARIO } from '../../componentes/formulario/estilos';
import { formatearFechaHora } from '../../utilidades/fechas';
import { formatearPesos } from '../../utilidades/formato';
import { DetalleExcepcionPago } from './DetalleExcepcionPago';
import { ETIQUETAS_MEDIO } from './textos';
import {
  describirCustodia,
  describirTotalExcepciones,
  ETIQUETAS_ESTADO_EXCEPCION,
  ETIQUETAS_RESULTADO_EXCEPCION,
  POR_PAGINA_EXCEPCIONES,
} from './textosExcepciones';

const PARAMETRO_PAGINA = 'pagina';

function leerPagina(valor: string | null): number {
  if (valor === null || !/^\d{1,6}$/.test(valor)) {
    return 1;
  }
  const numero = Number(valor);
  return numero > 0 ? numero : 1;
}

function Dato({ etiqueta, valor }: { etiqueta: string; valor: string }) {
  return (
    <>
      <dt className="text-texto-suave">{etiqueta}</dt>
      <dd className="text-right break-words text-texto">{valor}</dd>
    </>
  );
}

function TarjetaExcepcion({ excepcion }: { excepcion: ExcepcionPago }) {
  const [detalleAbierto, asignarDetalleAbierto] = useState(false);
  const abierta = excepcion.estado === 'abierta';
  const idPanel = `detalle-excepcion-${excepcion.id}`;
  return (
    <li
      aria-label={`Excepción del pago de la factura #${excepcion.factura.numero}`}
      className="flex min-w-0 flex-col gap-3 rounded-lg border border-borde bg-superficie p-4"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex min-w-0 flex-col gap-1">
          <h3 className="break-words text-cuerpo-destacado font-semibold text-texto">
            Factura #{excepcion.factura.numero} · Pedido #{excepcion.pedido.numero}
          </h3>
          <span className="break-words text-cuerpo text-texto">{excepcion.cliente.nombre}</span>
        </div>
        <Etiqueta variante={abierta ? 'advertencia' : 'neutra'}>
          {abierta || !excepcion.resultado
            ? ETIQUETAS_ESTADO_EXCEPCION[excepcion.estado]
            : `${ETIQUETAS_ESTADO_EXCEPCION[excepcion.estado]}: ${ETIQUETAS_RESULTADO_EXCEPCION[excepcion.resultado]}`}
        </Etiqueta>
      </div>
      <div className="flex items-baseline justify-between gap-3 rounded-md bg-fondo px-3 py-2">
        <span className="text-cuerpo text-texto">{ETIQUETAS_MEDIO[excepcion.pago.medio]}</span>
        <span className="text-precio font-bold text-texto tabular-nums">
          {formatearPesos(excepcion.pago.monto)}
        </span>
      </div>
      <dl className="grid grid-cols-2 gap-x-3 gap-y-1 text-cuerpo-pequeno">
        <Dato etiqueta="Recibido por" valor={excepcion.pago.recibidoPor.nombre} />
        <Dato etiqueta="Custodia" valor={describirCustodia(excepcion)} />
        <Dato etiqueta="Abierta" valor={formatearFechaHora(excepcion.abiertaEn)} />
      </dl>
      <button
        type="button"
        aria-expanded={detalleAbierto}
        aria-controls={detalleAbierto ? idPanel : undefined}
        aria-label={`${detalleAbierto ? 'Ocultar' : 'Ver'} detalle de la excepción #${excepcion.id}`}
        onClick={function () {
          asignarDetalleAbierto(!detalleAbierto);
        }}
        className={`${CLASES_BOTON_SECUNDARIO} mt-auto w-full`}
      >
        {detalleAbierto ? 'Ocultar detalle' : 'Ver detalle'}
      </button>
      {detalleAbierto && <DetalleExcepcionPago id={excepcion.id} idPanel={idPanel} />}
    </li>
  );
}

export function BandejaExcepcionesPago() {
  const [parametros, asignarParametros] = useSearchParams();
  const pagina = leerPagina(parametros.get(PARAMETRO_PAGINA));
  const filtro = { pagina, porPagina: POR_PAGINA_EXCEPCIONES };
  const consulta = useQuery({
    queryKey: clavesFinanzas.listaExcepcionesPago(filtro),
    queryFn: function () {
      return listarExcepcionesPago(filtro);
    },
    placeholderData: keepPreviousData,
  });
  const datos = consulta.data;
  const totalPaginas = datos?.totalPaginas ?? 0;
  const paginaFuera =
    datos !== undefined && !consulta.isPlaceholderData && pagina > Math.max(totalPaginas, 1);

  useEffect(
    function () {
      if (paginaFuera) {
        asignarParametros(
          function (anteriores) {
            const siguientes = new URLSearchParams(anteriores);
            if (totalPaginas > 1) {
              siguientes.set(PARAMETRO_PAGINA, String(totalPaginas));
            } else {
              siguientes.delete(PARAMETRO_PAGINA);
            }
            return siguientes;
          },
          { replace: true },
        );
      }
    },
    [paginaFuera, totalPaginas, asignarParametros],
  );

  function irAPagina(siguiente: number) {
    asignarParametros(function (anteriores) {
      const siguientes = new URLSearchParams(anteriores);
      if (siguiente > 1) {
        siguientes.set(PARAMETRO_PAGINA, String(siguiente));
      } else {
        siguientes.delete(PARAMETRO_PAGINA);
      }
      return siguientes;
    });
  }

  const excepciones = (datos?.excepciones ?? []).slice(0, POR_PAGINA_EXCEPCIONES);

  let contenido;
  if (
    consulta.isPending ||
    (excepciones.length === 0 && (paginaFuera || consulta.isPlaceholderData))
  ) {
    contenido = (
      <p role="status" className="py-8 text-center text-cuerpo text-texto-suave">
        Cargando excepciones de pagos…
      </p>
    );
  } else if (consulta.isError && excepciones.length === 0) {
    contenido = (
      <MensajeError
        error={consulta.error}
        alReintentar={function () {
          void consulta.refetch();
        }}
      />
    );
  } else if (excepciones.length === 0) {
    contenido = <EstadoVacio mensaje="No hay excepciones de pagos" />;
  } else {
    contenido = (
      <>
        <p className="text-cuerpo-pequeno text-texto-suave">
          {describirTotalExcepciones(datos?.total ?? 0)}
        </p>
        {consulta.isError && (
          <MensajeError
            error={consulta.error}
            alReintentar={function () {
              void consulta.refetch();
            }}
          />
        )}
        <ul
          aria-label="Excepciones de pagos"
          aria-busy={consulta.isFetching}
          className="grid items-start gap-3 @3xl:grid-cols-2 @6xl:grid-cols-3"
        >
          {excepciones.map(function (excepcion) {
            return <TarjetaExcepcion key={excepcion.id} excepcion={excepcion} />;
          })}
        </ul>
        {totalPaginas > 1 && (
          <ControlesPaginacion
            etiqueta="Páginas de excepciones de pagos"
            pagina={Math.min(pagina, totalPaginas)}
            total={totalPaginas}
            alCambiar={irAPagina}
          />
        )}
      </>
    );
  }

  return (
    <section
      aria-labelledby="titulo-excepciones-pago"
      className="@container flex min-w-0 flex-col gap-4"
    >
      <div className="flex flex-col gap-1">
        <h2 id="titulo-excepciones-pago" className="text-subtitulo font-semibold text-texto">
          Excepciones de pagos
        </h2>
        <p className="text-cuerpo-pequeno text-texto-suave">
          Pagos de facturas anuladas que requieren revisión: dónde está el dinero y cómo se
          resolvió.
        </p>
      </div>
      {contenido}
    </section>
  );
}
