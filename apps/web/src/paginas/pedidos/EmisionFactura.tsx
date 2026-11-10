import {
  FORMAS_PAGO,
  PLAZO_MAXIMO_DIAS,
  type DetallePedidoEmpleado,
  type FacturaEmpleado,
  type FormaPago,
} from '@almacenity/tipos';
import { useMutation } from '@tanstack/react-query';
import { FileText } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { facturarPedido } from '../../api/ventas';
import { CampoTexto } from '../../componentes/formulario/CampoTexto';
import { ErroresApi } from '../../componentes/formulario/ErroresApi';
import {
  CLASES_BOTON_PRINCIPAL,
  CLASES_BOTON_SECUNDARIO,
  CLASES_ETIQUETA,
} from '../../componentes/formulario/estilos';
import { TAMANO_ICONO } from '../../componentes/iconos';
import { clasificarErrorEdicion } from '../../pedidos/conflictos';
import { FORMAS_PAGO_ETIQUETA } from '../facturas/estados';

export const MENSAJE_PLAZO_INVALIDO = `Escribe un plazo entero de días entre 1 y ${PLAZO_MAXIMO_DIAS}`;
const PATRON_ENTERO = /^\d+$/;

function leerPlazo(texto: string): number | null {
  const limpio = texto.trim();
  if (!PATRON_ENTERO.test(limpio)) {
    return null;
  }
  const plazo = Number(limpio);
  return plazo >= 1 && plazo <= PLAZO_MAXIMO_DIAS ? plazo : null;
}

interface PropiedadesEmisionFactura {
  pedido: DetallePedidoEmpleado;
  alEmitir: (factura: FacturaEmpleado) => void;
  alConflictoVersion: (pedido: DetallePedidoEmpleado) => void;
  alConflictoEstado: (mensaje: string) => void;
}

export function EmisionFactura({
  pedido,
  alEmitir,
  alConflictoVersion,
  alConflictoEstado,
}: PropiedadesEmisionFactura) {
  const [abierta, asignarAbierta] = useState(false);
  const [formaPago, asignarFormaPago] = useState<FormaPago>('contado');
  const [plazo, asignarPlazo] = useState('');
  const [errorPlazo, asignarErrorPlazo] = useState<string | undefined>(undefined);

  const mutacion = useMutation({
    mutationFn: function (plazoDias: number | null) {
      return facturarPedido(pedido.numero, {
        formaPago,
        ...(plazoDias === null ? {} : { plazoDias }),
        versionEsperada: pedido.version,
      });
    },
    onSuccess: alEmitir,
    onError: function (error) {
      const clasificado = clasificarErrorEdicion<DetallePedidoEmpleado>(error);
      if (clasificado.tipo === 'version') {
        asignarAbierta(false);
        alConflictoVersion(clasificado.pedido);
      } else if (clasificado.tipo === 'estado') {
        asignarAbierta(false);
        alConflictoEstado(clasificado.mensaje);
      }
    },
  });

  function cerrar() {
    asignarAbierta(false);
    asignarErrorPlazo(undefined);
    mutacion.reset();
  }

  function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    let plazoDias: number | null = null;
    if (formaPago === 'financiado') {
      plazoDias = leerPlazo(plazo);
      if (plazoDias === null) {
        asignarErrorPlazo(MENSAJE_PLAZO_INVALIDO);
        return;
      }
    }
    asignarErrorPlazo(undefined);
    mutacion.mutate(plazoDias);
  }

  if (!abierta) {
    return (
      <button
        type="button"
        onClick={function () {
          asignarAbierta(true);
        }}
        className={CLASES_BOTON_PRINCIPAL}
      >
        <FileText size={TAMANO_ICONO.control} aria-hidden="true" />
        Facturar pedido
      </button>
    );
  }

  return (
    <form
      aria-label="Emitir factura"
      onSubmit={enviar}
      noValidate
      className="flex flex-col gap-4 rounded-lg border border-borde bg-superficie p-4"
    >
      <fieldset className="flex flex-col gap-2">
        <legend className={CLASES_ETIQUETA}>Forma de pago</legend>
        {FORMAS_PAGO.map(function (opcion) {
          return (
            <label key={opcion} className="flex min-h-12 items-center gap-3 text-texto">
              <input
                type="radio"
                name="forma-pago"
                value={opcion}
                checked={formaPago === opcion}
                disabled={mutacion.isPending}
                onChange={function () {
                  asignarFormaPago(opcion);
                  asignarErrorPlazo(undefined);
                }}
                className="h-5 w-5"
              />
              {FORMAS_PAGO_ETIQUETA[opcion]}
            </label>
          );
        })}
      </fieldset>
      {formaPago === 'financiado' && (
        <CampoTexto
          id="plazo-factura"
          etiqueta="Plazo en días"
          inputMode="numeric"
          autoComplete="off"
          ayuda={`Entre 1 y ${PLAZO_MAXIMO_DIAS} días. Vence al final del último día.`}
          error={errorPlazo}
          value={plazo}
          disabled={mutacion.isPending}
          onChange={function (evento) {
            asignarPlazo(evento.target.value);
          }}
        />
      )}
      <ErroresApi error={mutacion.isError ? mutacion.error : null} />
      <div className="flex flex-col gap-2 sm:flex-row">
        <button type="submit" disabled={mutacion.isPending} className={CLASES_BOTON_PRINCIPAL}>
          {mutacion.isPending ? 'Emitiendo…' : 'Emitir factura'}
        </button>
        <button
          type="button"
          disabled={mutacion.isPending}
          onClick={cerrar}
          className={CLASES_BOTON_SECUNDARIO}
        >
          Cancelar
        </button>
      </div>
    </form>
  );
}
