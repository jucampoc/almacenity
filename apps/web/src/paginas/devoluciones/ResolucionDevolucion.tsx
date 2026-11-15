import type { DetalleDevolucion, ResolucionEstadoDevolucion } from '@almacenity/tipos';
import { useMutation } from '@tanstack/react-query';
import { CircleCheck, CircleX } from 'lucide-react';
import { useState } from 'react';
import { resolverDevolucion } from '../../api/ventas';
import { ErroresApi } from '../../componentes/formulario/ErroresApi';
import {
  CLASES_BOTON_PELIGRO,
  CLASES_BOTON_PRINCIPAL,
  CLASES_BOTON_SECUNDARIO,
} from '../../componentes/formulario/estilos';
import { TAMANO_ICONO } from '../../componentes/iconos';
import { formatearPesos } from '../../utilidades/formato';

const TEXTOS: Record<
  ResolucionEstadoDevolucion,
  { titulo: string; confirmar: string; enviando: string }
> = {
  aprobada: {
    titulo: '¿Aprobar la devolución?',
    confirmar: 'Confirmar aprobación',
    enviando: 'Aprobando…',
  },
  rechazada: {
    titulo: '¿Rechazar la devolución?',
    confirmar: 'Confirmar rechazo',
    enviando: 'Rechazando…',
  },
};

function describirConsecuencia(
  devolucion: DetalleDevolucion,
  estado: ResolucionEstadoDevolucion,
): string {
  if (estado === 'rechazada') {
    return 'La devolución quedará rechazada sin crédito para el cliente. No se puede deshacer.';
  }
  const credito = devolucion.cantidad * devolucion.linea.precioUnitario;
  return `Se descontará un crédito de ${formatearPesos(credito)} del saldo de la factura del pedido #${devolucion.pedido.numero}, y la mercancía devuelta se registrará como merma. No se puede deshacer.`;
}

interface PropiedadesResolucionDevolucion {
  devolucion: DetalleDevolucion;
  alResolver: (detalle: DetalleDevolucion) => void;
}

export function ResolucionDevolucion({ devolucion, alResolver }: PropiedadesResolucionDevolucion) {
  const [confirmando, asignarConfirmando] = useState<ResolucionEstadoDevolucion | null>(null);
  const mutacion = useMutation({
    mutationFn: function (estado: ResolucionEstadoDevolucion) {
      return resolverDevolucion(devolucion.id, { estado });
    },
    onSuccess: function (detalle) {
      asignarConfirmando(null);
      alResolver(detalle);
    },
  });

  function abrir(estado: ResolucionEstadoDevolucion) {
    mutacion.reset();
    asignarConfirmando(estado);
  }

  function confirmar() {
    if (confirmando === null || mutacion.isPending) {
      return;
    }
    mutacion.mutate(confirmando);
  }

  if (confirmando === null) {
    return (
      <section aria-label="Resolver devolución" className="flex flex-wrap gap-3">
        <button
          type="button"
          onClick={function () {
            abrir('aprobada');
          }}
          className={CLASES_BOTON_PRINCIPAL}
        >
          <CircleCheck size={TAMANO_ICONO.control} aria-hidden="true" />
          Aprobar
        </button>
        <button
          type="button"
          onClick={function () {
            abrir('rechazada');
          }}
          className={CLASES_BOTON_SECUNDARIO}
        >
          <CircleX size={TAMANO_ICONO.control} aria-hidden="true" />
          Rechazar
        </button>
      </section>
    );
  }

  const textos = TEXTOS[confirmando];
  return (
    <section
      role="alertdialog"
      aria-labelledby="titulo-resolver-devolucion"
      aria-describedby="consecuencia-resolver-devolucion"
      className="flex flex-col gap-3 rounded-lg border border-borde bg-superficie p-4"
    >
      <h2
        id="titulo-resolver-devolucion"
        className="text-cuerpo-destacado font-semibold text-texto"
      >
        {textos.titulo}
      </h2>
      <p id="consecuencia-resolver-devolucion" className="text-cuerpo text-texto">
        {describirConsecuencia(devolucion, confirmando)}
      </p>
      <ErroresApi error={mutacion.error} />
      <div className="flex flex-wrap gap-3">
        <button
          type="button"
          disabled={mutacion.isPending}
          onClick={confirmar}
          className={confirmando === 'aprobada' ? CLASES_BOTON_PRINCIPAL : CLASES_BOTON_PELIGRO}
        >
          {mutacion.isPending ? textos.enviando : textos.confirmar}
        </button>
        <button
          type="button"
          disabled={mutacion.isPending}
          onClick={function () {
            asignarConfirmando(null);
            mutacion.reset();
          }}
          className={CLASES_BOTON_SECUNDARIO}
        >
          Volver
        </button>
      </div>
    </section>
  );
}
