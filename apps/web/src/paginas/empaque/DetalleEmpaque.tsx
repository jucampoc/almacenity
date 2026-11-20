import type { PedidoEmpacado, PedidoPorEmpacar } from '@almacenity/tipos';
import { useIsMutating, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft } from 'lucide-react';
import { useState } from 'react';
import { clavesVentas, empacarPedido } from '../../api/ventas';
import { ErroresApi } from '../../componentes/formulario/ErroresApi';
import { CLASES_BOTON_TEXTO } from '../../componentes/formulario/estilos';
import { TAMANO_ICONO } from '../../componentes/iconos';
import { formatearFecha } from '../../utilidades/fechas';
import { useEnvioDeslizable } from '../../utilidades/useEnvioDeslizable';
import {
  clavesMarcado,
  contarEmpacadas,
  describirAvance,
  describirFaltantes,
  esConflicto,
  lineasPendientesDeError,
} from './colaEmpaque';
import { LineaEmpaque } from './LineaEmpaque';
import { RevisionFinal } from './RevisionFinal';

interface PropiedadesDetalleEmpaque {
  pedido: PedidoPorEmpacar;
  alEmpacar: (resultado: PedidoEmpacado) => Promise<void>;
  alCambiarEstadoPedido: () => Promise<void>;
  alVolver: () => void;
}

export function DetalleEmpaque({
  pedido,
  alEmpacar,
  alCambiarEstadoPedido,
  alVolver,
}: PropiedadesDetalleEmpaque) {
  const clienteConsultas = useQueryClient();
  const [revisado, asignarRevisado] = useState(false);
  const guardandoLineas = useIsMutating({ mutationKey: clavesMarcado(pedido.numero) }) > 0;
  const total = pedido.lineas.length;
  const empacadas = contarEmpacadas(pedido);
  const completo = empacadas === total;
  const idTitulo = `pedido-empaque-${pedido.numero}`;

  if (revisado && !completo) {
    asignarRevisado(false);
  }

  const { mutacion, ejecutar, intentos } = useEnvioDeslizable({
    enviar: function () {
      return empacarPedido(pedido.numero);
    },
    alCompletar: function (resultado) {
      return alEmpacar(resultado);
    },
    alFallar: async function (error) {
      if (lineasPendientesDeError(error).length > 0) {
        asignarRevisado(false);
        await clienteConsultas.invalidateQueries({ queryKey: clavesVentas.porEmpacar });
      } else if (esConflicto(error)) {
        await alCambiarEstadoPedido();
      }
    },
  });

  const pendientesServidor = lineasPendientesDeError(mutacion.error);

  return (
    <article
      aria-labelledby={idTitulo}
      className="@container flex min-w-0 flex-col gap-4 rounded-lg border border-borde bg-superficie p-4 md:p-6"
    >
      <button
        type="button"
        onClick={alVolver}
        className={`${CLASES_BOTON_TEXTO} self-start @4xl/empaque:hidden`}
      >
        <ArrowLeft size={TAMANO_ICONO.control} aria-hidden="true" />
        Volver a la cola
      </button>
      <header className="flex flex-col gap-1">
        <div className="flex flex-wrap items-baseline justify-between gap-x-3">
          <h2 id={idTitulo} className="text-subtitulo font-bold text-texto">
            Pedido #{pedido.numero}
          </h2>
          <span className="text-cuerpo-pequeno text-texto-suave">
            {formatearFecha(pedido.fecha)}
          </span>
        </div>
        <p className="break-words text-cuerpo-destacado text-texto">{pedido.cliente.nombre}</p>
      </header>
      {pedido.nota && (
        <p className="rounded-md bg-advertencia-suave p-3 text-cuerpo-pequeno break-words text-advertencia-texto">
          <span className="font-semibold">Indicaciones: </span>
          {pedido.nota}
        </p>
      )}
      <div className="flex flex-col gap-2">
        <div
          aria-live="polite"
          className="flex flex-wrap items-baseline justify-between gap-x-3 text-cuerpo"
        >
          <span className="font-semibold text-texto">{describirAvance(empacadas, total)}</span>
          <span className={completo ? 'text-exito-texto' : 'text-texto-suave'}>
            {describirFaltantes(total - empacadas)}
          </span>
        </div>
        <div
          role="progressbar"
          aria-label={`Avance del pedido #${pedido.numero}`}
          aria-valuemin={0}
          aria-valuemax={total}
          aria-valuenow={empacadas}
          aria-valuetext={describirAvance(empacadas, total)}
          className="h-2 w-full overflow-hidden rounded-full bg-borde"
        >
          <div
            className={`h-full rounded-full ${completo ? 'bg-exito' : 'bg-primario'}`}
            style={{ width: `${total === 0 ? 0 : (empacadas / total) * 100}%` }}
          />
        </div>
      </div>
      <ul
        aria-label={`Productos del pedido #${pedido.numero}`}
        className="grid gap-3 @xl:grid-cols-2 @5xl:grid-cols-3"
      >
        {pedido.lineas.map(function (linea) {
          return (
            <LineaEmpaque
              key={linea.varianteId}
              numero={pedido.numero}
              linea={linea}
              bloqueada={mutacion.isPending}
              alCambiarEstadoPedido={alCambiarEstadoPedido}
            />
          );
        })}
      </ul>
      {pendientesServidor.length > 0 ? (
        <div
          role="alert"
          className="rounded-md bg-error-suave px-4 py-3 text-cuerpo text-error-texto"
        >
          <p className="font-semibold">El servidor indica que faltan productos por empacar:</p>
          <ul className="list-disc pl-5">
            {pendientesServidor.map(function (linea) {
              return <li key={linea.varianteId}>{linea.nombre}</li>;
            })}
          </ul>
        </div>
      ) : (
        <ErroresApi error={mutacion.error} />
      )}
      <RevisionFinal
        pedido={pedido}
        revisado={revisado}
        guardandoLineas={guardandoLineas}
        enviando={mutacion.isPending}
        intentos={intentos}
        alCambiarRevisado={function (valor) {
          asignarRevisado(valor);
          if (valor && pendientesServidor.length > 0) {
            mutacion.reset();
          }
        }}
        alConfirmar={function () {
          ejecutar();
        }}
      />
    </article>
  );
}
