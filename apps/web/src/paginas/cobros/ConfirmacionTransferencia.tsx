import type { RespuestaConfirmarTransferencia } from '@almacenity/tipos';
import { useMutation } from '@tanstack/react-query';
import { CircleCheck } from 'lucide-react';
import { useRef, useState } from 'react';
import { confirmarTransferencia } from '../../api/finanzas';
import { ErroresApi } from '../../componentes/formulario/ErroresApi';
import {
  CLASES_BOTON_PRINCIPAL,
  CLASES_BOTON_SECUNDARIO,
} from '../../componentes/formulario/estilos';
import { TAMANO_ICONO } from '../../componentes/iconos';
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
      <button
        type="button"
        aria-label={`Confirmar transferencia de la factura #${factura}`}
        onClick={function () {
          mutacion.reset();
          asignarAbierta(true);
        }}
        className={`${CLASES_BOTON_PRINCIPAL} w-full`}
      >
        <CircleCheck size={TAMANO_ICONO.control} aria-hidden="true" />
        Confirmar transferencia
      </button>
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
        <button
          type="button"
          disabled={ocupado}
          onClick={confirmar}
          className={CLASES_BOTON_PRINCIPAL}
        >
          {ocupado ? 'Confirmando…' : 'Sí, confirmar'}
        </button>
        <button
          type="button"
          disabled={ocupado}
          onClick={function () {
            asignarAbierta(false);
            mutacion.reset();
          }}
          className={CLASES_BOTON_SECUNDARIO}
        >
          Cancelar
        </button>
      </div>
    </div>
  );
}
