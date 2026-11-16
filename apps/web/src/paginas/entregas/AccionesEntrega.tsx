import type { PedidoEntrega } from '@almacenity/tipos';
import { useMutation } from '@tanstack/react-query';
import { CircleCheck, Hand, Truck } from 'lucide-react';
import { useState } from 'react';
import { aceptarEntrega, entregarPedido, iniciarEntrega } from '../../api/ventas';
import {
  CLASES_BOTON_PRINCIPAL,
  CLASES_BOTON_SECUNDARIO,
} from '../../componentes/formulario/estilos';
import { TAMANO_ICONO } from '../../componentes/iconos';

export type AccionEntrega = 'aceptar' | 'iniciar' | 'entregar';

const LLAMADAS: Record<AccionEntrega, (numero: number) => Promise<PedidoEntrega>> = {
  aceptar: aceptarEntrega,
  iniciar: iniciarEntrega,
  entregar: entregarPedido,
};

const TEXTOS: Record<AccionEntrega, { boton: string; enviando: string }> = {
  aceptar: { boton: 'Aceptar', enviando: 'Aceptando…' },
  iniciar: { boton: 'Iniciar reparto', enviando: 'Iniciando…' },
  entregar: { boton: 'Marcar entregado', enviando: 'Registrando entrega…' },
};

const ICONOS = { aceptar: Hand, iniciar: Truck, entregar: CircleCheck };

function accionDisponible(pedido: PedidoEntrega, propio: boolean): AccionEntrega | null {
  if (!propio) {
    return 'aceptar';
  }
  if (pedido.estado === 'empacado') {
    return 'iniciar';
  }
  return pedido.estado === 'en_reparto' ? 'entregar' : null;
}

interface PropiedadesAcciones {
  pedido: PedidoEntrega;
  propio: boolean;
  alCompletar: (accion: AccionEntrega, pedido: PedidoEntrega) => void;
  alFallar: (accion: AccionEntrega, numero: number, error: unknown) => void;
}

export function AccionesEntrega({ pedido, propio, alCompletar, alFallar }: PropiedadesAcciones) {
  const [confirmando, asignarConfirmando] = useState(false);
  const accion = accionDisponible(pedido, propio);
  const mutacion = useMutation({
    mutationFn: function (elegida: AccionEntrega) {
      return LLAMADAS[elegida](pedido.numero);
    },
    onSuccess: function (actualizado, elegida) {
      asignarConfirmando(false);
      alCompletar(elegida, actualizado);
    },
    onError: function (error, elegida) {
      alFallar(elegida, pedido.numero, error);
    },
  });

  if (accion === null) {
    return null;
  }

  function ejecutar(elegida: AccionEntrega) {
    if (mutacion.isPending) {
      return;
    }
    mutacion.mutate(elegida);
  }

  const textos = TEXTOS[accion];
  const Icono = ICONOS[accion];

  if (accion === 'entregar' && confirmando) {
    return (
      <div
        role="alertdialog"
        aria-labelledby={`titulo-entregar-${pedido.numero}`}
        aria-describedby={`detalle-entregar-${pedido.numero}`}
        className="flex flex-col gap-3 rounded-md border border-borde bg-fondo p-3"
      >
        <p id={`titulo-entregar-${pedido.numero}`} className="font-semibold text-texto">
          ¿Marcar el pedido #{pedido.numero} como entregado?
        </p>
        <p id={`detalle-entregar-${pedido.numero}`} className="text-cuerpo-pequeno text-texto">
          Se descontarán del inventario las unidades del pedido. No se puede deshacer.
        </p>
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            disabled={mutacion.isPending}
            onClick={function () {
              ejecutar('entregar');
            }}
            className={CLASES_BOTON_PRINCIPAL}
          >
            {mutacion.isPending ? textos.enviando : 'Confirmar entrega'}
          </button>
          <button
            type="button"
            disabled={mutacion.isPending}
            onClick={function () {
              asignarConfirmando(false);
            }}
            className={CLASES_BOTON_SECUNDARIO}
          >
            Cancelar
          </button>
        </div>
      </div>
    );
  }

  return (
    <button
      type="button"
      disabled={mutacion.isPending}
      aria-label={`${textos.boton} pedido #${pedido.numero}`}
      onClick={function () {
        if (accion === 'entregar') {
          asignarConfirmando(true);
          return;
        }
        ejecutar(accion);
      }}
      className={`${CLASES_BOTON_PRINCIPAL} w-full`}
    >
      <Icono size={TAMANO_ICONO.control} aria-hidden="true" />
      {mutacion.isPending ? textos.enviando : textos.boton}
    </button>
  );
}
