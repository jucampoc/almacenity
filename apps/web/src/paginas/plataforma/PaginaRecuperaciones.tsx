import { useQuery } from '@tanstack/react-query';
import { ChevronRight } from 'lucide-react';
import { Link, useSearchParams } from 'react-router';
import { ESTADOS_RECUPERACION, type EstadoRecuperacion } from '@almacenity/tipos';
import { clavesSoporte, listarRecuperaciones } from '../../api/soporte';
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
  RUTA_RECUPERACIONES,
  TEXTO_ESTADO_RECUPERACION,
  TEXTO_PERFIL_RECUPERACION,
  VARIANTE_ESTADO_RECUPERACION,
} from './textos';

function estadoValido(texto: string | null): EstadoRecuperacion | '' {
  return (
    ESTADOS_RECUPERACION.find(function (estado) {
      return estado === texto;
    }) ?? ''
  );
}

export function PaginaRecuperaciones() {
  useTituloDocumento('Recuperación de cuentas');
  const [parametros, asignarParametros] = useSearchParams();
  const estado = estadoValido(parametros.get('estado'));
  const pagina = Math.max(1, Math.trunc(Number(parametros.get('pagina')) || 1));
  const consulta = useQuery({
    queryKey: clavesSoporte.recuperaciones(estado, pagina),
    queryFn: function () {
      return listarRecuperaciones(estado, pagina);
    },
  });

  function navegar(siguiente: EstadoRecuperacion | '', numero: number) {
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
  } else if (consulta.data.recuperaciones.length === 0) {
    contenido = <EstadoVacio mensaje="No hay solicitudes con este filtro." />;
  } else {
    const paginas = Math.ceil(consulta.data.total / consulta.data.porPagina);
    contenido = (
      <>
        <ul className="grid grid-cols-1 items-stretch gap-4 @2xl:grid-cols-2 @5xl:grid-cols-3">
          {consulta.data.recuperaciones.map(function (solicitud) {
            return (
              <li
                key={solicitud.id}
                className="flex min-w-0 flex-col gap-3 rounded-lg border border-borde bg-superficie p-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-cuerpo-destacado font-semibold text-texto">
                    Solicitud {solicitud.id}
                  </h2>
                  <Etiqueta variante={VARIANTE_ESTADO_RECUPERACION[solicitud.estado]}>
                    {TEXTO_ESTADO_RECUPERACION[solicitud.estado]}
                  </Etiqueta>
                </div>
                <p className="break-words text-cuerpo text-texto">{solicitud.empresa}</p>
                <p className="text-cuerpo-pequeno text-texto-suave">
                  {solicitud.perfil
                    ? TEXTO_PERFIL_RECUPERACION[solicitud.perfil]
                    : 'Cuenta no disponible'}
                </p>
                <p className="text-cuerpo-pequeno text-texto-suave">
                  {formatearFechaHora(solicitud.demostradaEn)}
                </p>
                <Link
                  to={`${RUTA_RECUPERACIONES}/${solicitud.id}`}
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
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="flex flex-col gap-1">
          <h1 className="text-titulo font-bold text-texto">Recuperación de cuentas</h1>
          <p className="text-cuerpo text-texto-suave">
            Personal que perdió el acceso y ya demostró sus pruebas. Cada solicitud la aprueban dos
            personas distintas.
          </p>
        </div>
        <div className="flex flex-col gap-1 sm:w-64">
          <label htmlFor="estado-recuperacion" className={CLASES_ETIQUETA}>
            Estado
          </label>
          <select
            id="estado-recuperacion"
            value={estado}
            onChange={function (evento) {
              navegar(estadoValido(evento.target.value), 1);
            }}
            className={CLASES_CONTROL}
          >
            <option value="">Todos</option>
            {ESTADOS_RECUPERACION.map(function (opcion) {
              return (
                <option key={opcion} value={opcion}>
                  {TEXTO_ESTADO_RECUPERACION[opcion]}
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
