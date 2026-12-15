import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, TriangleAlert } from 'lucide-react';
import { Link, useNavigate, useParams } from 'react-router';
import { clavesSoporte, obtenerSolicitudSeparacion, separarVinculo } from '../../api/soporte';
import { Etiqueta } from '../../componentes/Etiqueta';
import { MensajeError } from '../../componentes/MensajeError';
import { TAMANO_ICONO } from '../../componentes/iconos';
import { formatearFechaHora } from '../../utilidades/fechas';
import { useTituloDocumento } from '../../utilidades/useTituloDocumento';
import { CargandoSoporte } from './CargandoSoporte';
import { Dato } from './Dato';
import { EnlacesCorrecciones } from './EnlacesCorrecciones';
import { FormularioDecision } from './FormularioDecision';
import {
  CLASES_TARJETA,
  PERMISO_REVISAR,
  RUTA_CORRECCIONES,
  RUTA_SOLICITUDES,
  TEXTO_ESTADO_SOLICITUD,
  TEXTO_IMPEDIMENTO_CORRECCION,
  VARIANTE_ESTADO_SOLICITUD,
  siONo,
} from './textos';
import { useOperador } from './useOperador';

export function PaginaSolicitud() {
  const { id } = useParams();
  const numero = Number(id);
  const navegar = useNavigate();
  const { permisos } = useOperador();
  useTituloDocumento(`Solicitud ${id ?? ''}`);
  const consulta = useQuery({
    queryKey: clavesSoporte.solicitud(numero),
    queryFn: function () {
      return obtenerSolicitudSeparacion(numero);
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
    const abierta = solicitud.estado === 'sin_confirmar' || solicitud.estado === 'confirmada';
    contenido = (
      <>
        <header className="flex flex-wrap items-center gap-3">
          <h1 className="text-titulo font-bold text-texto">Solicitud {solicitud.id}</h1>
          <Etiqueta variante={VARIANTE_ESTADO_SOLICITUD[solicitud.estado]}>
            {TEXTO_ESTADO_SOLICITUD[solicitud.estado]}
          </Etiqueta>
        </header>
        {abierta && solicitud.impedimento && (
          <p className="flex items-start gap-2 rounded-md bg-advertencia-suave px-4 py-3 text-cuerpo text-advertencia-texto">
            <TriangleAlert
              size={TAMANO_ICONO.control}
              className="mt-0.5 shrink-0"
              aria-hidden="true"
            />
            {TEXTO_IMPEDIMENTO_CORRECCION[solicitud.impedimento]}
          </p>
        )}
        <div className="grid grid-cols-1 items-start gap-4 @4xl:grid-cols-2">
          <section aria-labelledby="titulo-solicitud" className={CLASES_TARJETA}>
            <h2 id="titulo-solicitud" className="text-subtitulo font-semibold text-texto">
              Qué pidió la cuenta vinculada
            </h2>
            <p className="text-cuerpo text-texto">
              Dejar de estar vinculada a su perfil. El perfil queda sin cuenta, los pedidos siguen
              en él y ninguna otra cuenta lo recibe.
            </p>
            <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Dato etiqueta="Empresa">{solicitud.empresa}</Dato>
              <Dato etiqueta="Solicitada">{formatearFechaHora(solicitud.solicitadaEn)}</Dato>
              <Dato etiqueta="Se reautenticó">{formatearFechaHora(solicitud.reautenticadaEn)}</Dato>
              <Dato etiqueta="Confirmó con su correo de acceso">
                {solicitud.confirmadaEn ? formatearFechaHora(solicitud.confirmadaEn) : 'No'}
              </Dato>
              <Dato etiqueta="Presentó un segundo factor">
                {solicitud.conFactor ? 'Sí' : 'No, la cuenta no usa verificación en dos pasos'}
              </Dato>
              {solicitud.retiradaEn && (
                <Dato etiqueta="La retiró la misma cuenta">
                  {formatearFechaHora(solicitud.retiradaEn)}
                </Dato>
              )}
              <Dato etiqueta="El perfil tiene pedidos">{siONo(solicitud.conPedidos)}</Dato>
            </dl>
            <EnlacesCorrecciones filtro={{ solicitudId: solicitud.id }} />
          </section>
          {solicitud.estado === 'confirmada' &&
            solicitud.impedimento === null &&
            permisos.includes(PERMISO_REVISAR) && (
              <FormularioDecision
                titulo="Separar el vínculo"
                opciones={[
                  {
                    valor: 'separar',
                    texto: 'Separar el perfil de la cuenta que lo pidió',
                    ayuda: solicitud.conPedidos
                      ? 'El perfil tiene pedidos: otra persona debe aprobarlo antes de que cambie algo.'
                      : 'El perfil no tiene pedidos: se separa al registrar la decisión.',
                  },
                ]}
                registrar={async function (_decision, motivo) {
                  const { id: correccion } = await separarVinculo({
                    solicitudId: solicitud.id,
                    motivo,
                  });
                  void navegar(`${RUTA_CORRECCIONES}/${correccion}`, { replace: true });
                }}
              />
            )}
        </div>
      </>
    );
  }

  return (
    <>
      <Link
        to={RUTA_SOLICITUDES}
        className="flex min-h-12 items-center gap-2 self-start text-boton text-texto-primario hover:underline"
      >
        <ArrowLeft size={TAMANO_ICONO.control} aria-hidden="true" />
        Volver a las solicitudes
      </Link>
      {contenido}
    </>
  );
}
