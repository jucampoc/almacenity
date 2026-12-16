import { useQuery } from '@tanstack/react-query';
import { ChevronRight } from 'lucide-react';
import { Link, useSearchParams } from 'react-router';
import {
  MOTIVOS_REVISION_AVISO,
  type AvisoEnRevision,
  type MotivoRevisionAviso,
} from '@almacenity/tipos';
import { clavesSoporte, listarAvisosEnRevision } from '../../api/soporte';
import { ControlesPaginacion } from '../../componentes/ControlesPaginacion';
import { EstadoVacio } from '../../componentes/EstadoVacio';
import { Etiqueta } from '../../componentes/Etiqueta';
import { MensajeError } from '../../componentes/MensajeError';
import { CLASES_CONTROL, CLASES_ETIQUETA } from '../../componentes/formulario/estilos';
import { TAMANO_ICONO } from '../../componentes/iconos';
import { formatearFechaHora } from '../../utilidades/fechas';
import { useTituloDocumento } from '../../utilidades/useTituloDocumento';
import { CargandoSoporte } from './CargandoSoporte';
import { ColasCorreo } from './ColasCorreo';
import { Dato } from './Dato';
import {
  RUTA_CORRECCIONES,
  RUTA_RECLAMOS,
  TEXTO_ESTADO_INTENTO,
  TEXTO_MOTIVO_REVISION,
  TEXTO_TIPO_AVISO,
} from './textos';

function motivoValido(texto: string | null): MotivoRevisionAviso | '' {
  return (
    MOTIVOS_REVISION_AVISO.find(function (motivo) {
      return motivo === texto;
    }) ?? ''
  );
}

function TarjetaAviso({ aviso }: { aviso: AvisoEnRevision }) {
  const origen =
    aviso.reclamoId === null
      ? { ruta: `${RUTA_CORRECCIONES}/${aviso.correccionId}`, texto: 'Ver la corrección' }
      : { ruta: `${RUTA_RECLAMOS}/${aviso.reclamoId}`, texto: 'Ver el caso' };
  return (
    <li className="flex min-w-0 flex-col gap-3 rounded-lg border border-borde bg-superficie p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-cuerpo-destacado font-semibold text-texto">Aviso {aviso.id}</h2>
        <Etiqueta variante="advertencia">En revisión</Etiqueta>
      </div>
      <p className="text-cuerpo text-texto">{TEXTO_MOTIVO_REVISION[aviso.motivoRevision]}</p>
      <dl className="flex flex-col gap-2">
        <Dato etiqueta="Empresa">{aviso.empresa}</Dato>
        <Dato etiqueta="Destinatario">{TEXTO_TIPO_AVISO[aviso.tipo]}</Dato>
        <Dato etiqueta="En revisión desde">{formatearFechaHora(aviso.revisionDesde)}</Dato>
        <Dato etiqueta="No enviar antes de">
          {aviso.plazoProveedorEn
            ? formatearFechaHora(aviso.plazoProveedorEn)
            : 'Sin plazo vigente'}
        </Dato>
        <Dato etiqueta="Último intento">
          {aviso.ultimoIntento
            ? `${TEXTO_ESTADO_INTENTO[aviso.ultimoIntento.estado]}, ${formatearFechaHora(aviso.ultimoIntento.iniciadoEn)}`
            : 'Todavía no se ha intentado'}
        </Dato>
        {!aviso.destinatarioVerificado && (
          <Dato etiqueta="Bloqueo">La cuenta no tiene un correo de acceso verificado</Dato>
        )}
        {aviso.reenvioDisponibleEn && (
          <Dato etiqueta="Se puede reenviar desde">
            {formatearFechaHora(aviso.reenvioDisponibleEn)}
          </Dato>
        )}
      </dl>
      <Link
        to={origen.ruta}
        aria-label={`${origen.texto} del aviso ${aviso.id}`}
        className="mt-auto flex min-h-12 items-center gap-1 text-boton text-texto-primario hover:underline"
      >
        {origen.texto}
        <ChevronRight size={TAMANO_ICONO.control} aria-hidden="true" />
      </Link>
    </li>
  );
}

export function PaginaAvisosRevision() {
  useTituloDocumento('Avisos en revisión');
  const [parametros, asignarParametros] = useSearchParams();
  const motivo = motivoValido(parametros.get('motivo'));
  const pagina = Math.max(1, Math.trunc(Number(parametros.get('pagina')) || 1));
  const consulta = useQuery({
    queryKey: clavesSoporte.avisosEnRevision(motivo, pagina),
    queryFn: function () {
      return listarAvisosEnRevision(motivo, pagina);
    },
  });

  function navegar(siguiente: MotivoRevisionAviso | '', numero: number) {
    const nuevos = new URLSearchParams();
    if (siguiente) {
      nuevos.set('motivo', siguiente);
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
  } else if (consulta.data.avisos.length === 0) {
    contenido = <EstadoVacio mensaje="No hay avisos en revisión con este filtro." />;
  } else {
    const paginas = Math.ceil(consulta.data.total / consulta.data.porPagina);
    contenido = (
      <>
        <ul className="grid grid-cols-1 items-stretch gap-4 @2xl:grid-cols-2 @5xl:grid-cols-3">
          {consulta.data.avisos.map(function (aviso) {
            return <TarjetaAviso key={aviso.id} aviso={aviso} />;
          })}
        </ul>
        {paginas > 1 && (
          <ControlesPaginacion
            etiqueta="Páginas de avisos en revisión"
            pagina={pagina}
            total={paginas}
            alCambiar={function (numero) {
              navegar(motivo, numero);
            }}
          />
        )}
      </>
    );
  }

  return (
    <>
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="flex flex-col gap-1">
          <h1 className="text-titulo font-bold text-texto">Avisos en revisión</h1>
          <p className="max-w-3xl text-cuerpo text-texto-suave">
            Correos que el sistema ya no envía solo. Abre el caso o la corrección para revisar el
            aviso y decidir qué hacer.
          </p>
        </div>
        <div className="flex flex-col gap-1 sm:w-64">
          <label htmlFor="motivo-revision" className={CLASES_ETIQUETA}>
            Motivo
          </label>
          <select
            id="motivo-revision"
            value={motivo}
            onChange={function (evento) {
              navegar(motivoValido(evento.target.value), 1);
            }}
            className={CLASES_CONTROL}
          >
            <option value="">Todos</option>
            {MOTIVOS_REVISION_AVISO.map(function (opcion) {
              return (
                <option key={opcion} value={opcion}>
                  {TEXTO_MOTIVO_REVISION[opcion]}
                </option>
              );
            })}
          </select>
        </div>
      </header>
      <ColasCorreo />
      {contenido}
    </>
  );
}
