import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, TriangleAlert } from 'lucide-react';
import { Link, useParams } from 'react-router';
import type { AvisoCorreccion, CorreccionVinculo, DecisionAprobacion } from '@almacenity/tipos';
import { aprobarCorreccion, clavesSoporte, obtenerCorreccion } from '../../api/soporte';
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
  PERMISO_APROBAR,
  RUTA_CORRECCIONES,
  RUTA_RECLAMOS,
  RUTA_SOLICITUDES,
  TEXTO_ESTADO_AVISO,
  TEXTO_ESTADO_CORRECCION,
  TEXTO_FALLO_AVISO,
  TEXTO_IMPEDIMENTO_CORRECCION,
  TEXTO_OPERACION,
  TEXTO_TIPO_AVISO,
  VARIANTE_ESTADO_AVISO,
  VARIANTE_ESTADO_CORRECCION,
  siONo,
} from './textos';
import { useOperador } from './useOperador';

function AccionCorreccion({ correccion }: { correccion: CorreccionVinculo }) {
  const { permisos } = useOperador();
  if (correccion.estado !== 'por_aprobar') {
    return null;
  }
  if (correccion.propia) {
    return (
      <section className={CLASES_TARJETA}>
        <p className="text-cuerpo text-texto">
          Tú propusiste esta corrección, así que la segunda aprobación la debe dar otra persona.
        </p>
      </section>
    );
  }
  if (!permisos.includes(PERMISO_APROBAR)) {
    return null;
  }
  const revincula = correccion.operacion === 'revinculacion';
  return (
    <FormularioDecision<DecisionAprobacion>
      titulo="Segunda aprobación"
      opciones={[
        {
          valor: 'aprobada',
          texto: revincula ? 'Aprobar la revinculación' : 'Aprobar la separación',
          ayuda: revincula
            ? 'El perfil pasa a la cuenta que demostró control de su contacto. Los pedidos siguen en el perfil.'
            : 'La cuenta que lo pidió deja de ver el perfil. Los pedidos siguen en el perfil.',
          deshabilitada: correccion.impedimento !== null,
        },
        { valor: 'rechazada', texto: 'Rechazar', ayuda: 'No cambia ningún vínculo.' },
      ]}
      registrar={function (decision, motivo) {
        return aprobarCorreccion(correccion.id, { decision, motivo });
      }}
    />
  );
}

function Avisos({ avisos }: { avisos: AvisoCorreccion[] }) {
  if (avisos.length === 0) {
    return null;
  }
  return (
    <section aria-labelledby="titulo-avisos" className={CLASES_TARJETA}>
      <h2 id="titulo-avisos" className="text-subtitulo font-semibold text-texto">
        Avisos por correo
      </h2>
      <p className="text-cuerpo text-texto-suave">
        Un aviso sin entregar no cambia la corrección, que ya está completa.
      </p>
      <ul className="flex flex-col gap-4">
        {avisos.map(function (aviso) {
          return (
            <li
              key={aviso.tipo}
              className="flex flex-col gap-1 border-t border-borde pt-4 first:border-t-0 first:pt-0"
            >
              <p className="flex flex-wrap items-center gap-2 text-cuerpo text-texto">
                {TEXTO_TIPO_AVISO[aviso.tipo]}
                <Etiqueta variante={VARIANTE_ESTADO_AVISO[aviso.estado]}>
                  {TEXTO_ESTADO_AVISO[aviso.estado]}
                </Etiqueta>
              </p>
              <p className="text-cuerpo-pequeno text-texto-suave">
                Intentos: {aviso.intentos}
                {aviso.resueltoEn && `, ${formatearFechaHora(aviso.resueltoEn)}`}
                {aviso.fallo && `. ${TEXTO_FALLO_AVISO[aviso.fallo]}`}
              </p>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

export function PaginaCorreccion() {
  const { id } = useParams();
  const numero = Number(id);
  useTituloDocumento(`Corrección ${id ?? ''}`);
  const consulta = useQuery({
    queryKey: clavesSoporte.correccion(numero),
    queryFn: function () {
      return obtenerCorreccion(numero);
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
    const correccion = consulta.data;
    const { aprobacion } = correccion;
    contenido = (
      <>
        <header className="flex flex-wrap items-center gap-3">
          <h1 className="text-titulo font-bold text-texto">Corrección {correccion.id}</h1>
          <Etiqueta variante={VARIANTE_ESTADO_CORRECCION[correccion.estado]}>
            {TEXTO_ESTADO_CORRECCION[correccion.estado]}
          </Etiqueta>
        </header>
        {correccion.impedimento && (
          <p className="flex items-start gap-2 rounded-md bg-advertencia-suave px-4 py-3 text-cuerpo text-advertencia-texto">
            <TriangleAlert
              size={TAMANO_ICONO.control}
              className="mt-0.5 shrink-0"
              aria-hidden="true"
            />
            {TEXTO_IMPEDIMENTO_CORRECCION[correccion.impedimento]}
          </p>
        )}
        <div className="grid grid-cols-1 items-start gap-4 @4xl:grid-cols-2">
          <section aria-labelledby="titulo-datos" className={CLASES_TARJETA}>
            <h2 id="titulo-datos" className="text-subtitulo font-semibold text-texto">
              Propuesta
            </h2>
            <p className="text-cuerpo break-words whitespace-pre-wrap text-texto">
              {correccion.motivo}
            </p>
            <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Dato etiqueta="Empresa">{correccion.empresa}</Dato>
              <Dato etiqueta="Operación">{TEXTO_OPERACION[correccion.operacion]}</Dato>
              {correccion.reclamoId !== null && (
                <Dato etiqueta="Caso">
                  <Link
                    to={`${RUTA_RECLAMOS}/${correccion.reclamoId}`}
                    className="inline-flex min-h-12 items-center text-texto-primario hover:underline"
                  >
                    Ver el caso {correccion.reclamoId}
                  </Link>
                </Dato>
              )}
              {correccion.solicitudId !== null && (
                <Dato etiqueta="Solicitud">
                  <Link
                    to={`${RUTA_SOLICITUDES}/${correccion.solicitudId}`}
                    className="inline-flex min-h-12 items-center text-texto-primario hover:underline"
                  >
                    Ver la solicitud {correccion.solicitudId}
                  </Link>
                </Dato>
              )}
              <Dato etiqueta="Propuso">{correccion.propuestaPor}</Dato>
              <Dato etiqueta="Fecha">{formatearFechaHora(correccion.propuestaEn)}</Dato>
              {correccion.evidencia && (
                <Dato etiqueta="Prueba de control">
                  Código enviado al correo del perfil, confirmado el{' '}
                  {formatearFechaHora(correccion.evidencia.demostradaEn)}
                </Dato>
              )}
              {correccion.confirmacion && (
                <Dato etiqueta="Confirmación de la cuenta vinculada">
                  Se reautenticó el {formatearFechaHora(correccion.confirmacion.reautenticadaEn)} y
                  confirmó con su correo de acceso el{' '}
                  {formatearFechaHora(correccion.confirmacion.confirmadaEn)}
                </Dato>
              )}
              <Dato etiqueta="Exige segunda aprobación">
                {siONo(correccion.requiereSegundaAprobacion)}
              </Dato>
            </dl>
            {aprobacion && (
              <div className="flex flex-col gap-1 rounded-md bg-fondo p-3">
                <p className="text-cuerpo font-semibold text-texto">
                  Segunda aprobación:{' '}
                  {aprobacion.decision === 'aprobada' ? 'aprobada' : 'rechazada'}
                </p>
                <p className="text-cuerpo break-words whitespace-pre-wrap text-texto">
                  {aprobacion.motivo}
                </p>
                <p className="text-cuerpo-pequeno text-texto-suave">
                  {aprobacion.resueltaPor}, {formatearFechaHora(aprobacion.resueltaEn)}
                </p>
              </div>
            )}
          </section>
          <AccionCorreccion correccion={correccion} />
          <Avisos avisos={correccion.avisos} />
        </div>
      </>
    );
  }

  return (
    <>
      <Link
        to={RUTA_CORRECCIONES}
        className="flex min-h-12 items-center gap-2 self-start text-boton text-texto-primario hover:underline"
      >
        <ArrowLeft size={TAMANO_ICONO.control} aria-hidden="true" />
        Volver a las correcciones
      </Link>
      {contenido}
    </>
  );
}
