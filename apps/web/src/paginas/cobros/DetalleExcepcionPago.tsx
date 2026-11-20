import type { EventoExcepcionPago, ReembolsoPago } from '@almacenity/tipos';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { ErrorApi } from '../../api/cliente';
import { clavesFinanzas, obtenerExcepcionPago } from '../../api/finanzas';
import { AvisoExito } from '../../componentes/AvisoExito';
import { MensajeError } from '../../componentes/MensajeError';
import { formatearFechaHora } from '../../utilidades/fechas';
import { formatearPesos } from '../../utilidades/formato';
import { AccionNoRecibida } from './AccionNoRecibida';
import { ETIQUETAS_MEDIO } from './textos';
import { describirCustodia, ETIQUETAS_EVENTO_EXCEPCION } from './textosExcepciones';

const ESTADO_INEXISTENTE = 404;

function Dato({ etiqueta, valor }: { etiqueta: string; valor: string }) {
  return (
    <>
      <dt className="text-texto-suave">{etiqueta}</dt>
      <dd className="break-words text-texto">{valor}</dd>
    </>
  );
}

function EventoDeExcepcion({ evento }: { evento: EventoExcepcionPago }) {
  return (
    <li
      aria-label={`${ETIQUETAS_EVENTO_EXCEPCION[evento.tipo]} el ${formatearFechaHora(evento.fechaHecho)}`}
      className="flex flex-col gap-1 border-t border-borde pt-2 first:border-t-0 first:pt-0"
    >
      <span className="font-semibold text-texto">{ETIQUETAS_EVENTO_EXCEPCION[evento.tipo]}</span>
      <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 text-cuerpo-pequeno">
        <Dato etiqueta="Fecha del hecho" valor={formatearFechaHora(evento.fechaHecho)} />
        <Dato etiqueta="Registrado" valor={formatearFechaHora(evento.registradoEn)} />
        <Dato
          etiqueta="Registró"
          valor={evento.registradoPor ? evento.registradoPor.nombre : 'Carga del historial'}
        />
        {evento.entregadoPor && <Dato etiqueta="Entregó" valor={evento.entregadoPor.nombre} />}
        {evento.recibidoPor && <Dato etiqueta="Recibió" valor={evento.recibidoPor.nombre} />}
        {evento.custodiaResultante && (
          <Dato
            etiqueta="Custodia"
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
    <section
      aria-label="Reembolso"
      className="flex flex-col gap-2 rounded-md border border-borde bg-superficie p-3"
    >
      <h4 className="font-semibold text-texto">Reembolso</h4>
      <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 text-cuerpo-pequeno">
        <Dato etiqueta="Monto" valor={formatearPesos(reembolso.monto)} />
        <Dato etiqueta="Medio" valor={ETIQUETAS_MEDIO[reembolso.medioSalida]} />
        <Dato
          etiqueta="Fecha de devolución"
          valor={formatearFechaHora(reembolso.fechaDevolucion)}
        />
        {reembolso.referencia && <Dato etiqueta="Referencia" valor={reembolso.referencia} />}
        <Dato etiqueta="Entregó el dinero" valor={reembolso.entregadoPor.nombre} />
        <Dato etiqueta="Registró" valor={reembolso.registradoPor.nombre} />
        <Dato etiqueta="Registrado" valor={formatearFechaHora(reembolso.registradoEn)} />
      </dl>
    </section>
  );
}

interface PropiedadesDetalleExcepcionPago {
  id: number;
  idPanel: string;
}

export function DetalleExcepcionPago({ id, idPanel }: PropiedadesDetalleExcepcionPago) {
  const [exito, asignarExito] = useState('');
  const consulta = useQuery({
    queryKey: clavesFinanzas.excepcionPago(id),
    queryFn: function () {
      return obtenerExcepcionPago(id);
    },
  });

  let contenido;
  if (consulta.isPending) {
    contenido = (
      <p role="status" className="py-4 text-center text-cuerpo text-texto-suave">
        Cargando detalle de la excepción…
      </p>
    );
  } else if (consulta.isError) {
    contenido =
      consulta.error instanceof ErrorApi && consulta.error.estado === ESTADO_INEXISTENTE ? (
        <p role="alert" className="py-4 text-center text-cuerpo text-texto-suave">
          Esta excepción ya no existe.
        </p>
      ) : (
        <MensajeError
          error={consulta.error}
          alReintentar={function () {
            void consulta.refetch();
          }}
        />
      );
  } else {
    const detalle = consulta.data;
    contenido = (
      <>
        {detalle.eventos.length === 0 ? (
          <p className="py-4 text-center text-cuerpo text-texto-suave">
            Esta excepción no tiene eventos registrados.
          </p>
        ) : (
          <ol aria-label={`Historial de la excepción #${id}`} className="flex flex-col gap-2">
            {detalle.eventos.map(function (evento) {
              return <EventoDeExcepcion key={evento.id} evento={evento} />;
            })}
          </ol>
        )}
        {detalle.reembolso && <DatosReembolso reembolso={detalle.reembolso} />}
        <AccionNoRecibida detalle={detalle} alCompletar={asignarExito} />
      </>
    );
  }

  return (
    <div
      id={idPanel}
      role="region"
      aria-label={`Detalle de la excepción #${id}`}
      className="flex flex-col gap-3 rounded-md bg-fondo p-3"
    >
      {exito && <AvisoExito mensaje={exito} />}
      {contenido}
    </div>
  );
}
