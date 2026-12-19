import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  LONGITUD_MOTIVO_SUSCRIPCION,
  type CobroSuscripcion,
  type SuscripcionHistorial,
} from '@almacenity/tipos';
import { anularCobro, clavesEmpresas, listarSuscripciones } from '../../api/empresasPlataforma';
import { Etiqueta } from '../../componentes/Etiqueta';
import { MensajeError } from '../../componentes/MensajeError';
import { CampoTexto } from '../../componentes/formulario/CampoTexto';
import { ErroresApi } from '../../componentes/formulario/ErroresApi';
import {
  CLASES_BOTON_PELIGRO,
  CLASES_BOTON_SECUNDARIO,
  CLASES_BOTON_TEXTO,
} from '../../componentes/formulario/estilos';
import { formatearFechaHora } from '../../utilidades/fechas';
import { formatearPesos } from '../../utilidades/formato';
import { formatearDia } from '../reportes/formato';
import { CargandoSoporte } from './CargandoSoporte';
import { Dato } from './Dato';
import { CLASES_TARJETA } from './textos';

function AnulacionCobro({ empresaId, cobro }: { empresaId: number; cobro: CobroSuscripcion }) {
  const clienteConsultas = useQueryClient();
  const [abierta, asignarAbierta] = useState(false);
  const [motivo, asignarMotivo] = useState('');
  const anulacion = useMutation({
    mutationFn: function () {
      return anularCobro(empresaId, cobro.id, { motivo: motivo.trim() });
    },
    onSettled: function () {
      return clienteConsultas.invalidateQueries({ queryKey: clavesEmpresas.todas });
    },
  });
  const periodo = formatearDia(cobro.periodoDesde);

  if (!abierta) {
    return (
      <button
        type="button"
        aria-label={`Anular el cobro del periodo que empieza el ${periodo}`}
        onClick={function () {
          asignarAbierta(true);
        }}
        className={`${CLASES_BOTON_TEXTO} min-h-12 self-start`}
      >
        Anular cobro
      </button>
    );
  }
  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={function (evento: FormEvent<HTMLFormElement>) {
        evento.preventDefault();
        anulacion.mutate();
      }}
    >
      <CampoTexto
        id={`motivo-anulacion-${cobro.id}`}
        etiqueta="Motivo de la anulación"
        ayuda="El periodo vuelve a quedar pendiente. Si con eso la suscripción queda vencida, la empresa se suspende en la próxima revisión."
        required
        maxLength={LONGITUD_MOTIVO_SUSCRIPCION}
        value={motivo}
        onChange={function (evento) {
          asignarMotivo(evento.target.value);
        }}
      />
      <ErroresApi error={anulacion.error} />
      <div className="flex flex-wrap gap-3">
        <button
          type="submit"
          disabled={motivo.trim() === '' || anulacion.isPending}
          className={CLASES_BOTON_PELIGRO}
        >
          {anulacion.isPending ? 'Anulando…' : 'Confirmar anulación'}
        </button>
        <button
          type="button"
          onClick={function () {
            asignarAbierta(false);
          }}
          className={CLASES_BOTON_SECUNDARIO}
        >
          Volver
        </button>
      </div>
    </form>
  );
}

function Cobro({ empresaId, cobro }: { empresaId: number; cobro: CobroSuscripcion }) {
  return (
    <li className="flex min-w-0 flex-col gap-3 rounded-lg border border-borde p-4">
      <dl className="flex flex-col gap-2">
        <Dato etiqueta="Periodo">
          {formatearDia(cobro.periodoDesde)} – {formatearDia(cobro.periodoHasta)}
        </Dato>
        <Dato etiqueta="Monto">{formatearPesos(cobro.montoCop)}</Dato>
        <Dato etiqueta="Pagado el">{formatearDia(cobro.fechaPago)}</Dato>
        <Dato etiqueta="Referencia">{cobro.referencia}</Dato>
        <Dato etiqueta="Registrado por">
          {cobro.registradoPor}, {formatearFechaHora(cobro.registradoEn)}
        </Dato>
        {cobro.anuladoEn !== null && (
          <>
            <Dato etiqueta="Anulado por">
              {cobro.anuladoPor}, {formatearFechaHora(cobro.anuladoEn)}
            </Dato>
            <Dato etiqueta="Motivo de la anulación">{cobro.motivoAnulacion}</Dato>
          </>
        )}
      </dl>
      <div className="mt-auto flex flex-col gap-3">
        {cobro.anuladoEn === null ? (
          <AnulacionCobro empresaId={empresaId} cobro={cobro} />
        ) : (
          <Etiqueta variante="neutra">Anulado</Etiqueta>
        )}
      </div>
    </li>
  );
}

function Suscripcion({
  empresaId,
  suscripcion,
}: {
  empresaId: number;
  suscripcion: SuscripcionHistorial;
}) {
  return (
    <li className="flex flex-col gap-4 border-t border-borde pt-4 first:border-t-0 first:pt-0">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="break-words text-cuerpo-destacado font-semibold text-texto">
          {suscripcion.plan}
        </h3>
        <Etiqueta variante={suscripcion.cerradaEn === null ? 'informacion' : 'neutra'}>
          {suscripcion.cerradaEn === null ? 'Vigente' : 'Cerrada'}
        </Etiqueta>
      </div>
      <dl className="grid grid-cols-1 gap-3 @lg:grid-cols-2 @4xl:grid-cols-3">
        <Dato etiqueta="Precio pactado">{formatearPesos(suscripcion.precioPactadoCop)} al mes</Dato>
        <Dato etiqueta="Contratada">{formatearDia(suscripcion.contratadaEl)}</Dato>
        <Dato etiqueta="Registrada por">
          {suscripcion.registradaPor}, {formatearFechaHora(suscripcion.registradaEn)}
        </Dato>
        {suscripcion.cerradaEn !== null && (
          <>
            <Dato etiqueta="Cerrada por">
              {suscripcion.cerradaPor}, {formatearFechaHora(suscripcion.cerradaEn)}
            </Dato>
            <Dato etiqueta="Motivo del cierre">{suscripcion.motivoCierre}</Dato>
          </>
        )}
      </dl>
      {suscripcion.cobros.length === 0 ? (
        <p className="text-cuerpo text-texto-suave">Sin cobros registrados.</p>
      ) : (
        <ul className="grid grid-cols-1 items-stretch gap-4 @2xl:grid-cols-2 @5xl:grid-cols-3">
          {suscripcion.cobros.map(function (cobro) {
            return <Cobro key={cobro.id} empresaId={empresaId} cobro={cobro} />;
          })}
        </ul>
      )}
    </li>
  );
}

export function HistorialSuscripciones({ empresaId }: { empresaId: number }) {
  const consulta = useQuery({
    queryKey: clavesEmpresas.suscripciones(empresaId),
    queryFn: function () {
      return listarSuscripciones(empresaId);
    },
  });

  let contenido;
  if (consulta.isPending) {
    contenido = <CargandoSoporte />;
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
    contenido = (
      <p className="text-cuerpo text-texto">La empresa no ha tenido ninguna suscripción.</p>
    );
  } else {
    contenido = (
      <ul className="flex flex-col gap-4">
        {consulta.data.map(function (suscripcion) {
          return (
            <Suscripcion key={suscripcion.id} empresaId={empresaId} suscripcion={suscripcion} />
          );
        })}
      </ul>
    );
  }

  return (
    <section aria-labelledby="titulo-historial-suscripciones" className={CLASES_TARJETA}>
      <h2 id="titulo-historial-suscripciones" className="text-subtitulo font-semibold text-texto">
        Suscripciones y cobros
      </h2>
      {contenido}
    </section>
  );
}
