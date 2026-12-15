import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, TriangleAlert } from 'lucide-react';
import { Link, useParams } from 'react-router';
import type { DetalleCasoReclamo, RevisionCasoReclamo } from '@almacenity/tipos';
import { clavesSoporte, obtenerCaso } from '../../api/soporte';
import { Etiqueta } from '../../componentes/Etiqueta';
import { MensajeError } from '../../componentes/MensajeError';
import { TAMANO_ICONO } from '../../componentes/iconos';
import { formatearFechaHora } from '../../utilidades/fechas';
import { useTituloDocumento } from '../../utilidades/useTituloDocumento';
import { AvisosVinculo } from './AvisosVinculo';
import { CambiosContacto } from './CambiosContacto';
import { CargandoSoporte } from './CargandoSoporte';
import { CorreccionesDelCaso } from './CorreccionesDelCaso';
import { Dato } from './Dato';
import { DecisionCaso } from './DecisionCaso';
import {
  CLASES_TARJETA,
  PERMISO_APROBAR,
  PERMISO_REVISAR,
  RUTA_RECLAMOS,
  TEXTO_ESTADO,
  TEXTO_IMPEDIMENTO,
  TEXTO_MOTIVO,
  VARIANTE_ESTADO,
  siONo,
} from './textos';
import { useOperador } from './useOperador';

function DatosCaso({ caso }: { caso: DetalleCasoReclamo }) {
  return (
    <section aria-labelledby="titulo-datos" className={CLASES_TARJETA}>
      <h2 id="titulo-datos" className="text-subtitulo font-semibold text-texto">
        Datos del caso
      </h2>
      <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Dato etiqueta="Empresa">{caso.empresa}</Dato>
        <Dato etiqueta="Registrado">{formatearFechaHora(caso.creadoEn)}</Dato>
        <Dato etiqueta="Motivo">{TEXTO_MOTIVO[caso.motivo]}</Dato>
        <Dato etiqueta="Contacto declarado">{caso.correoEnmascarado ?? 'Un teléfono'}</Dato>
        <Dato etiqueta="Prueba de control">
          {caso.evidencia
            ? `Código enviado al correo del perfil, confirmado el ${formatearFechaHora(caso.evidencia.demostradaEn)}`
            : 'Ninguna'}
        </Dato>
        <Dato etiqueta="El contacto sigue en el perfil">{siONo(caso.contactoVigente)}</Dato>
        <Dato etiqueta="El perfil es de otra cuenta">{siONo(caso.perfilDeOtraCuenta)}</Dato>
        <Dato etiqueta="La cuenta ya tiene perfil">{siONo(caso.cuentaConPerfil)}</Dato>
        <Dato etiqueta="El perfil tiene pedidos">{siONo(caso.perfilConPedidos)}</Dato>
      </dl>
    </section>
  );
}

function Revision({ revision }: { revision: RevisionCasoReclamo }) {
  return (
    <li className="flex flex-col gap-2 border-t border-borde pt-4 first:border-t-0 first:pt-0">
      <p className="text-cuerpo font-semibold text-texto">
        {revision.decision === 'vincular' ? 'Vincular el perfil' : 'Cerrar sin resolver'}
      </p>
      <p className="text-cuerpo break-words whitespace-pre-wrap text-texto">{revision.motivo}</p>
      <p className="text-cuerpo-pequeno text-texto-suave">
        Revisó {revision.revisadaPor}, {formatearFechaHora(revision.revisadaEn)}.{' '}
        {revision.evidencia ? 'Con prueba de control.' : 'Sin prueba de control.'}
      </p>
      {revision.aprobacion && (
        <div className="flex flex-col gap-1 rounded-md bg-fondo p-3">
          <p className="text-cuerpo font-semibold text-texto">
            Segunda aprobación:{' '}
            {revision.aprobacion.decision === 'aprobada' ? 'aprobada' : 'rechazada'}
          </p>
          <p className="text-cuerpo break-words whitespace-pre-wrap text-texto">
            {revision.aprobacion.motivo}
          </p>
          <p className="text-cuerpo-pequeno text-texto-suave">
            {revision.aprobacion.resueltaPor}, {formatearFechaHora(revision.aprobacion.resueltaEn)}
          </p>
        </div>
      )}
    </li>
  );
}

function AccionCaso({ caso }: { caso: DetalleCasoReclamo }) {
  const { permisos } = useOperador();
  if (caso.estado === 'pendiente' && permisos.includes(PERMISO_REVISAR)) {
    return <DecisionCaso key={`revision-${caso.revisiones.length}`} caso={caso} tipo="revision" />;
  }
  if (caso.estado !== 'por_aprobar') {
    return null;
  }
  if (caso.revisionPorAprobar?.propia) {
    return (
      <section className={CLASES_TARJETA}>
        <p className="text-cuerpo text-texto">
          Tú revisaste este caso, así que la segunda aprobación la debe dar otra persona.
        </p>
      </section>
    );
  }
  if (permisos.includes(PERMISO_APROBAR)) {
    return <DecisionCaso key="aprobacion" caso={caso} tipo="aprobacion" />;
  }
  return null;
}

export function PaginaReclamo() {
  const { id } = useParams();
  const numero = Number(id);
  useTituloDocumento(`Caso ${id ?? ''}`);
  const consulta = useQuery({
    queryKey: clavesSoporte.caso(numero),
    queryFn: function () {
      return obtenerCaso(numero);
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
  } else {
    const caso = consulta.data;
    const abierto = caso.estado === 'pendiente' || caso.estado === 'por_aprobar';
    contenido = (
      <>
        <header className="flex flex-wrap items-center gap-3">
          <h1 className="text-titulo font-bold text-texto">Caso {caso.id}</h1>
          <Etiqueta variante={VARIANTE_ESTADO[caso.estado]}>{TEXTO_ESTADO[caso.estado]}</Etiqueta>
        </header>
        {abierto && caso.impedimento && (
          <p className="flex items-start gap-2 rounded-md bg-advertencia-suave px-4 py-3 text-cuerpo text-advertencia-texto">
            <TriangleAlert
              size={TAMANO_ICONO.control}
              className="mt-0.5 shrink-0"
              aria-hidden="true"
            />
            {TEXTO_IMPEDIMENTO[caso.impedimento]}
          </p>
        )}
        <div className="grid grid-cols-1 items-start gap-4 @4xl:grid-cols-2">
          <div className="flex flex-col gap-4">
            <DatosCaso caso={caso} />
            <CambiosContacto cambios={caso.cambiosContacto} />
            <section aria-labelledby="titulo-historial" className={CLASES_TARJETA}>
              <h2 id="titulo-historial" className="text-subtitulo font-semibold text-texto">
                Decisiones
              </h2>
              {caso.revisiones.length === 0 ? (
                <p className="text-cuerpo text-texto-suave">Nadie ha revisado este caso.</p>
              ) : (
                <ol className="flex flex-col gap-4">
                  {caso.revisiones.map(function (revision) {
                    return <Revision key={revision.id} revision={revision} />;
                  })}
                </ol>
              )}
            </section>
          </div>
          <div className="flex flex-col gap-4">
            <CorreccionesDelCaso caso={caso} />
            <AccionCaso caso={caso} />
            <AvisosVinculo
              avisos={caso.avisos}
              bloqueo={caso.bloqueoAvisos}
              nota="Un aviso sin entregar no cambia el vínculo, que ya está completo."
            />
          </div>
        </div>
      </>
    );
  }

  return (
    <>
      <Link
        to={RUTA_RECLAMOS}
        className="flex min-h-12 items-center gap-2 self-start text-boton text-texto-primario hover:underline"
      >
        <ArrowLeft size={TAMANO_ICONO.control} aria-hidden="true" />
        Volver a los reclamos
      </Link>
      {contenido}
    </>
  );
}
