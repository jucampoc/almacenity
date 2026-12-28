import { Heading } from '@astryxdesign/core/Heading';
import { useQuery } from '@tanstack/react-query';
import { ChevronRight } from 'lucide-react';
import { useSearchParams } from 'react-router';
import { ESTADOS_CASO_RECLAMO, type EstadoCasoReclamo } from '@almacenity/tipos';
import { EnlaceTexto } from '../../componentes/formulario/EnlaceTexto';
import { clavesSoporte, listarCasos } from '../../api/soporte';
import { ControlesPaginacion } from '../../componentes/ControlesPaginacion';
import { EstadoVacio } from '../../componentes/EstadoVacio';
import { Etiqueta } from '../../componentes/Etiqueta';
import { MensajeError } from '../../componentes/MensajeError';
import { CLASES_CONTROL, CLASES_ETIQUETA } from '../../componentes/formulario/estilos';
import { formatearFechaHora } from '../../utilidades/fechas';
import { useTituloDocumento } from '../../utilidades/useTituloDocumento';
import { CargandoSoporte } from './CargandoSoporte';
import { RUTA_RECLAMOS, TEXTO_ESTADO, TEXTO_MOTIVO, VARIANTE_ESTADO } from './textos';

function estadoValido(texto: string | null): EstadoCasoReclamo | '' {
  return (
    ESTADOS_CASO_RECLAMO.find(function (estado) {
      return estado === texto;
    }) ?? ''
  );
}

export function PaginaReclamos() {
  useTituloDocumento('Reclamos de perfiles');
  const [parametros, asignarParametros] = useSearchParams();
  const estado = estadoValido(parametros.get('estado'));
  const pagina = Math.max(1, Math.trunc(Number(parametros.get('pagina')) || 1));
  const consulta = useQuery({
    queryKey: clavesSoporte.casos(estado, pagina),
    queryFn: function () {
      return listarCasos(estado, pagina);
    },
  });

  function navegar(siguiente: EstadoCasoReclamo | '', numero: number) {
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
  } else if (consulta.data.casos.length === 0) {
    contenido = <EstadoVacio mensaje="No hay casos con este filtro." />;
  } else {
    const paginas = Math.ceil(consulta.data.total / consulta.data.porPagina);
    contenido = (
      <>
        <ul className="grid grid-cols-1 items-stretch gap-4 @2xl:grid-cols-2 @5xl:grid-cols-3">
          {consulta.data.casos.map(function (caso) {
            return (
              <li
                key={caso.id}
                className="flex min-w-0 flex-col gap-3 rounded-lg border border-borde bg-superficie p-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Heading level={2} className="text-cuerpo-destacado font-semibold">
                    Caso {caso.id}
                  </Heading>
                  <Etiqueta variante={VARIANTE_ESTADO[caso.estado]}>
                    {TEXTO_ESTADO[caso.estado]}
                  </Etiqueta>
                </div>
                <p className="break-words text-cuerpo text-texto">{caso.empresa}</p>
                <p className="text-cuerpo-pequeno text-texto-suave">
                  {TEXTO_MOTIVO[caso.motivo]}.{' '}
                  {caso.conEvidencia ? 'Con prueba de control.' : 'Sin prueba de control.'}
                </p>
                <p className="text-cuerpo-pequeno text-texto-suave">
                  {formatearFechaHora(caso.creadoEn)}
                </p>
                <EnlaceTexto
                  to={`${RUTA_RECLAMOS}/${caso.id}`}
                  aria-label={`Ver el caso ${caso.id}`}
                  iconoFinal={ChevronRight}
                  className="mt-auto flex min-h-control text-boton"
                >
                  Ver caso
                </EnlaceTexto>
              </li>
            );
          })}
        </ul>
        {paginas > 1 && (
          <ControlesPaginacion
            etiqueta="Páginas de casos"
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
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="flex flex-col gap-1">
          <Heading level={1}>Reclamos de perfiles</Heading>
          <p className="text-cuerpo text-texto-suave">
            Personas que reclaman un perfil de cliente que no se pudo vincular solo.
          </p>
        </div>
        <div className="flex flex-col gap-1 sm:w-64">
          <label htmlFor="estado-caso" className={CLASES_ETIQUETA}>
            Estado
          </label>
          <select
            id="estado-caso"
            value={estado}
            onChange={function (evento) {
              navegar(estadoValido(evento.target.value), 1);
            }}
            className={CLASES_CONTROL}
          >
            <option value="">Todos</option>
            {ESTADOS_CASO_RECLAMO.map(function (opcion) {
              return (
                <option key={opcion} value={opcion}>
                  {TEXTO_ESTADO[opcion]}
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
