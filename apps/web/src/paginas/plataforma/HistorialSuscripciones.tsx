import { Heading } from '@astryxdesign/core/Heading';
import { useQuery } from '@tanstack/react-query';
import type {
  AvisoSuscripcion,
  CobroSuscripcion,
  SuscripcionHistorial,
  TerminacionSuscripcion,
} from '@almacenity/tipos';
import { anularCobro, clavesEmpresas, listarSuscripciones } from '../../api/empresasPlataforma';
import { Etiqueta } from '../../componentes/Etiqueta';
import { MensajeError } from '../../componentes/MensajeError';
import { formatearFechaHora } from '../../utilidades/fechas';
import { formatearPesos } from '../../utilidades/formato';
import { formatearDia } from '../reportes/formato';
import { AccionConMotivo } from './AccionConMotivo';
import { CargandoSoporte } from './CargandoSoporte';
import { Dato } from './Dato';
import { SaldosSuscripcion } from './SaldosSuscripcion';
import {
  CLASES_TARJETA,
  TEXTO_AVISO_SUSCRIPCION,
  TEXTO_CIERRE_SUSCRIPCION,
  TEXTO_ESTADO_AVISO_SUSCRIPCION,
  formatearLimites,
} from './textos';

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
          <AccionConMotivo
            id={`motivo-anulacion-${cobro.id}`}
            texto="Anular cobro"
            descripcion={`Anular el cobro del periodo que empieza el ${formatearDia(cobro.periodoDesde)}`}
            ayuda="El periodo vuelve a quedar pendiente. Si con eso la suscripción queda vencida, la empresa se suspende de inmediato."
            accion={function (motivo) {
              return anularCobro(empresaId, cobro.id, { motivo });
            }}
          />
        ) : (
          <Etiqueta variante="neutra">Anulado</Etiqueta>
        )}
      </div>
    </li>
  );
}

function Avisos({ avisos }: { avisos: AvisoSuscripcion[] }) {
  return (
    <div className="flex flex-col gap-2">
      <Heading level={4} className="text-cuerpo font-semibold">
        Avisos al Administrador
      </Heading>
      <ul className="flex flex-col gap-1">
        {avisos.map(function (aviso) {
          return (
            <li key={aviso.id} className="text-cuerpo-pequeno text-texto">
              {TEXTO_AVISO_SUSCRIPCION[aviso.tipo]}, periodo del {formatearDia(aviso.periodoDesde)}:{' '}
              {TEXTO_ESTADO_AVISO_SUSCRIPCION[aviso.estado]} (
              {formatearFechaHora(aviso.resueltoEn ?? aviso.creadoEn)})
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function Terminaciones({ terminaciones }: { terminaciones: TerminacionSuscripcion[] }) {
  return (
    <div className="flex flex-col gap-2">
      <Heading level={4} className="text-cuerpo font-semibold">
        Terminaciones pedidas
      </Heading>
      <ul className="flex flex-col gap-1">
        {terminaciones.map(function (terminacion) {
          return (
            <li key={terminacion.id} className="break-words text-cuerpo-pequeno text-texto">
              {terminacion.solicitadaPor}, {formatearFechaHora(terminacion.solicitadaEn)}:{' '}
              {terminacion.motivo}
              {terminacion.anuladaEn !== null &&
                `. Anulada por ${terminacion.anuladaPor}, ${formatearFechaHora(terminacion.anuladaEn)}: ${terminacion.motivoAnulacion}`}
            </li>
          );
        })}
      </ul>
    </div>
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
        <Heading level={3} className="break-words text-cuerpo-destacado font-semibold">
          {suscripcion.plan}
        </Heading>
        <Etiqueta variante={suscripcion.cerradaEn === null ? 'informacion' : 'neutra'}>
          {suscripcion.cerradaEn === null ? 'Vigente' : 'Cerrada'}
        </Etiqueta>
      </div>
      <dl className="grid grid-cols-1 gap-3 @lg:grid-cols-2 @4xl:grid-cols-3">
        <Dato etiqueta="Precio pactado">{formatearPesos(suscripcion.precioPactadoCop)} al mes</Dato>
        <Dato etiqueta="Límites contratados">{formatearLimites(suscripcion)}</Dato>
        <Dato etiqueta="Contratada">{formatearDia(suscripcion.contratadaEl)}</Dato>
        <Dato etiqueta="Registrada por">
          {suscripcion.registradaPor}, {formatearFechaHora(suscripcion.registradaEn)}
        </Dato>
        {suscripcion.cerradaEn !== null && (
          <>
            <Dato etiqueta="Fecha efectiva del cierre">
              {suscripcion.cerradaEl && formatearDia(suscripcion.cerradaEl)}
              {suscripcion.tipoCierre && `, ${TEXTO_CIERRE_SUSCRIPCION[suscripcion.tipoCierre]}`}
            </Dato>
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
      {suscripcion.cerradaEn !== null && (
        <SaldosSuscripcion empresaId={empresaId} suscripcion={suscripcion} />
      )}
      {suscripcion.terminaciones.length > 0 && (
        <Terminaciones terminaciones={suscripcion.terminaciones} />
      )}
      {suscripcion.avisos.length > 0 && <Avisos avisos={suscripcion.avisos} />}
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
      <Heading
        level={2}
        id="titulo-historial-suscripciones"
        className="text-subtitulo font-semibold"
      >
        Suscripciones y cobros
      </Heading>
      {contenido}
    </section>
  );
}
