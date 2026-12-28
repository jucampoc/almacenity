import { Heading } from '@astryxdesign/core/Heading';
import type {
  FiltroHistorialCobros,
  PagoHistorialCobro,
  RespuestaConfirmarTransferencia,
} from '@almacenity/tipos';
import { useInfiniteQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router';
import { Boton } from '../../componentes/formulario/Boton';
import { clavesFinanzas, listarHistorialCobros } from '../../api/finanzas';
import { AvisoExito } from '../../componentes/AvisoExito';
import { EstadoVacio } from '../../componentes/EstadoVacio';
import { CLASES_CONTROL, CLASES_ETIQUETA } from '../../componentes/formulario/estilos';
import { MensajeError } from '../../componentes/MensajeError';
import { formatearFechaHora } from '../../utilidades/fechas';
import { formatearPesos } from '../../utilidades/formato';
import { useTienePermiso } from '../../sesion/useTienePermiso';
import { useValorDiferido } from '../../utilidades/useValorDiferido';
import { ConfirmacionTransferencia } from './DialogoConfirmacionTransferencia';
import { invalidarTrasConfirmarTransferencia } from './confirmacionTransferencia';
import { EtiquetaEstadoPago } from './HistorialPagos';
import { MOSTRAR_TRANSFERENCIAS_PENDIENTES, PARAMETRO_MOSTRAR_HISTORIAL } from './vistas';
import { ETIQUETAS_MEDIO, mensajeTransferenciaConfirmada } from './textos';

const POR_PAGINA = 20;
const ESPERA_BUSQUEDA_MS = 300;
const MAXIMO_BUSQUEDA = 100;

type VistaHistorial = 'todos' | 'transferencias';

interface DefinicionVistaHistorial {
  id: VistaHistorial;
  etiqueta: string;
  filtro: Pick<FiltroHistorialCobros, 'medio' | 'estado'>;
  cargando: string;
  vacio: string;
  sinCoincidencias: string;
  singular: string;
  plural: string;
}

const VISTAS_HISTORIAL: Record<VistaHistorial, DefinicionVistaHistorial> = {
  todos: {
    id: 'todos',
    etiqueta: 'Todos los cobros',
    filtro: {},
    cargando: 'Cargando historial de cobros…',
    vacio: 'Aún no hay cobros registrados',
    sinCoincidencias: 'Ningún cobro coincide con',
    singular: 'cobro registrado',
    plural: 'cobros registrados',
  },
  transferencias: {
    id: 'transferencias',
    etiqueta: 'Transferencias pendientes',
    filtro: { medio: 'transferencia', estado: 'pendiente' },
    cargando: 'Cargando transferencias pendientes…',
    vacio: 'No hay transferencias pendientes',
    sinCoincidencias: 'Ninguna transferencia pendiente coincide con',
    singular: 'transferencia pendiente',
    plural: 'transferencias pendientes',
  },
};

function describirTotal(total: number, vista: DefinicionVistaHistorial): string {
  return `${total} ${total === 1 ? vista.singular : vista.plural}`;
}

interface PropiedadesTarjetaPago {
  pago: PagoHistorialCobro;
  puedeConfirmar: boolean;
  alConfirmar: (respuesta: RespuestaConfirmarTransferencia) => void;
}

function TarjetaPago({ pago, puedeConfirmar, alConfirmar }: PropiedadesTarjetaPago) {
  const confirmable =
    puedeConfirmar && pago.estado === 'pendiente' && pago.medio === 'transferencia';
  return (
    <li
      aria-label={`Cobro de ${formatearPesos(pago.monto)} en la factura #${pago.factura.numero}`}
      className="flex min-w-0 flex-col gap-2 rounded-lg border border-borde bg-superficie p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-cuerpo-destacado font-semibold text-texto tabular-nums">
          {formatearPesos(pago.monto)}
        </span>
        <EtiquetaEstadoPago estado={pago.estado} />
      </div>
      <p className="text-cuerpo-pequeno text-texto-suave">
        {ETIQUETAS_MEDIO[pago.medio]} · {formatearFechaHora(pago.fecha)}
      </p>
      <p className="break-words text-cuerpo font-semibold text-texto">{pago.cliente.nombre}</p>
      <p className="text-cuerpo-pequeno text-texto-suave">
        Factura #{pago.factura.numero} · Pedido #{pago.pedido.numero}
      </p>
      {pago.nota && (
        <p className="break-words whitespace-pre-line text-cuerpo-pequeno text-texto">
          {pago.nota}
        </p>
      )}
      {pago.motivo && (
        <p className="break-words whitespace-pre-line text-cuerpo-pequeno text-texto">
          <span className="font-semibold">Motivo:</span> {pago.motivo}
        </p>
      )}
      <p className="mt-auto break-words text-cuerpo-pequeno text-texto-suave">
        Recibido por <span className="text-texto">{pago.recibidoPor.nombre}</span>
      </p>
      {confirmable && <ConfirmacionTransferencia transferencia={pago} alConfirmar={alConfirmar} />}
    </li>
  );
}

export function BandejaHistorialCobros() {
  const clienteConsultas = useQueryClient();
  const [texto, asignarTexto] = useState('');
  const [exito, asignarExito] = useState('');
  const puedeConfirmar = useTienePermiso('pagos.confirmar');
  const consultaPropios = useTienePermiso('cobros.registrar');
  const consultaTodos = useTienePermiso('cobros.ver_todos');
  const soloTransferencias = !consultaPropios && !consultaTodos;
  const [parametros, asignarParametros] = useSearchParams();
  const vistaElegida: VistaHistorial =
    soloTransferencias ||
    parametros.get(PARAMETRO_MOSTRAR_HISTORIAL) === MOSTRAR_TRANSFERENCIAS_PENDIENTES
      ? 'transferencias'
      : 'todos';
  const vista = VISTAS_HISTORIAL[vistaElegida];

  function asignarVistaElegida(siguiente: VistaHistorial) {
    asignarParametros(
      function (anteriores) {
        const nuevos = new URLSearchParams(anteriores);
        if (siguiente === 'transferencias') {
          nuevos.set(PARAMETRO_MOSTRAR_HISTORIAL, MOSTRAR_TRANSFERENCIAS_PENDIENTES);
        } else {
          nuevos.delete(PARAMETRO_MOSTRAR_HISTORIAL);
        }
        return nuevos;
      },
      { replace: true },
    );
  }
  const busqueda = useValorDiferido(texto.trim(), ESPERA_BUSQUEDA_MS);
  const filtroConsulta: FiltroHistorialCobros = busqueda
    ? { busqueda, ...vista.filtro }
    : { ...vista.filtro };
  const claveConsulta = clavesFinanzas.listaHistorialCobros(filtroConsulta);
  const consulta = useInfiniteQuery({
    queryKey: claveConsulta,
    queryFn: function ({ pageParam }) {
      return listarHistorialCobros({ pagina: pageParam, porPagina: POR_PAGINA, ...filtroConsulta });
    },
    initialPageParam: 1,
    getNextPageParam: function (ultima) {
      return ultima.pagina < ultima.totalPaginas ? ultima.pagina + 1 : undefined;
    },
  });

  const firmaConsulta = JSON.stringify(claveConsulta);
  useEffect(
    function () {
      clienteConsultas.removeQueries({
        queryKey: clavesFinanzas.historialCobros,
        predicate: function (registro) {
          return JSON.stringify(registro.queryKey) !== firmaConsulta;
        },
      });
    },
    [firmaConsulta, clienteConsultas],
  );

  function alConfirmar(respuesta: RespuestaConfirmarTransferencia) {
    asignarExito(mensajeTransferenciaConfirmada(respuesta));
    invalidarTrasConfirmarTransferencia(clienteConsultas);
  }

  const paginas = consulta.data?.pages ?? [];
  const pagos = paginas.flatMap(function (pagina) {
    return pagina.pagos;
  });

  let contenido;
  if (consulta.isPending) {
    contenido = (
      <p role="status" className="py-8 text-center text-cuerpo text-texto-suave">
        {vista.cargando}
      </p>
    );
  } else if (consulta.isError && pagos.length === 0) {
    contenido = (
      <MensajeError
        error={consulta.error}
        alReintentar={function () {
          void consulta.refetch();
        }}
      />
    );
  } else if (pagos.length === 0 && busqueda) {
    contenido = (
      <EstadoVacio
        mensaje={`${vista.sinCoincidencias} “${busqueda}”`}
        accion={
          <Boton
            onClick={function () {
              asignarTexto('');
            }}
            variante="secundario"
          >
            Limpiar búsqueda
          </Boton>
        }
      />
    );
  } else if (pagos.length === 0) {
    contenido = <EstadoVacio mensaje={vista.vacio} />;
  } else {
    contenido = (
      <>
        <p className="text-cuerpo-pequeno text-texto-suave">
          {describirTotal(paginas[0].total, vista)}
        </p>
        <ul
          aria-label="Historial de cobros"
          className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,18rem),1fr))] gap-3"
        >
          {pagos.map(function (pago) {
            return (
              <TarjetaPago
                key={pago.id}
                pago={pago}
                puedeConfirmar={puedeConfirmar}
                alConfirmar={alConfirmar}
              />
            );
          })}
        </ul>
        {consulta.isFetchNextPageError ? (
          <MensajeError
            error={consulta.error}
            alReintentar={function () {
              void consulta.fetchNextPage();
            }}
          />
        ) : (
          consulta.hasNextPage && (
            <Boton
              disabled={consulta.isFetchingNextPage}
              onClick={function () {
                void consulta.fetchNextPage();
              }}
              variante="secundario"
              className="w-full sm:w-auto sm:self-center"
            >
              {consulta.isFetchingNextPage ? 'Cargando…' : 'Cargar más'}
            </Boton>
          )
        )}
      </>
    );
  }

  return (
    <section
      aria-labelledby="titulo-historial-cobros"
      className="@container flex min-w-0 flex-col gap-4"
    >
      <div className="flex flex-col gap-3 @3xl:flex-row @3xl:items-end @3xl:justify-between">
        <div className="flex min-w-0 flex-col gap-1">
          <Heading level={2} id="titulo-historial-cobros" className="text-subtitulo font-semibold">
            Historial de cobros
          </Heading>
          <p className="text-cuerpo-pequeno text-texto-suave">
            Cada pago registrado en las facturas, del más reciente al más antiguo.
          </p>
        </div>
        <div className="flex min-w-0 flex-col gap-1 @3xl:w-96 @3xl:shrink-0">
          <label htmlFor="busqueda-historial-cobros" className={CLASES_ETIQUETA}>
            Buscar por cliente o teléfono
          </label>
          <input
            id="busqueda-historial-cobros"
            type="search"
            autoComplete="off"
            maxLength={MAXIMO_BUSQUEDA}
            value={texto}
            onChange={function (evento) {
              asignarTexto(evento.target.value);
            }}
            className={`${CLASES_CONTROL} w-full`}
          />
        </div>
      </div>
      {soloTransferencias ? (
        <p className="text-cuerpo-pequeno text-texto-suave">
          Puedes consultar y confirmar las transferencias pendientes.
        </p>
      ) : (
        <fieldset className="flex min-w-0 flex-col gap-1">
          <legend className={CLASES_ETIQUETA}>Mostrar</legend>
          <div className="grid grid-cols-2 gap-2 @3xl:inline-grid @3xl:w-auto @3xl:grid-cols-[auto_auto]">
            {Object.values(VISTAS_HISTORIAL).map(function (opcion) {
              return (
                <label
                  key={opcion.id}
                  className="flex min-h-control items-center gap-3 rounded-md border border-borde px-3 text-cuerpo text-texto has-checked:border-primario has-checked:bg-primario-suave"
                >
                  <input
                    type="radio"
                    name="vista-historial-cobros"
                    value={opcion.id}
                    checked={vistaElegida === opcion.id}
                    onChange={function () {
                      asignarVistaElegida(opcion.id);
                    }}
                    className="h-5 w-5 shrink-0"
                  />
                  {opcion.etiqueta}
                </label>
              );
            })}
          </div>
        </fieldset>
      )}
      {exito && <AvisoExito mensaje={exito} />}
      {contenido}
    </section>
  );
}
