import { Heading } from '@astryxdesign/core/Heading';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft } from 'lucide-react';
import { useParams } from 'react-router';
import type { CorreccionVinculo, DecisionAprobacion } from '@almacenity/tipos';
import { EnlaceBoton } from '../../componentes/formulario/EnlaceBoton';
import { EnlaceTexto } from '../../componentes/formulario/EnlaceTexto';
import { Aviso } from '../../componentes/Aviso';
import { aprobarCorreccion, clavesSoporte, obtenerCorreccion } from '../../api/soporte';
import { Etiqueta } from '../../componentes/Etiqueta';
import { MensajeError } from '../../componentes/MensajeError';
import { formatearFechaHora } from '../../utilidades/fechas';
import { useTituloDocumento } from '../../utilidades/useTituloDocumento';
import { AvisosVinculo } from './AvisosVinculo';
import { CargandoSoporte } from './CargandoSoporte';
import { Dato } from './Dato';
import { FormularioDecision } from './FormularioDecision';
import {
  CLASES_TARJETA,
  PERMISO_APROBAR,
  RUTA_CORRECCIONES,
  RUTA_RECLAMOS,
  RUTA_SOLICITUDES,
  TEXTO_ESTADO_CORRECCION,
  TEXTO_IMPEDIMENTO_CORRECCION,
  TEXTO_OPERACION,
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
          <Heading level={1}>Corrección {correccion.id}</Heading>
          <Etiqueta variante={VARIANTE_ESTADO_CORRECCION[correccion.estado]}>
            {TEXTO_ESTADO_CORRECCION[correccion.estado]}
          </Etiqueta>
        </header>
        {correccion.impedimento && (
          <Aviso variante="advertencia">
            {TEXTO_IMPEDIMENTO_CORRECCION[correccion.impedimento]}
          </Aviso>
        )}
        <div className="grid grid-cols-1 items-start gap-4 @4xl:grid-cols-2">
          <section aria-labelledby="titulo-datos" className={CLASES_TARJETA}>
            <Heading level={2} id="titulo-datos" className="text-subtitulo font-semibold">
              Propuesta
            </Heading>
            <p className="text-cuerpo break-words whitespace-pre-wrap text-texto">
              {correccion.motivo}
            </p>
            <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Dato etiqueta="Empresa">{correccion.empresa}</Dato>
              <Dato etiqueta="Operación">{TEXTO_OPERACION[correccion.operacion]}</Dato>
              {correccion.reclamoId !== null && (
                <Dato etiqueta="Caso">
                  <EnlaceTexto
                    to={`${RUTA_RECLAMOS}/${correccion.reclamoId}`}
                    className="min-h-control"
                  >
                    Ver el caso {correccion.reclamoId}
                  </EnlaceTexto>
                </Dato>
              )}
              {correccion.solicitudId !== null && (
                <Dato etiqueta="Solicitud">
                  <EnlaceTexto
                    to={`${RUTA_SOLICITUDES}/${correccion.solicitudId}`}
                    className="min-h-control"
                  >
                    Ver la solicitud {correccion.solicitudId}
                  </EnlaceTexto>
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
          <AvisosVinculo
            avisos={correccion.avisos}
            bloqueo={correccion.bloqueoAvisos}
            nota="Un aviso sin entregar no cambia la corrección, que ya está completa."
          />
        </div>
      </>
    );
  }

  return (
    <>
      <EnlaceBoton
        to={RUTA_CORRECCIONES}
        variante="texto"
        icono={ArrowLeft}
        className="-ml-3 self-start"
      >
        Volver a las correcciones
      </EnlaceBoton>
      {contenido}
    </>
  );
}
