import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, TriangleAlert } from 'lucide-react';
import { Link, useParams } from 'react-router';
import type {
  DecisionAprobacion,
  DecisionRevisionRecuperacion,
  DetalleRecuperacion,
} from '@almacenity/tipos';
import {
  aprobarRecuperacion,
  clavesSoporte,
  obtenerRecuperacion,
  revisarRecuperacion,
} from '../../api/soporte';
import { Etiqueta } from '../../componentes/Etiqueta';
import { MensajeError } from '../../componentes/MensajeError';
import { TAMANO_ICONO } from '../../componentes/iconos';
import { formatearFechaHora } from '../../utilidades/fechas';
import { useTituloDocumento } from '../../utilidades/useTituloDocumento';
import { CargandoSoporte } from './CargandoSoporte';
import { Dato } from './Dato';
import { FormularioDecision } from './FormularioDecision';
import {
  CLASES_TARJETA,
  PERMISO_RECUPERACIONES_APROBAR,
  PERMISO_RECUPERACIONES_REVISAR,
  RUTA_RECUPERACIONES,
  TEXTO_ESTADO_RECUPERACION,
  TEXTO_IMPEDIMENTO_RECUPERACION,
  TEXTO_PERFIL_RECUPERACION,
  VARIANTE_ESTADO_RECUPERACION,
} from './textos';
import { useOperador } from './useOperador';

interface PropiedadesSolicitud {
  solicitud: DetalleRecuperacion;
}

function fechaONo(fecha: string | null, sinFecha: string): string {
  return fecha ? formatearFechaHora(fecha) : sinFecha;
}

function DatosSolicitud({ solicitud }: PropiedadesSolicitud) {
  return (
    <section aria-labelledby="titulo-datos" className={CLASES_TARJETA}>
      <h2 id="titulo-datos" className="text-subtitulo font-semibold text-texto">
        Pruebas de la solicitud
      </h2>
      <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Dato etiqueta="Empresa">{solicitud.empresa}</Dato>
        <Dato etiqueta="Tipo de cuenta">
          {solicitud.perfil ? TEXTO_PERFIL_RECUPERACION[solicitud.perfil] : 'No disponible'}
        </Dato>
        <Dato etiqueta="Solicitada">{formatearFechaHora(solicitud.solicitadaEn)}</Dato>
        <Dato etiqueta="Correo de recuperación">{solicitud.correoEnmascarado}</Dato>
        <Dato etiqueta="Correo verificado antes, el">
          {formatearFechaHora(solicitud.contactoVerificadoEn)}
        </Dato>
        <Dato etiqueta="Código enviado a ese correo, confirmado">
          {formatearFechaHora(solicitud.demostradaEn)}
        </Dato>
        <Dato etiqueta="Código guardado de un solo uso">
          {fechaONo(solicitud.codigoGuardadoEn, 'No se demostró')}
        </Dato>
        {solicitud.enlaceVenceEn && (
          <Dato etiqueta="El enlace vence">{formatearFechaHora(solicitud.enlaceVenceEn)}</Dato>
        )}
        {solicitud.completadaEn && (
          <Dato etiqueta="Completada">{formatearFechaHora(solicitud.completadaEn)}</Dato>
        )}
      </dl>
      <p className="text-cuerpo-pequeno text-texto-suave">
        Una llamada, el teléfono heredado, un documento o la confirmación de la empresa solo
        corroboran: no reemplazan estas pruebas.
      </p>
      {solicitud.perfil === 'administrador_unico' && (
        <p className="text-cuerpo text-texto">
          El sistema solo comprueba que el correo de recuperación sea de un dominio distinto de los
          verificados de la empresa. Eso no demuestra quién controla el buzón ni que sea
          independiente de la empresa.
        </p>
      )}
    </section>
  );
}

interface PropiedadesDecision {
  titulo: string;
  motivo: string;
  persona: string;
  fecha: string;
}

function Decision({ titulo, motivo, persona, fecha }: PropiedadesDecision) {
  return (
    <li className="flex flex-col gap-2 border-t border-borde pt-4 first:border-t-0 first:pt-0">
      <p className="text-cuerpo font-semibold text-texto">{titulo}</p>
      <p className="text-cuerpo break-words whitespace-pre-wrap text-texto">{motivo}</p>
      <p className="text-cuerpo-pequeno text-texto-suave">
        {persona}, {formatearFechaHora(fecha)}
      </p>
    </li>
  );
}

function Decisiones({ solicitud: { revision, aprobacion } }: PropiedadesSolicitud) {
  return (
    <section aria-labelledby="titulo-decisiones" className={CLASES_TARJETA}>
      <h2 id="titulo-decisiones" className="text-subtitulo font-semibold text-texto">
        Decisiones
      </h2>
      {revision ? (
        <ol className="flex flex-col gap-4">
          <Decision
            titulo={
              revision.decision === 'favorable' ? 'Revisión favorable' : 'Revisión: rechazada'
            }
            motivo={revision.motivo}
            persona={revision.revisadaPor}
            fecha={revision.revisadaEn}
          />
          {aprobacion && (
            <Decision
              titulo={
                aprobacion.decision === 'aprobada'
                  ? 'Segunda aprobación: aprobada'
                  : 'Segunda aprobación: rechazada'
              }
              motivo={aprobacion.motivo}
              persona={aprobacion.resueltaPor}
              fecha={aprobacion.resueltaEn}
            />
          )}
        </ol>
      ) : (
        <p className="text-cuerpo text-texto-suave">Nadie ha revisado esta solicitud.</p>
      )}
    </section>
  );
}

interface PropiedadesAccion extends PropiedadesSolicitud {
  alFallarEnvio: () => void;
}

function AccionSolicitud({ solicitud, alFallarEnvio }: PropiedadesAccion) {
  const { permisos } = useOperador();
  const impedida = solicitud.impedimento !== null;
  const rechazar = {
    valor: 'rechazada' as const,
    texto: 'Rechazar',
    ayuda: 'La cuenta no cambia. La persona tendría que pedir la recuperación de nuevo.',
  };
  if (solicitud.estado === 'pendiente' && permisos.includes(PERMISO_RECUPERACIONES_REVISAR)) {
    return (
      <FormularioDecision<DecisionRevisionRecuperacion>
        key="revision"
        titulo="Registrar la revisión"
        opciones={[
          {
            valor: 'favorable',
            texto: 'Revisión favorable',
            ayuda: 'La cuenta no cambia todavía: otra persona debe aprobarla.',
            deshabilitada: impedida,
          },
          rechazar,
        ]}
        registrar={function (decision, motivo) {
          return revisarRecuperacion(solicitud.id, { decision, motivo });
        }}
      />
    );
  }
  if (solicitud.estado !== 'por_aprobar') {
    return null;
  }
  if (solicitud.revision?.propia) {
    return (
      <section className={CLASES_TARJETA}>
        <p className="text-cuerpo text-texto">
          Tú revisaste esta solicitud, así que la segunda aprobación la debe dar otra persona.
        </p>
      </section>
    );
  }
  if (!permisos.includes(PERMISO_RECUPERACIONES_APROBAR)) {
    return null;
  }
  return (
    <FormularioDecision<DecisionAprobacion>
      key="aprobacion"
      titulo="Segunda aprobación"
      opciones={[
        {
          valor: 'aprobada',
          texto: 'Aprobar la recuperación',
          ayuda:
            'Se envía un enlace de una hora al correo de recuperación. La cuenta cambia cuando la persona lo usa.',
          deshabilitada: impedida,
        },
        rechazar,
      ]}
      registrar={async function (decision, motivo) {
        const { enlaceEnviado } = await aprobarRecuperacion(solicitud.id, { decision, motivo });
        if (enlaceEnviado === false) {
          alFallarEnvio();
        }
      }}
    />
  );
}

function Advertencia({ texto }: { texto: string }) {
  return (
    <p
      role="status"
      className="flex items-start gap-2 rounded-md bg-advertencia-suave px-4 py-3 text-cuerpo text-advertencia-texto"
    >
      <TriangleAlert size={TAMANO_ICONO.control} className="mt-0.5 shrink-0" aria-hidden="true" />
      {texto}
    </p>
  );
}

export function PaginaRecuperacion() {
  const { id } = useParams();
  const numero = Number(id);
  useTituloDocumento(`Recuperación ${id ?? ''}`);
  const [envioFallido, asignarEnvioFallido] = useState(false);
  const consulta = useQuery({
    queryKey: clavesSoporte.recuperacion(numero),
    queryFn: function () {
      return obtenerRecuperacion(numero);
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
    const solicitud = consulta.data;
    const abierta = ['pendiente', 'por_aprobar', 'aprobada'].includes(solicitud.estado);
    contenido = (
      <>
        <header className="flex flex-wrap items-center gap-3">
          <h1 className="text-titulo font-bold text-texto">Solicitud {solicitud.id}</h1>
          <Etiqueta variante={VARIANTE_ESTADO_RECUPERACION[solicitud.estado]}>
            {TEXTO_ESTADO_RECUPERACION[solicitud.estado]}
          </Etiqueta>
        </header>
        {envioFallido && (
          <Advertencia texto="La recuperación se aprobó, pero no se pudo enviar el enlace. La persona debe pedir la recuperación de nuevo." />
        )}
        {abierta && solicitud.impedimento && (
          <Advertencia texto={TEXTO_IMPEDIMENTO_RECUPERACION[solicitud.impedimento]} />
        )}
        <div className="grid grid-cols-1 items-start gap-4 @4xl:grid-cols-2">
          <DatosSolicitud solicitud={solicitud} />
          <div className="flex flex-col gap-4">
            <Decisiones solicitud={solicitud} />
            <AccionSolicitud
              solicitud={solicitud}
              alFallarEnvio={function () {
                asignarEnvioFallido(true);
              }}
            />
          </div>
        </div>
      </>
    );
  }

  return (
    <>
      <Link
        to={RUTA_RECUPERACIONES}
        className="flex min-h-12 items-center gap-2 self-start text-boton text-texto-primario hover:underline"
      >
        <ArrowLeft size={TAMANO_ICONO.control} aria-hidden="true" />
        Volver a las recuperaciones
      </Link>
      {contenido}
    </>
  );
}
