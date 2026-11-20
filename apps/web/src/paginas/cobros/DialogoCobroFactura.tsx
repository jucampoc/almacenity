import type { RespuestaRegistrarPago } from '@almacenity/tipos';
import { useIsMutating, useQuery } from '@tanstack/react-query';
import { X } from 'lucide-react';
import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { clavesFinanzas, obtenerCobroFactura } from '../../api/finanzas';
import { TAMANO_ICONO } from '../../componentes/iconos';
import { MensajeError } from '../../componentes/MensajeError';
import { claveMutacionAbono } from './abono';
import { FormularioAbono } from './FormularioAbono';
import { HistorialPagos } from './HistorialPagos';
import { DetalleCobro, EncabezadoCobro, ResumenPrincipal } from './ResumenCobro';

type Pestana = 'abono' | 'historial';

const PESTANAS: { id: Pestana; etiqueta: string }[] = [
  { id: 'abono', etiqueta: 'Registrar abono' },
  { id: 'historial', etiqueta: 'Historial' },
];

const SELECTOR_ENFOCABLES =
  'button:not([disabled]), input:not([disabled]), textarea:not([disabled]), select:not([disabled]), [href], [tabindex]:not([tabindex="-1"])';

interface PropiedadesDialogoCobroFactura {
  numero: number;
  alCerrar: () => void;
  alRegistrar: (respuesta: RespuestaRegistrarPago) => void;
}

export function DialogoCobroFactura({
  numero,
  alCerrar,
  alRegistrar,
}: PropiedadesDialogoCobroFactura) {
  const [pestana, asignarPestana] = useState<Pestana>('abono');
  const contenedor = useRef<HTMLDivElement>(null);
  const pestanas = useRef<Record<Pestana, HTMLButtonElement | null>>({
    abono: null,
    historial: null,
  });
  const ocupado = useIsMutating({ mutationKey: claveMutacionAbono(numero) }) > 0;
  const consulta = useQuery({
    queryKey: clavesFinanzas.cobroFactura(numero),
    queryFn: function () {
      return obtenerCobroFactura(numero);
    },
  });

  useEffect(function () {
    pestanas.current.abono?.focus();
  }, []);

  function cerrar() {
    if (!ocupado) {
      alCerrar();
    }
  }

  function elegir(siguiente: Pestana) {
    asignarPestana(siguiente);
    pestanas.current[siguiente]?.focus();
  }

  function alPresionarPestana(evento: KeyboardEvent<HTMLButtonElement>) {
    if (evento.key === 'ArrowRight' || evento.key === 'ArrowLeft') {
      evento.preventDefault();
      elegir(pestana === 'abono' ? 'historial' : 'abono');
    }
  }

  function alPresionar(evento: KeyboardEvent<HTMLDivElement>) {
    if (evento.key === 'Escape') {
      evento.stopPropagation();
      cerrar();
      return;
    }
    if (evento.key !== 'Tab' || !contenedor.current) {
      return;
    }
    const enfocables = Array.from(
      contenedor.current.querySelectorAll<HTMLElement>(SELECTOR_ENFOCABLES),
    ).filter(function (elemento) {
      return !elemento.closest('[hidden]');
    });
    if (enfocables.length === 0) {
      return;
    }
    const primero = enfocables[0];
    const ultimo = enfocables[enfocables.length - 1];
    if (evento.shiftKey && document.activeElement === primero) {
      evento.preventDefault();
      ultimo.focus();
    } else if (!evento.shiftKey && document.activeElement === ultimo) {
      evento.preventDefault();
      primero.focus();
    }
  }

  let encabezado = null;
  let abono;
  let historial;
  if (consulta.isPending) {
    abono = (
      <p role="status" className="py-6 text-center text-cuerpo text-texto-suave">
        Cargando el cobro…
      </p>
    );
    historial = abono;
  } else if (consulta.isError) {
    abono = (
      <MensajeError
        error={consulta.error}
        alReintentar={function () {
          void consulta.refetch();
        }}
      />
    );
    historial = abono;
  } else {
    const cobro = consulta.data;
    let accion;
    if (cobro.saldo <= 0) {
      accion = (
        <p className="text-cuerpo-pequeno text-texto-suave">
          La factura no tiene saldo por cobrar.
        </p>
      );
    } else if (cobro.disponible <= 0) {
      accion = (
        <p className="text-cuerpo-pequeno text-texto-suave">
          Los pagos pendientes ya cubren el saldo; no se puede registrar otro cobro.
        </p>
      );
    } else {
      accion = <FormularioAbono cobro={cobro} alRegistrar={alRegistrar} alCancelar={cerrar} />;
    }
    encabezado = (
      <div className="flex flex-col gap-3">
        <EncabezadoCobro cobro={cobro} />
        <ResumenPrincipal cobro={cobro} />
      </div>
    );
    abono = (
      <div className="flex flex-col gap-4">
        <DetalleCobro cobro={cobro} />
        {accion}
      </div>
    );
    historial = <HistorialPagos pagos={cobro.pagos} />;
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4">
      <button
        type="button"
        tabIndex={-1}
        aria-hidden="true"
        disabled={ocupado}
        onClick={cerrar}
        className="absolute inset-0 bg-texto/60"
      />
      <div
        ref={contenedor}
        role="dialog"
        aria-modal="true"
        aria-label={`Cobro de la factura #${numero}`}
        onKeyDown={alPresionar}
        className="@container relative flex max-h-[92dvh] w-full max-w-2xl flex-col overflow-hidden rounded-t-lg bg-superficie shadow-dialogo sm:rounded-lg"
      >
        <div className="flex items-center justify-between gap-2 border-b border-borde pl-2">
          <div role="tablist" aria-label="Cobro" className="flex min-w-0 gap-1">
            {PESTANAS.map(function (opcion) {
              const seleccionada = opcion.id === pestana;
              return (
                <button
                  key={opcion.id}
                  ref={function (elemento) {
                    pestanas.current[opcion.id] = elemento;
                  }}
                  id={`pestana-${opcion.id}-${numero}`}
                  type="button"
                  role="tab"
                  aria-selected={seleccionada}
                  aria-controls={`panel-${opcion.id}-${numero}`}
                  tabIndex={seleccionada ? 0 : -1}
                  onClick={function () {
                    elegir(opcion.id);
                  }}
                  onKeyDown={alPresionarPestana}
                  className={
                    seleccionada
                      ? '-mb-px min-h-12 border-b-2 border-primario px-3 text-cuerpo-pequeno font-semibold text-texto'
                      : 'min-h-12 px-3 text-cuerpo-pequeno text-texto-suave hover:text-texto'
                  }
                >
                  {opcion.etiqueta}
                </button>
              );
            })}
          </div>
          <button
            type="button"
            aria-label="Cerrar"
            disabled={ocupado}
            onClick={cerrar}
            className="inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-md text-texto hover:bg-fondo disabled:text-texto-deshabilitado"
          >
            <X size={TAMANO_ICONO.nav} aria-hidden="true" />
          </button>
        </div>
        <div className="flex flex-col gap-4 overflow-y-auto p-4">
          {encabezado}
          {PESTANAS.map(function (opcion) {
            return (
              <div
                key={opcion.id}
                role="tabpanel"
                id={`panel-${opcion.id}-${numero}`}
                aria-labelledby={`pestana-${opcion.id}-${numero}`}
                hidden={opcion.id !== pestana}
              >
                {opcion.id === 'abono' ? abono : historial}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
