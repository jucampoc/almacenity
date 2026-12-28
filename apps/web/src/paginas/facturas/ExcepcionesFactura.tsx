import { Heading } from '@astryxdesign/core/Heading';
import type {
  DetalleFacturaInterna,
  EventoExcepcionPago,
  PagoDeFactura,
  ReembolsoPago,
  ResumenExcepcionPago,
} from '@almacenity/tipos';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { clavesFinanzas, obtenerExcepcionPago } from '../../api/finanzas';
import { AvisoExito } from '../../componentes/AvisoExito';
import { Etiqueta } from '../../componentes/Etiqueta';
import { MensajeError } from '../../componentes/MensajeError';
import { useTienePermiso } from '../../sesion/useTienePermiso';
import { formatearFechaHora } from '../../utilidades/fechas';
import { formatearPesos } from '../../utilidades/formato';
import { EtiquetaEstadoPago } from '../cobros/HistorialPagos';
import { ETIQUETAS_MEDIO } from '../cobros/textos';
import { AccionExcepcion } from './AccionExcepcion';
import {
  describirCustodia,
  ETIQUETAS_ESTADO_EXCEPCION,
  ETIQUETAS_EVENTO_EXCEPCION,
  ETIQUETAS_RESULTADO_EXCEPCION,
} from './textosExcepciones';

const CLASES_SECCION = 'flex flex-col gap-3 rounded-lg border border-borde bg-superficie p-4';

type PagoConExcepcion = PagoDeFactura & { excepcion: ResumenExcepcionPago };

function Dato({ etiqueta, valor }: { etiqueta: string; valor: string }) {
  return (
    <>
      <dt className="text-texto-suave">{etiqueta}</dt>
      <dd className="break-words text-texto">{valor}</dd>
    </>
  );
}

function EstadoExcepcion({ excepcion }: { excepcion: ResumenExcepcionPago }) {
  return (
    <Etiqueta variante={excepcion.estado === 'abierta' ? 'advertencia' : 'neutra'}>
      {excepcion.estado === 'cerrada' && excepcion.resultado
        ? `${ETIQUETAS_ESTADO_EXCEPCION.cerrada}: ${ETIQUETAS_RESULTADO_EXCEPCION[excepcion.resultado]}`
        : ETIQUETAS_ESTADO_EXCEPCION[excepcion.estado]}
    </Etiqueta>
  );
}

function EventoDeExcepcion({ evento }: { evento: EventoExcepcionPago }) {
  return (
    <li className="flex flex-col gap-1 border-t border-borde pt-2 first:border-t-0 first:pt-0">
      <span className="font-semibold text-texto">{ETIQUETAS_EVENTO_EXCEPCION[evento.tipo]}</span>
      <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 text-cuerpo-pequeno">
        <Dato etiqueta="Fecha del hecho" valor={formatearFechaHora(evento.fechaHecho)} />
        <Dato
          etiqueta="Registró"
          valor={evento.registradoPor ? evento.registradoPor.nombre : 'Carga del historial'}
        />
        {evento.entregadoPor && <Dato etiqueta="Entregó" valor={evento.entregadoPor.nombre} />}
        {evento.recibidoPor && <Dato etiqueta="Recibió" valor={evento.recibidoPor.nombre} />}
        {evento.custodiaResultante && (
          <Dato
            etiqueta="Dinero"
            valor={describirCustodia({
              custodia: evento.custodiaResultante,
              custodio: evento.custodioResultante,
            })}
          />
        )}
        {evento.nota && <Dato etiqueta="Nota" valor={evento.nota} />}
        {evento.referencia && <Dato etiqueta="Referencia" valor={evento.referencia} />}
      </dl>
    </li>
  );
}

function DatosReembolso({ reembolso }: { reembolso: ReembolsoPago }) {
  return (
    <section aria-label="Reembolso" className="flex flex-col gap-2 rounded-md bg-fondo p-3">
      <Heading level={4} className="font-semibold">
        Reembolso
      </Heading>
      <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 text-cuerpo-pequeno">
        <Dato etiqueta="Monto" valor={formatearPesos(reembolso.monto)} />
        <Dato etiqueta="Medio" valor={ETIQUETAS_MEDIO[reembolso.medioSalida]} />
        <Dato etiqueta="Fecha" valor={formatearFechaHora(reembolso.fechaDevolucion)} />
        <Dato etiqueta="Entregó el dinero" valor={reembolso.entregadoPor.nombre} />
        {reembolso.referencia && <Dato etiqueta="Referencia" valor={reembolso.referencia} />}
      </dl>
    </section>
  );
}

function DetalleResoluble({
  pago,
  numeroFactura,
}: {
  pago: PagoConExcepcion;
  numeroFactura: number;
}) {
  const [exito, asignarExito] = useState('');
  const consulta = useQuery({
    queryKey: clavesFinanzas.excepcionPago(pago.excepcion.id),
    queryFn: function () {
      return obtenerExcepcionPago(pago.excepcion.id);
    },
  });

  if (consulta.isPending) {
    return (
      <p role="status" className="text-cuerpo-pequeno text-texto-suave">
        Cargando la excepción…
      </p>
    );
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
  const detalle = consulta.data;
  return (
    <div className="grid gap-4 @3xl:grid-cols-2 @3xl:items-start">
      <div className="flex min-w-0 flex-col gap-3">
        <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 text-cuerpo-pequeno">
          <Dato etiqueta="Dinero" valor={describirCustodia(detalle)} />
          <Dato etiqueta="Abierta" valor={formatearFechaHora(detalle.abiertaEn)} />
        </dl>
        <ol aria-label={`Historial de la excepción #${detalle.id}`} className="flex flex-col gap-2">
          {detalle.eventos.map(function (evento) {
            return <EventoDeExcepcion key={evento.id} evento={evento} />;
          })}
        </ol>
        {detalle.reembolso && <DatosReembolso reembolso={detalle.reembolso} />}
      </div>
      <div className="flex min-w-0 flex-col gap-3">
        {exito && <AvisoExito mensaje={exito} />}
        <AccionExcepcion
          detalle={detalle}
          numeroFactura={numeroFactura}
          alCompletar={asignarExito}
        />
      </div>
    </div>
  );
}

function PagoAnulado({
  pago,
  numeroFactura,
  puedeResolver,
}: {
  pago: PagoConExcepcion;
  numeroFactura: number;
  puedeResolver: boolean;
}) {
  return (
    <li
      aria-label={`Pago #${pago.id} de ${formatearPesos(pago.monto)}`}
      className="@container flex flex-col gap-3 rounded-md border border-borde p-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-cuerpo-destacado font-semibold text-texto tabular-nums">
          {formatearPesos(pago.monto)}
        </span>
        <div className="flex flex-wrap gap-2">
          <EtiquetaEstadoPago estado={pago.estado} />
          <EstadoExcepcion excepcion={pago.excepcion} />
        </div>
      </div>
      <p className="text-cuerpo-pequeno text-texto-suave">
        Pago #{pago.id} · {ETIQUETAS_MEDIO[pago.medio]} · {formatearFechaHora(pago.fecha)} ·
        Recibido por <span className="text-texto">{pago.recibidoPor.nombre}</span>
      </p>
      {puedeResolver ? (
        <DetalleResoluble pago={pago} numeroFactura={numeroFactura} />
      ) : (
        <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 text-cuerpo-pequeno">
          <Dato
            etiqueta="Dinero"
            valor={describirCustodia({ custodia: pago.excepcion.custodia, custodio: null })}
          />
        </dl>
      )}
    </li>
  );
}

export function ExcepcionesFactura({ factura }: { factura: DetalleFacturaInterna }) {
  const puedeResolver = useTienePermiso('pagos.resolver_anulados');
  const pagos = factura.pagos.filter(function (pago): pago is PagoConExcepcion {
    return pago.excepcion !== null;
  });
  if (factura.estado !== 'anulada' || pagos.length === 0) {
    return null;
  }
  return (
    <section aria-labelledby="titulo-pagos-anulados" className={`${CLASES_SECCION} print:hidden`}>
      <Heading level={2} id="titulo-pagos-anulados" className="text-cuerpo-destacado font-semibold">
        Pagos de la factura anulada
      </Heading>
      <p className="text-cuerpo-pequeno text-texto-suave">
        {puedeResolver
          ? 'Registra qué pasó con el dinero de cada pago. Las acciones disponibles las define el sistema según el estado del pago.'
          : 'Consulta el estado del dinero de cada pago. Solo quien puede resolver pagos de facturas anuladas puede registrar acciones.'}
      </p>
      <ul aria-label="Pagos con excepción" className="flex flex-col gap-3">
        {pagos.map(function (pago) {
          return (
            <PagoAnulado
              key={pago.id}
              pago={pago}
              numeroFactura={factura.numero}
              puedeResolver={puedeResolver}
            />
          );
        })}
      </ul>
    </section>
  );
}
