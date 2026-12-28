import { Heading } from '@astryxdesign/core/Heading';
import type { DetalleDevolucion, ResolucionEstadoDevolucion } from '@almacenity/tipos';
import { useMutation } from '@tanstack/react-query';
import { CircleCheck, CircleX } from 'lucide-react';
import { useState } from 'react';
import { Boton } from '../../componentes/formulario/Boton';
import { resolverDevolucion } from '../../api/ventas';
import { ErroresApi } from '../../componentes/formulario/ErroresApi';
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
        <Boton
          onClick={function () {
            abrir('aprobada');
          }}
          variante="principal"
          icono={CircleCheck}
        >
          Aprobar
        </Boton>
        <Boton
          onClick={function () {
            abrir('rechazada');
          }}
          variante="secundario"
          icono={CircleX}
        >
          Rechazar
        </Boton>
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
      <Heading
        level={2}
        id="titulo-resolver-devolucion"
        className="text-cuerpo-destacado font-semibold"
      >
        {textos.titulo}
      </Heading>
      <p id="consecuencia-resolver-devolucion" className="text-cuerpo text-texto">
        {describirConsecuencia(devolucion, confirmando)}
      </p>
      <ErroresApi error={mutacion.error} />
      <div className="flex flex-wrap gap-3">
        <Boton
          disabled={mutacion.isPending}
          onClick={confirmar}
          variante={confirmando === 'aprobada' ? 'principal' : 'peligro'}
        >
          {mutacion.isPending ? textos.enviando : textos.confirmar}
        </Boton>
        <Boton
          disabled={mutacion.isPending}
          onClick={function () {
            asignarConfirmando(null);
            mutacion.reset();
          }}
          variante="secundario"
        >
          Volver
        </Boton>
      </div>
    </section>
  );
}
