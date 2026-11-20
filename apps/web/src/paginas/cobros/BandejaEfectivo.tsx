import type {
  CuadreRegistrado,
  EfectivoPendienteRepartidor,
  PagoEfectivoPendiente,
} from '@almacenity/tipos';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { ErrorApi, mensajesDeError } from '../../api/cliente';
import { clavesFinanzas, obtenerEfectivoPendiente } from '../../api/finanzas';
import { AvisoExito } from '../../componentes/AvisoExito';
import { EstadoVacio } from '../../componentes/EstadoVacio';
import { CLASES_BOTON_TEXTO } from '../../componentes/formulario/estilos';
import { MensajeError } from '../../componentes/MensajeError';
import { formatearFechaHora } from '../../utilidades/fechas';
import { formatearPesos } from '../../utilidades/formato';
import { RegistroCuadre } from './RegistroCuadre';
import { mensajeCuadreFallido, mensajeCuadreRegistrado } from './textos';

const ESTADO_CONFLICTO = 409;

function describirPagos(cantidad: number): string {
  return cantidad === 1 ? '1 pago' : `${cantidad} pagos`;
}

const PAGOS_VISIBLES = 3;

function PagoPendiente({ pago }: { pago: PagoEfectivoPendiente }) {
  return (
    <li
      aria-label={`Pago de la factura #${pago.factura.numero}`}
      className="flex min-w-0 flex-col gap-1 rounded-md border border-borde bg-superficie p-3"
    >
      <div className="flex items-start justify-between gap-3">
        <span className="min-w-0 break-words text-cuerpo text-texto">
          Factura #{pago.factura.numero} · Pedido #{pago.pedido.numero}
        </span>
        <span className="shrink-0 font-semibold text-texto tabular-nums">
          {formatearPesos(pago.monto)}
        </span>
      </div>
      <span className="break-words text-cuerpo-pequeno text-texto">{pago.cliente.nombre}</span>
      <span className="text-cuerpo-pequeno text-texto-suave">{formatearFechaHora(pago.fecha)}</span>
    </li>
  );
}

function PagosDelGrupo({ grupo }: { grupo: EfectivoPendienteRepartidor }) {
  const [expandido, asignarExpandido] = useState(false);
  const idLista = `pagos-efectivo-${grupo.repartidor.id}`;
  const sobran = grupo.pagos.length > PAGOS_VISIBLES;
  const visibles = sobran && !expandido ? grupo.pagos.slice(0, PAGOS_VISIBLES) : grupo.pagos;
  return (
    <div className="@container/pagos flex min-w-0 flex-col gap-2 rounded-md bg-fondo p-3">
      <ul
        id={idLista}
        aria-label={`Pagos en efectivo de ${grupo.repartidor.nombre}`}
        className="grid gap-2 @xl/pagos:grid-cols-2 @4xl/pagos:grid-cols-3"
      >
        {visibles.map(function (pago) {
          return <PagoPendiente key={pago.id} pago={pago} />;
        })}
      </ul>
      {sobran && (
        <button
          type="button"
          aria-expanded={expandido}
          aria-controls={idLista}
          onClick={function () {
            asignarExpandido(!expandido);
          }}
          className={`${CLASES_BOTON_TEXTO} min-h-12 self-start`}
        >
          {expandido ? 'Mostrar menos pagos' : `Ver los ${grupo.pagos.length} pagos`}
        </button>
      )}
    </div>
  );
}

interface PropiedadesTarjetaResponsable {
  grupo: EfectivoPendienteRepartidor;
  alRegistrar: (cuadre: CuadreRegistrado) => void;
  alFallar: (nombre: string, error: unknown) => void;
}

const CLASES_RESUMEN = '@2xl/grupo:col-start-1 @2xl/grupo:row-start-1';
const CLASES_PAGOS = 'min-w-0 @2xl/grupo:col-start-2 @2xl/grupo:row-span-2 @2xl/grupo:row-start-1';
const CLASES_ACCION = 'min-w-0 @2xl/grupo:col-start-1 @2xl/grupo:row-start-2';

function TarjetaResponsable({ grupo, alRegistrar, alFallar }: PropiedadesTarjetaResponsable) {
  return (
    <li
      aria-label={`Efectivo de ${grupo.repartidor.nombre}`}
      className="@container/grupo min-w-0 rounded-lg border border-borde bg-superficie p-4"
    >
      <div className="grid gap-3 @2xl/grupo:grid-cols-[minmax(15rem,20rem)_minmax(0,1fr)] @2xl/grupo:grid-rows-[auto_1fr] @2xl/grupo:gap-x-4">
        <div className={`flex flex-wrap items-start justify-between gap-2 ${CLASES_RESUMEN}`}>
          <div className="flex min-w-0 flex-col gap-1">
            <span className="text-cuerpo-pequeno text-texto-suave">Persona responsable</span>
            <h3 className="break-words text-cuerpo-destacado font-semibold text-texto">
              {grupo.repartidor.nombre}
            </h3>
            <span className="text-cuerpo-pequeno text-texto-suave">
              {describirPagos(grupo.cantidadPagos)}
            </span>
          </div>
          <div className="flex flex-col items-end">
            <span className="text-cuerpo-pequeno text-texto-suave">Monto esperado</span>
            <span className="text-precio font-bold text-texto tabular-nums">
              {formatearPesos(grupo.montoEsperado)}
            </span>
          </div>
        </div>
        <div className={CLASES_PAGOS}>
          <PagosDelGrupo grupo={grupo} />
        </div>
        <div className={CLASES_ACCION}>
          <RegistroCuadre grupo={grupo} alRegistrar={alRegistrar} alFallar={alFallar} />
        </div>
      </div>
    </li>
  );
}

export function BandejaEfectivo() {
  const clienteConsultas = useQueryClient();
  const [exito, asignarExito] = useState('');
  const [fallo, asignarFallo] = useState('');
  const consulta = useQuery({
    queryKey: clavesFinanzas.efectivoPendiente,
    queryFn: obtenerEfectivoPendiente,
  });

  function alRegistrar(cuadre: CuadreRegistrado) {
    asignarFallo('');
    asignarExito(mensajeCuadreRegistrado(cuadre));
    for (const clave of [
      clavesFinanzas.efectivoPendiente,
      clavesFinanzas.facturasPorCobrar,
      clavesFinanzas.transferenciasPendientes,
      clavesFinanzas.cuadres,
    ]) {
      void clienteConsultas.invalidateQueries({ queryKey: clave });
    }
  }

  function alFallar(nombre: string, error: unknown) {
    asignarExito('');
    if (error instanceof ErrorApi && error.estado === ESTADO_CONFLICTO) {
      asignarFallo(mensajeCuadreFallido(nombre, mensajesDeError(error)));
      void clienteConsultas.invalidateQueries({ queryKey: clavesFinanzas.todas });
    } else {
      asignarFallo('');
    }
  }

  let contenido;
  if (consulta.isPending) {
    contenido = (
      <p role="status" className="py-8 text-center text-cuerpo text-texto-suave">
        Cargando efectivo pendiente…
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
  } else if (consulta.data.repartidores.length === 0) {
    contenido = <EstadoVacio mensaje="No hay efectivo pendiente de cuadre" />;
  } else {
    contenido = (
      <ul
        aria-label="Efectivo pendiente por persona responsable"
        className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,22rem),1fr))] items-start gap-3 md:gap-4"
      >
        {consulta.data.repartidores.map(function (grupo) {
          return (
            <TarjetaResponsable
              key={grupo.repartidor.id}
              grupo={grupo}
              alRegistrar={alRegistrar}
              alFallar={alFallar}
            />
          );
        })}
      </ul>
    );
  }

  return (
    <section
      aria-labelledby="titulo-efectivo-pendiente"
      className="@container flex min-w-0 flex-col gap-4"
    >
      <h2 id="titulo-efectivo-pendiente" className="text-subtitulo font-semibold text-texto">
        Efectivo pendiente de cuadre
      </h2>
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
    </section>
  );
}
