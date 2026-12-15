import { useQuery } from '@tanstack/react-query';
import { ChevronRight } from 'lucide-react';
import { Link, useSearchParams } from 'react-router';
import { ESTADOS_CORRECCION_VINCULO, type EstadoCorreccionVinculo } from '@almacenity/tipos';
import { clavesSoporte, listarCorrecciones } from '../../api/soporte';
import { ControlesPaginacion } from '../../componentes/ControlesPaginacion';
import { EstadoVacio } from '../../componentes/EstadoVacio';
import { Etiqueta } from '../../componentes/Etiqueta';
import { MensajeError } from '../../componentes/MensajeError';
import { CLASES_CONTROL, CLASES_ETIQUETA } from '../../componentes/formulario/estilos';
import { TAMANO_ICONO } from '../../componentes/iconos';
import { formatearFechaHora } from '../../utilidades/fechas';
import { useTituloDocumento } from '../../utilidades/useTituloDocumento';
import { CargandoSoporte } from './CargandoSoporte';
import { RUTA_CORRECCIONES, TEXTO_ESTADO_CORRECCION, VARIANTE_ESTADO_CORRECCION } from './textos';

function estadoValido(texto: string | null): EstadoCorreccionVinculo | '' {
  return (
    ESTADOS_CORRECCION_VINCULO.find(function (estado) {
      return estado === texto;
    }) ?? ''
  );
}

export function PaginaCorrecciones() {
  useTituloDocumento('Correcciones de vínculos');
  const [parametros, asignarParametros] = useSearchParams();
  const estado = estadoValido(parametros.get('estado'));
  const pagina = Math.max(1, Math.trunc(Number(parametros.get('pagina')) || 1));
  const filtro = { estado, reclamoId: null, pagina };
  const consulta = useQuery({
    queryKey: clavesSoporte.correcciones(filtro),
    queryFn: function () {
      return listarCorrecciones(filtro);
    },
  });

  function navegar(siguiente: EstadoCorreccionVinculo | '', numero: number) {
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
  } else if (consulta.data.correcciones.length === 0) {
    contenido = <EstadoVacio mensaje="No hay correcciones con este filtro." />;
  } else {
    const paginas = Math.ceil(consulta.data.total / consulta.data.porPagina);
    contenido = (
      <>
        <ul className="grid grid-cols-1 items-stretch gap-4 @2xl:grid-cols-2 @5xl:grid-cols-3">
          {consulta.data.correcciones.map(function (correccion) {
            return (
              <li
                key={correccion.id}
                className="flex min-w-0 flex-col gap-3 rounded-lg border border-borde bg-superficie p-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-cuerpo-destacado font-semibold text-texto">
                    Corrección {correccion.id}
                  </h2>
                  <Etiqueta variante={VARIANTE_ESTADO_CORRECCION[correccion.estado]}>
                    {TEXTO_ESTADO_CORRECCION[correccion.estado]}
                  </Etiqueta>
                </div>
                <p className="break-words text-cuerpo text-texto">{correccion.empresa}</p>
                <p className="text-cuerpo-pequeno text-texto-suave">
                  Caso {correccion.reclamoId}. Propuso {correccion.propuestaPor}.
                </p>
                <p className="text-cuerpo-pequeno text-texto-suave">
                  {formatearFechaHora(correccion.propuestaEn)}
                </p>
                <Link
                  to={`${RUTA_CORRECCIONES}/${correccion.id}`}
                  aria-label={`Ver la corrección ${correccion.id}`}
                  className="mt-auto flex min-h-12 items-center gap-1 text-boton text-texto-primario hover:underline"
                >
                  Ver corrección
                  <ChevronRight size={TAMANO_ICONO.control} aria-hidden="true" />
                </Link>
              </li>
            );
          })}
        </ul>
        {paginas > 1 && (
          <ControlesPaginacion
            etiqueta="Páginas de correcciones"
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
          <h1 className="text-titulo font-bold text-texto">Correcciones de vínculos</h1>
          <p className="text-cuerpo text-texto-suave">
            Operaciones excepcionales para separar un perfil de una cuenta equivocada. Se proponen
            desde un caso con prueba de control.
          </p>
        </div>
        <div className="flex flex-col gap-1 sm:w-64">
          <label htmlFor="estado-correccion" className={CLASES_ETIQUETA}>
            Estado
          </label>
          <select
            id="estado-correccion"
            value={estado}
            onChange={function (evento) {
              navegar(estadoValido(evento.target.value), 1);
            }}
            className={CLASES_CONTROL}
          >
            <option value="">Todos</option>
            {ESTADOS_CORRECCION_VINCULO.map(function (opcion) {
              return (
                <option key={opcion} value={opcion}>
                  {TEXTO_ESTADO_CORRECCION[opcion]}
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
