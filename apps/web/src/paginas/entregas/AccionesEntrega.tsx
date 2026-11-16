import type { PedidoEntrega } from '@almacenity/tipos';
import { useMutation } from '@tanstack/react-query';
import { CircleCheck, Truck } from 'lucide-react';
import { useRef, useState } from 'react';
import { entregarPedido, iniciarEntrega } from '../../api/ventas';
import { DeslizarParaConfirmar } from '../../componentes/DeslizarParaConfirmar';
import { CLASES_BOTON_PRINCIPAL } from '../../componentes/formulario/estilos';
import { TAMANO_ICONO } from '../../componentes/iconos';

export type AccionEntrega = 'iniciar' | 'entregar';

const LLAMADAS: Record<AccionEntrega, (numero: number) => Promise<PedidoEntrega>> = {
  iniciar: iniciarEntrega,
  entregar: entregarPedido,
};

const TEXTOS: Record<AccionEntrega, { boton: string; enviando: string }> = {
  iniciar: { boton: 'Iniciar reparto', enviando: 'Iniciando…' },
  entregar: { boton: 'Marcar entregado', enviando: 'Registrando entrega…' },
};

const ICONOS = { iniciar: Truck, entregar: CircleCheck };

function accionDisponible(pedido: PedidoEntrega, propio: boolean): AccionEntrega | null {
  if (!propio) {
    return null;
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
  const [intentos, asignarIntentos] = useState(0);
  const enviando = useRef(false);
  const accion = accionDisponible(pedido, propio);
  const mutacion = useMutation({
    mutationFn: function (elegida: AccionEntrega) {
      return LLAMADAS[elegida](pedido.numero);
    },
    onSuccess: function (actualizado, elegida) {
      alCompletar(elegida, actualizado);
    },
    onError: function (error, elegida) {
      if (elegida === 'entregar') {
        asignarIntentos(function (anteriores) {
          return anteriores + 1;
        });
      }
      alFallar(elegida, pedido.numero, error);
    },
    onSettled: function () {
      enviando.current = false;
    },
  });

  if (accion === null) {
    return null;
  }

  function ejecutar(elegida: AccionEntrega) {
    if (enviando.current) {
      return;
    }
    enviando.current = true;
    mutacion.mutate(elegida);
  }

  const textos = TEXTOS[accion];
  const Icono = ICONOS[accion];

  if (accion === 'entregar') {
    return (
      <DeslizarParaConfirmar
        key={intentos}
        etiqueta="Desliza para marcar entregado"
        nombre={`Marcar entregado pedido #${pedido.numero}`}
        textoEnviando={textos.enviando}
        enviando={mutacion.isPending}
        icono={Icono}
        alConfirmar={function () {
          ejecutar('entregar');
        }}
      />
    );
  }

  return (
    <button
      type="button"
      disabled={mutacion.isPending}
      aria-label={`${textos.boton} pedido #${pedido.numero}`}
      onClick={function () {
        ejecutar(accion);
      }}
      className={`${CLASES_BOTON_PRINCIPAL} w-full`}
    >
      <Icono size={TAMANO_ICONO.control} aria-hidden="true" />
      {mutacion.isPending ? textos.enviando : textos.boton}
    </button>
  );
}
