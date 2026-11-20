import type { PedidoEntrega } from '@almacenity/tipos';
import { CircleCheck, Truck } from 'lucide-react';
import { entregarPedido, iniciarEntrega } from '../../api/ventas';
import { DeslizarParaConfirmar } from '../../componentes/DeslizarParaConfirmar';
import { CLASES_BOTON_PRINCIPAL } from '../../componentes/formulario/estilos';
import { TAMANO_ICONO } from '../../componentes/iconos';
import { useEnvioDeslizable } from '../../utilidades/useEnvioDeslizable';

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

function accionDisponible(pedido: PedidoEntrega): AccionEntrega | null {
  if (pedido.estado === 'empacado') {
    return 'iniciar';
  }
  return pedido.estado === 'en_reparto' ? 'entregar' : null;
}

interface PropiedadesAcciones {
  pedido: PedidoEntrega;
  alCompletar: (accion: AccionEntrega, pedido: PedidoEntrega) => void;
  alFallar: (accion: AccionEntrega, numero: number, error: unknown) => void;
}

export function AccionesEntrega({ pedido, alCompletar, alFallar }: PropiedadesAcciones) {
  const accion = accionDisponible(pedido);
  const { mutacion, ejecutar, intentos } = useEnvioDeslizable({
    enviar: function (elegida: AccionEntrega) {
      return LLAMADAS[elegida](pedido.numero);
    },
    alCompletar: function (actualizado, elegida) {
      alCompletar(elegida, actualizado);
    },
    alFallar: function (error, elegida) {
      alFallar(elegida, pedido.numero, error);
    },
  });

  if (accion === null) {
    return null;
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
