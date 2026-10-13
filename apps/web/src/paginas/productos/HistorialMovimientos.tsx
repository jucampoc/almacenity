import { useInfiniteQuery } from '@tanstack/react-query';
import { useState } from 'react';
import {
  TIPOS_MOVIMIENTO,
  type FiltroMovimientos,
  type MovimientoHistorial,
  type ProductoDetalle,
  type TipoMovimiento,
} from '@almacenity/tipos';
import { clavesInventario, listarMovimientos } from '../../api/inventario';
import { EstadoVacio } from '../../componentes/EstadoVacio';
import { Etiqueta, type VarianteEtiqueta } from '../../componentes/Etiqueta';
import { MensajeError } from '../../componentes/MensajeError';
import { CampoSelector } from '../../componentes/formulario/CampoSelector';
import {
  CLASES_BOTON_SECUNDARIO,
  CLASES_BOTON_TEXTO,
  CLASES_CONTROL,
  CLASES_ETIQUETA,
} from '../../componentes/formulario/estilos';
import { formatearFechaHora, hoyEnZona } from '../../utilidades/fechas';
import { formatearPesos } from '../../utilidades/formato';

const TIPOS: Record<TipoMovimiento, { texto: string; variante: VarianteEtiqueta }> = {
  entrada: { texto: 'Entrada', variante: 'exito' },
  salida: { texto: 'Salida', variante: 'peligro' },
  ajuste: { texto: 'Ajuste', variante: 'neutra' },
  devolucion: { texto: 'Devolución', variante: 'advertencia' },
  merma: { texto: 'Merma', variante: 'peligro' },
};

const MENSAJE_RANGO_INVALIDO = 'La fecha desde no puede ser posterior a la fecha hasta';

interface Filtros {
  varianteId: string;
  tipo: string;
  desde: string;
  hasta: string;
}

const SIN_FILTROS: Filtros = { varianteId: '', tipo: '', desde: '', hasta: '' };

function aFiltroConsulta(filtros: Filtros): FiltroMovimientos {
  const filtro: FiltroMovimientos = {};
  if (filtros.varianteId) {
    filtro.varianteId = Number(filtros.varianteId);
  }
  if (filtros.tipo) {
    filtro.tipo = filtros.tipo as TipoMovimiento;
  }
  if (filtros.desde) {
    filtro.desde = filtros.desde;
  }
  if (filtros.hasta) {
    filtro.hasta = filtros.hasta;
  }
  return filtro;
}

function presentarMovimiento(movimiento: MovimientoHistorial) {
  const positiva = movimiento.cantidad > 0;
  return {
    fecha: formatearFechaHora(movimiento.fecha),
    tipo: TIPOS[movimiento.tipo],
    variante: movimiento.variante?.nombre ?? null,
    cantidad: positiva ? `+${movimiento.cantidad}` : `−${Math.abs(movimiento.cantidad)}`,
    claseCantidad: positiva ? 'text-exito-texto' : 'text-error-texto',
    stock: movimiento.stockResultante,
    costo: movimiento.costoUnitario === null ? '—' : formatearPesos(movimiento.costoUnitario),
    usuario: movimiento.usuario.nombre,
    esBot: movimiento.origen === 'bot',
    motivo: movimiento.motivo ?? '—',
  };
}

interface PropiedadesUsuario {
  nombre: string;
  esBot: boolean;
}

function Usuario({ nombre, esBot }: PropiedadesUsuario) {
  return (
    <span className="inline-flex items-center gap-1">
      {nombre}
      {esBot && <Etiqueta variante="neutra">Bot</Etiqueta>}
    </span>
  );
}

interface PropiedadesListado {
  movimientos: MovimientoHistorial[];
  conVariante: boolean;
}

function ListadoMovimientos({ movimientos, conVariante }: PropiedadesListado) {
  const presentados = movimientos.map(function (movimiento) {
    return { id: movimiento.id, datos: presentarMovimiento(movimiento) };
  });

  return (
    <>
      <ul aria-label="Movimientos" className="flex flex-col gap-2 md:hidden">
        {presentados.map(function ({ id, datos }) {
          return (
            <li
              key={id}
              className="flex flex-col gap-1 rounded-md border border-borde p-3 text-cuerpo-pequeno"
            >
              <div className="flex items-center justify-between gap-2">
                <Etiqueta variante={datos.tipo.variante}>{datos.tipo.texto}</Etiqueta>
                <span className={`text-cuerpo font-semibold ${datos.claseCantidad}`}>
                  {datos.cantidad}
                </span>
              </div>
              <span className="text-texto-suave">{datos.fecha}</span>
              {conVariante && datos.variante && (
                <span className="text-texto">Variante: {datos.variante}</span>
              )}
              <span className="text-texto">
                Stock resultante: {datos.stock} · Costo: {datos.costo}
              </span>
              <span className="text-texto">
                <Usuario nombre={datos.usuario} esBot={datos.esBot} />
              </span>
              <span className="text-texto-suave">{datos.motivo}</span>
            </li>
          );
        })}
      </ul>
      <table className="hidden w-full text-left text-cuerpo-pequeno md:table">
        <thead className="bg-fondo text-texto-suave">
          <tr>
            <th className="px-3 py-2 font-medium">Fecha</th>
            <th className="px-3 py-2 font-medium">Tipo</th>
            {conVariante && <th className="px-3 py-2 font-medium">Variante</th>}
            <th className="px-3 py-2 text-right font-medium">Cantidad</th>
            <th className="px-3 py-2 text-right font-medium">Stock</th>
            <th className="px-3 py-2 text-right font-medium">Costo</th>
            <th className="px-3 py-2 font-medium">Usuario</th>
            <th className="px-3 py-2 font-medium">Motivo</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-borde">
          {presentados.map(function ({ id, datos }) {
            return (
              <tr key={id}>
                <td className="px-3 py-2 text-texto-suave">{datos.fecha}</td>
                <td className="px-3 py-2">
                  <Etiqueta variante={datos.tipo.variante}>{datos.tipo.texto}</Etiqueta>
                </td>
                {conVariante && <td className="px-3 py-2">{datos.variante ?? '—'}</td>}
                <td className={`px-3 py-2 text-right font-semibold ${datos.claseCantidad}`}>
                  {datos.cantidad}
                </td>
                <td className="px-3 py-2 text-right">{datos.stock}</td>
                <td className="px-3 py-2 text-right">{datos.costo}</td>
                <td className="px-3 py-2">
                  <Usuario nombre={datos.usuario} esBot={datos.esBot} />
                </td>
                <td className="px-3 py-2 text-texto-suave">{datos.motivo}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </>
  );
}

interface PropiedadesHistorial {
  producto: ProductoDetalle;
}

export function HistorialMovimientos({ producto }: PropiedadesHistorial) {
  const [abierto, asignarAbierto] = useState(false);
  const [filtros, asignarFiltros] = useState<Filtros>(SIN_FILTROS);
  const rangoInvalido =
    filtros.desde !== '' && filtros.hasta !== '' && filtros.desde > filtros.hasta;
  const hayFiltros = Object.values(filtros).some(function (valor) {
    return valor !== '';
  });
  const filtroConsulta = aFiltroConsulta(filtros);
  const hoy = hoyEnZona();

  const consulta = useInfiniteQuery({
    queryKey: clavesInventario.movimientosProducto(producto.id, filtroConsulta),
    queryFn: function ({ pageParam }) {
      return listarMovimientos(
        producto.id,
        pageParam ? { ...filtroConsulta, cursor: pageParam } : filtroConsulta,
      );
    },
    initialPageParam: null as string | null,
    getNextPageParam: function (ultima) {
      return ultima.siguienteCursor;
    },
    enabled: abierto && !rangoInvalido,
  });

  function cambiarFiltro(nombre: keyof Filtros, valor: string) {
    asignarFiltros(function (anteriores) {
      return { ...anteriores, [nombre]: valor };
    });
  }

  const movimientos = (consulta.data?.pages ?? []).flatMap(function (pagina) {
    return pagina.movimientos;
  });

  let contenido = null;
  if (!rangoInvalido && consulta.isPending) {
    contenido = (
      <p role="status" className="text-cuerpo-pequeno text-texto-suave">
        Cargando movimientos…
      </p>
    );
  } else if (!rangoInvalido && consulta.isError) {
    contenido = (
      <MensajeError
        error={consulta.error}
        alReintentar={function () {
          void consulta.refetch();
        }}
      />
    );
  } else if (!rangoInvalido && movimientos.length === 0) {
    contenido = (
      <EstadoVacio
        mensaje={hayFiltros ? 'No hay movimientos con estos filtros' : 'No hay movimientos'}
      />
    );
  } else if (!rangoInvalido) {
    contenido = (
      <>
        <ListadoMovimientos movimientos={movimientos} conVariante={producto.manejaVariantes} />
        {consulta.hasNextPage && (
          <button
            type="button"
            disabled={consulta.isFetchingNextPage}
            onClick={function () {
              void consulta.fetchNextPage();
            }}
            className={`${CLASES_BOTON_SECUNDARIO} self-center`}
          >
            {consulta.isFetchingNextPage ? 'Cargando…' : 'Cargar más'}
          </button>
        )}
      </>
    );
  }

  return (
    <section
      aria-labelledby="titulo-historial-movimientos"
      className="flex flex-col gap-3 rounded-lg bg-superficie p-4 border border-borde md:p-6"
    >
      <h2
        id="titulo-historial-movimientos"
        className="text-cuerpo-destacado font-semibold text-texto"
      >
        Movimientos
      </h2>
      <button
        type="button"
        aria-expanded={abierto}
        aria-controls="panel-historial-movimientos"
        onClick={function () {
          asignarAbierto(!abierto);
        }}
        className={`${CLASES_BOTON_TEXTO} -ml-2 self-start`}
      >
        {abierto ? 'Ocultar historial de movimientos' : 'Ver historial de movimientos'}
      </button>
      {abierto && (
        <div id="panel-historial-movimientos" className="flex flex-col gap-3">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {producto.manejaVariantes && (
              <CampoSelector
                id="filtro-variante"
                etiqueta="Variante"
                value={filtros.varianteId}
                onChange={function (evento) {
                  cambiarFiltro('varianteId', evento.target.value);
                }}
              >
                <option value="">Todas</option>
                {producto.variantes.map(function (variante) {
                  return (
                    <option key={variante.id} value={variante.id}>
                      {variante.nombre}
                    </option>
                  );
                })}
              </CampoSelector>
            )}
            <CampoSelector
              id="filtro-tipo"
              etiqueta="Tipo"
              value={filtros.tipo}
              onChange={function (evento) {
                cambiarFiltro('tipo', evento.target.value);
              }}
            >
              <option value="">Todos</option>
              {TIPOS_MOVIMIENTO.map(function (tipo) {
                return (
                  <option key={tipo} value={tipo}>
                    {TIPOS[tipo].texto}
                  </option>
                );
              })}
            </CampoSelector>
            <div className="flex flex-col gap-1">
              <label htmlFor="filtro-desde" className={CLASES_ETIQUETA}>
                Desde
              </label>
              <input
                id="filtro-desde"
                type="date"
                max={hoy}
                aria-invalid={rangoInvalido ? true : undefined}
                aria-describedby={rangoInvalido ? 'filtro-desde-error' : undefined}
                value={filtros.desde}
                onChange={function (evento) {
                  cambiarFiltro('desde', evento.target.value);
                }}
                className={CLASES_CONTROL}
              />
              {rangoInvalido && (
                <p id="filtro-desde-error" className="text-cuerpo-pequeno text-error-texto">
                  {MENSAJE_RANGO_INVALIDO}
                </p>
              )}
            </div>
            <div className="flex flex-col gap-1">
              <label htmlFor="filtro-hasta" className={CLASES_ETIQUETA}>
                Hasta
              </label>
              <input
                id="filtro-hasta"
                type="date"
                max={hoy}
                value={filtros.hasta}
                onChange={function (evento) {
                  cambiarFiltro('hasta', evento.target.value);
                }}
                className={CLASES_CONTROL}
              />
            </div>
          </div>
          {hayFiltros && (
            <button
              type="button"
              onClick={function () {
                asignarFiltros(SIN_FILTROS);
              }}
              className={`${CLASES_BOTON_TEXTO} -ml-2 self-start`}
            >
              Limpiar filtros
            </button>
          )}
          <p aria-live="polite" className="sr-only">
            {consulta.isSuccess && !rangoInvalido
              ? `${movimientos.length} ${movimientos.length === 1 ? 'movimiento mostrado' : 'movimientos mostrados'}`
              : ''}
          </p>
          {contenido}
        </div>
      )}
    </section>
  );
}
