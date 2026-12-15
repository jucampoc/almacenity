import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, ChevronRight } from 'lucide-react';
import { Link, useSearchParams } from 'react-router';
import { ESTADOS_SOLICITUD_SEPARACION, type EstadoSolicitudSeparacion } from '@almacenity/tipos';
import { clavesSoporte, listarSolicitudesSeparacion } from '../../api/soporte';
import { ControlesPaginacion } from '../../componentes/ControlesPaginacion';
import { EstadoVacio } from '../../componentes/EstadoVacio';
import { Etiqueta } from '../../componentes/Etiqueta';
import { MensajeError } from '../../componentes/MensajeError';
import { CLASES_CONTROL, CLASES_ETIQUETA } from '../../componentes/formulario/estilos';
import { TAMANO_ICONO } from '../../componentes/iconos';
import { formatearFechaHora } from '../../utilidades/fechas';
import { useTituloDocumento } from '../../utilidades/useTituloDocumento';
import { CargandoSoporte } from './CargandoSoporte';
import {
  RUTA_CORRECCIONES,
  RUTA_SOLICITUDES,
  TEXTO_ESTADO_SOLICITUD,
  VARIANTE_ESTADO_SOLICITUD,
} from './textos';

function estadoValido(texto: string | null): EstadoSolicitudSeparacion | '' {
  return (
    ESTADOS_SOLICITUD_SEPARACION.find(function (estado) {
      return estado === texto;
    }) ?? ''
  );
}

export function PaginaSolicitudes() {
  useTituloDocumento('Solicitudes de separación');
  const [parametros, asignarParametros] = useSearchParams();
  const estado = estadoValido(parametros.get('estado'));
  const pagina = Math.max(1, Math.trunc(Number(parametros.get('pagina')) || 1));
  const consulta = useQuery({
    queryKey: clavesSoporte.solicitudes(estado, pagina),
    queryFn: function () {
      return listarSolicitudesSeparacion(estado, pagina);
    },
  });

  function navegar(siguiente: EstadoSolicitudSeparacion | '', numero: number) {
    const nuevos = new URLSearchParams();
    if (siguiente) {
      nuevos.set('estado', siguiente);
    }
    if (numero > 1) {
      nuevos.set('pagina', String(numero));
    }
    asignarParametros(nuevos, { replace: true });
  }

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
  } else if (consulta.data.solicitudes.length === 0) {
    contenido = <EstadoVacio mensaje="No hay solicitudes con este filtro." />;
  } else {
    const paginas = Math.ceil(consulta.data.total / consulta.data.porPagina);
    contenido = (
      <>
        <ul className="grid grid-cols-1 items-stretch gap-4 @2xl:grid-cols-2 @5xl:grid-cols-3">
          {consulta.data.solicitudes.map(function (solicitud) {
            return (
              <li
                key={solicitud.id}
                className="flex min-w-0 flex-col gap-3 rounded-lg border border-borde bg-superficie p-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-cuerpo-destacado font-semibold text-texto">
                    Solicitud {solicitud.id}
                  </h2>
                  <Etiqueta variante={VARIANTE_ESTADO_SOLICITUD[solicitud.estado]}>
                    {TEXTO_ESTADO_SOLICITUD[solicitud.estado]}
                  </Etiqueta>
                </div>
                <p className="break-words text-cuerpo text-texto">{solicitud.empresa}</p>
                <p className="text-cuerpo-pequeno text-texto-suave">
                  Solicitada el {formatearFechaHora(solicitud.solicitadaEn)}
                </p>
                <Link
                  to={`${RUTA_SOLICITUDES}/${solicitud.id}`}
                  aria-label={`Ver la solicitud ${solicitud.id}`}
                  className="mt-auto flex min-h-12 items-center gap-1 text-boton text-texto-primario hover:underline"
                >
                  Ver solicitud
                  <ChevronRight size={TAMANO_ICONO.control} aria-hidden="true" />
                </Link>
              </li>
            );
          })}
        </ul>
        {paginas > 1 && (
          <ControlesPaginacion
            etiqueta="Páginas de solicitudes"
            pagina={pagina}
            total={paginas}
            alCambiar={function (numero) {
              navegar(estado, numero);
            }}
          />
        )}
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
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="flex flex-col gap-1">
          <h1 className="text-titulo font-bold text-texto">Solicitudes de separación</h1>
          <p className="text-cuerpo text-texto-suave">
            Las pide la cuenta vinculada al perfil. Solo se atienden cuando las confirma con su
            correo de acceso.
          </p>
        </div>
        <div className="flex flex-col gap-1 sm:w-64">
          <label htmlFor="estado-solicitud" className={CLASES_ETIQUETA}>
            Estado
          </label>
          <select
            id="estado-solicitud"
            value={estado}
            onChange={function (evento) {
              navegar(estadoValido(evento.target.value), 1);
            }}
            className={CLASES_CONTROL}
          >
            <option value="">Todos</option>
            {ESTADOS_SOLICITUD_SEPARACION.map(function (opcion) {
              return (
                <option key={opcion} value={opcion}>
                  {TEXTO_ESTADO_SOLICITUD[opcion]}
                </option>
              );
            })}
          </select>
        </div>
      </header>
      {contenido}
    </>
  );
}
