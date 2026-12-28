import type { RespuestaConfirmarTransferencia } from '@almacenity/tipos';
import { useMutation } from '@tanstack/react-query';
import { CircleCheck } from 'lucide-react';
import { useRef, useState } from 'react';
import { Boton } from '../../componentes/formulario/Boton';
import { confirmarTransferencia } from '../../api/finanzas';
import { ErroresApi } from '../../componentes/formulario/ErroresApi';
import { formatearPesos } from '../../utilidades/formato';

interface TransferenciaPorConfirmar {
  id: number;
  monto: number;
  factura: { numero: number };
  cliente: { nombre: string };
}

interface PropiedadesConfirmacionTransferencia {
  transferencia: TransferenciaPorConfirmar;
  alConfirmar: (respuesta: RespuestaConfirmarTransferencia) => void;
}

export function ConfirmacionTransferencia({
  transferencia,
  alConfirmar,
}: PropiedadesConfirmacionTransferencia) {
  const [abierta, asignarAbierta] = useState(false);
  const enviando = useRef(false);
  const idTitulo = `titulo-confirmar-transferencia-${transferencia.id}`;
  const idDetalle = `detalle-confirmar-transferencia-${transferencia.id}`;
  const factura = transferencia.factura.numero;
  const monto = formatearPesos(transferencia.monto);

  const mutacion = useMutation({
    mutationFn: function () {
      return confirmarTransferencia(transferencia.id);
    },
    onSuccess: function (respuesta) {
      asignarAbierta(false);
      alConfirmar(respuesta);
    },
    onSettled: function () {
      enviando.current = false;
    },
  });

  function confirmar() {
    if (enviando.current) {
      return;
    }
    enviando.current = true;
    mutacion.mutate();
  }

  if (!abierta) {
    return (
      <Boton
        aria-label={`Confirmar transferencia de la factura #${factura}`}
        onClick={function () {
          mutacion.reset();
          asignarAbierta(true);
        }}
        variante="principal"
        icono={CircleCheck}
        className="w-full"
      >
        Confirmar transferencia
      </Boton>
    );
  }

  const ocupado = mutacion.isPending;

  return (
    <div
      role="alertdialog"
      aria-labelledby={idTitulo}
      aria-describedby={idDetalle}
      className="flex flex-col gap-3 rounded-md border border-borde bg-fondo p-3"
    >
      <p id={idTitulo} className="font-semibold text-texto">
        ¿Confirmar la transferencia de {monto} de {transferencia.cliente.nombre} en la factura #
        {factura}?
      </p>
      <p id={idDetalle} className="text-cuerpo-pequeno text-texto">
        Se registrará el pago como recibido en las cuentas de la bodega y se descontará del saldo de
        la factura. No se puede deshacer.
      </p>
      <ErroresApi error={mutacion.isError ? mutacion.error : null} />
      <div className="grid gap-2 sm:grid-cols-2">
        <Boton disabled={ocupado} onClick={confirmar} variante="principal">
          {ocupado ? 'Confirmando…' : 'Sí, confirmar'}
        </Boton>
        <Boton
          disabled={ocupado}
          onClick={function () {
            asignarAbierta(false);
            mutacion.reset();
          }}
          variante="secundario"
        >
          Cancelar
        </Boton>
      </div>
    </div>
  );
}
