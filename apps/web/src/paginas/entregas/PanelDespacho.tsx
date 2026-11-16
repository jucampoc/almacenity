import type { PedidoAsignacion, PedidoEntrega, RepartidorDespacho } from '@almacenity/tipos';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { ErrorApi, mensajesDeError } from '../../api/cliente';
import {
  asignarEntrega,
  clavesVentas,
  invalidarListasVentas,
  obtenerDespachoEntregas,
} from '../../api/ventas';
import { AvisoExito } from '../../componentes/AvisoExito';
import { EstadoVacio } from '../../componentes/EstadoVacio';
import { EtiquetaEstadoPedido } from '../../componentes/EtiquetaEstadoPedido';
import {
  CLASES_AYUDA,
  CLASES_BOTON_PRINCIPAL,
  CLASES_BOTON_SECUNDARIO,
  CLASES_CONTROL,
  CLASES_ETIQUETA,
} from '../../componentes/formulario/estilos';
import { MensajeError } from '../../componentes/MensajeError';
import { ProductosEntrega } from './ProductosEntrega';

const ESTADOS_QUE_REFRESCAN = [400, 409];

interface Manejadores {
  alCompletar: (mensaje: string) => void;
  alFallar: (numero: number, error: unknown) => void;
}

interface PropiedadesControles extends Manejadores {
  numero: number;
  actual: RepartidorDespacho | null;
  repartidores: RepartidorDespacho[];
}

function mensajeExito(
  numero: number,
  anterior: RepartidorDespacho | null,
  resultado: PedidoAsignacion,
): string {
  if (!resultado.repartidor) {
    return `El pedido #${numero} quedó sin asignar`;
  }
  const accion = anterior ? 'reasignado' : 'asignado';
  return `Pedido #${numero} ${accion} a ${resultado.repartidor.nombre}`;
}

function ControlesAsignacion({
  numero,
  actual,
  repartidores,
  alCompletar,
  alFallar,
}: PropiedadesControles) {
  const [elegido, asignarElegido] = useState(actual ? String(actual.id) : '');
  const enviando = useRef(false);
  const mutacion = useMutation({
    mutationFn: function (repartidorId: number | null) {
      return asignarEntrega(numero, repartidorId);
    },
    onSuccess: function (resultado) {
      alCompletar(mensajeExito(numero, actual, resultado));
    },
    onError: function (error) {
      alFallar(numero, error);
    },
    onSettled: function () {
      enviando.current = false;
    },
  });

  function enviar(repartidorId: number | null) {
    if (enviando.current) {
      return;
    }
    enviando.current = true;
    mutacion.mutate(repartidorId);
  }

  const opciones =
    actual &&
    !repartidores.some(function (repartidor) {
      return repartidor.id === actual.id;
    })
      ? [{ id: actual.id, nombre: `${actual.nombre} (no disponible)` }, ...repartidores]
      : repartidores;
  const idSelector = `repartidor-pedido-${numero}`;
  const idAyuda = `ayuda-repartidor-pedido-${numero}`;
  const sinOpciones = opciones.length === 0;
  const ocupado = mutacion.isPending;
  const mismoRepartidor = actual !== null && elegido === String(actual.id);

  return (
    <div className="flex flex-col gap-3 border-t border-borde pt-3">
      {actual && (
        <p className="text-cuerpo text-texto">
          Repartidor: <span className="font-semibold">{actual.nombre}</span>
        </p>
      )}
      <div className="flex flex-col gap-1">
        <label htmlFor={idSelector} className={CLASES_ETIQUETA}>
          {actual ? 'Cambiar repartidor' : 'Repartidor'}
        </label>
        <select
          id={idSelector}
          value={elegido}
          disabled={ocupado || sinOpciones}
          aria-describedby={sinOpciones ? idAyuda : undefined}
          onChange={function (evento) {
            asignarElegido(evento.target.value);
          }}
          className={`${CLASES_CONTROL} w-full`}
        >
          {!actual && (
            <option value="" disabled>
              Elige un repartidor
            </option>
          )}
          {opciones.map(function (repartidor) {
            return (
              <option key={repartidor.id} value={repartidor.id}>
                {repartidor.nombre}
              </option>
            );
          })}
        </select>
        {sinOpciones && (
          <p id={idAyuda} className={CLASES_AYUDA}>
            No hay repartidores disponibles
          </p>
        )}
      </div>
      <div className={`grid gap-2 ${actual ? 'sm:grid-cols-2' : ''}`}>
        <button
          type="button"
          disabled={ocupado || elegido === '' || mismoRepartidor}
          aria-label={`${actual ? 'Reasignar' : 'Asignar'} pedido #${numero}`}
          onClick={function () {
            enviar(Number(elegido));
          }}
          className={CLASES_BOTON_PRINCIPAL}
        >
          {ocupado ? 'Guardando…' : actual ? 'Reasignar' : 'Asignar'}
        </button>
        {actual && (
          <button
            type="button"
            disabled={ocupado}
            aria-label={`Quitar asignación del pedido #${numero}`}
            onClick={function () {
              enviar(null);
            }}
            className={CLASES_BOTON_SECUNDARIO}
          >
            Quitar asignación
          </button>
        )}
      </div>
    </div>
  );
}

interface PropiedadesTarjeta extends Manejadores {
  pedido: PedidoEntrega;
  repartidor: RepartidorDespacho | null;
  repartidores: RepartidorDespacho[];
}

function TarjetaDespacho({
  pedido,
  repartidor,
  repartidores,
  alCompletar,
  alFallar,
}: PropiedadesTarjeta) {
  return (
    <li
      aria-label={`Pedido #${pedido.numero}`}
      className="flex flex-col gap-3 rounded-lg border border-borde bg-superficie p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-subtitulo font-semibold text-texto">Pedido #{pedido.numero}</h3>
        <EtiquetaEstadoPedido estado={pedido.estado} interna />
      </div>
      <div className="flex flex-col gap-1">
        <p className="break-words text-cuerpo-destacado font-medium text-texto">
          {pedido.cliente.nombre}
        </p>
        <p className="break-words text-cuerpo text-texto">{pedido.cliente.direccion}</p>
      </div>
      {pedido.nota && (
        <div className="flex flex-col gap-0.5 rounded-md bg-advertencia-suave px-3 py-2">
          <span className="text-cuerpo-pequeno font-semibold text-advertencia-texto">
            Indicaciones
          </span>
          <p className="break-words whitespace-pre-line text-cuerpo text-advertencia-texto">
            {pedido.nota}
          </p>
        </div>
      )}
      <ProductosEntrega numero={pedido.numero} lineas={pedido.lineas} />
      {pedido.estado === 'empacado' ? (
        <ControlesAsignacion
          key={repartidor ? repartidor.id : 'sin-asignar'}
          numero={pedido.numero}
          actual={repartidor}
          repartidores={repartidores}
          alCompletar={alCompletar}
          alFallar={alFallar}
        />
      ) : (
        <div className="flex flex-col gap-1 border-t border-borde pt-3">
          <p className="text-cuerpo text-texto">
            Repartidor: <span className="font-semibold">{repartidor?.nombre}</span>
          </p>
          <p className={CLASES_AYUDA}>El pedido ya salió a reparto; no se puede cambiar.</p>
        </div>
      )}
    </li>
  );
}

interface PropiedadesGrupo extends Manejadores {
  id: string;
  titulo: string;
  vacio: string;
  pedidos: { pedido: PedidoEntrega; repartidor: RepartidorDespacho | null }[];
  repartidores: RepartidorDespacho[];
}

function GrupoDespacho({
  id,
  titulo,
  vacio,
  pedidos,
  repartidores,
  alCompletar,
  alFallar,
}: PropiedadesGrupo) {
  return (
    <section aria-labelledby={id} className="flex flex-col gap-3">
      <h2 id={id} className="text-subtitulo font-semibold text-texto">
        {titulo} <span className="text-texto-suave">({pedidos.length})</span>
      </h2>
      {pedidos.length === 0 ? (
        <EstadoVacio mensaje={vacio} />
      ) : (
        <ul aria-label={titulo} className="flex flex-col gap-3">
          {pedidos.map(function ({ pedido, repartidor }) {
            return (
              <TarjetaDespacho
                key={pedido.numero}
                pedido={pedido}
                repartidor={repartidor}
                repartidores={repartidores}
                alCompletar={alCompletar}
                alFallar={alFallar}
              />
            );
          })}
        </ul>
      )}
    </section>
  );
}

export function PanelDespacho() {
  const clienteConsultas = useQueryClient();
  const [exito, asignarExito] = useState('');
  const [fallo, asignarFallo] = useState('');
  const consulta = useQuery({
    queryKey: clavesVentas.despachoEntregas,
    queryFn: obtenerDespachoEntregas,
  });

  function alCompletar(mensaje: string) {
    asignarFallo('');
    asignarExito(mensaje);
    void invalidarListasVentas(clienteConsultas);
  }

  function alFallar(numero: number, error: unknown) {
    asignarExito('');
    asignarFallo(
      `No se pudo cambiar el repartidor del pedido #${numero}: ${mensajesDeError(error).join(' ')}`,
    );
    if (error instanceof ErrorApi && ESTADOS_QUE_REFRESCAN.includes(error.estado)) {
      void clienteConsultas.invalidateQueries({ queryKey: clavesVentas.despachoEntregas });
    }
  }

  let contenido;
  if (consulta.isPending) {
    contenido = (
      <p role="status" className="py-8 text-center text-cuerpo text-texto-suave">
        Cargando despacho…
      </p>
    );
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
    const datos = consulta.data;
    contenido = (
      <>
        <GrupoDespacho
          id="titulo-sin-asignar"
          titulo="Sin asignar"
          vacio="No hay pedidos empacados sin repartidor"
          pedidos={datos.sinAsignar.map(function (pedido) {
            return { pedido, repartidor: null };
          })}
          repartidores={datos.repartidores}
          alCompletar={alCompletar}
          alFallar={alFallar}
        />
        <GrupoDespacho
          id="titulo-asignados"
          titulo="Asignados"
          vacio="No hay pedidos asignados"
          pedidos={datos.asignados.map(function (pedido) {
            return { pedido, repartidor: pedido.repartidor };
          })}
          repartidores={datos.repartidores}
          alCompletar={alCompletar}
          alFallar={alFallar}
        />
      </>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      {exito && <AvisoExito mensaje={exito} />}
      {fallo && (
        <p
          role="alert"
          className="rounded-md bg-error-suave px-4 py-3 text-cuerpo text-error-texto"
        >
          {fallo}
        </p>
      )}
      {contenido}
    </div>
  );
}
