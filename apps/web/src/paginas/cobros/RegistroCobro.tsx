import {
  MEDIOS_PAGO,
  type CuotaReferenciaCobro,
  type FacturaPorCobrar,
  type MedioPago,
  type RespuestaRegistrarPago,
  type SolicitudRegistrarPago,
} from '@almacenity/tipos';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Wallet } from 'lucide-react';
import { useRef, useState, type FormEvent } from 'react';
import { clavesFinanzas, registrarPago } from '../../api/finanzas';
import { aCentavos } from '../../carrito/lineas';
import { CampoMonto } from '../../componentes/formulario/CampoMonto';
import { ErroresApi } from '../../componentes/formulario/ErroresApi';
import {
  CLASES_BOTON_PRINCIPAL,
  CLASES_BOTON_SECUNDARIO,
  CLASES_ERROR_CAMPO,
  CLASES_ETIQUETA,
} from '../../componentes/formulario/estilos';
import { TAMANO_ICONO } from '../../componentes/iconos';
import { generarUuid } from '../../pedidos/claveIdempotencia';
import { formatearMontoEditable, interpretarMonto } from '../../utilidades/montos';
import { CampoMotivo } from './CampoMotivo';
import { esErrorMotivoObligatorio, exigeMotivo, MAXIMO_MOTIVO } from './motivo';
import {
  CONSECUENCIAS_MEDIO,
  ETIQUETAS_MEDIO,
  MENSAJE_MEDIO_OBLIGATORIO,
  MENSAJE_MONTO_CERO,
  MENSAJE_MONTO_INVALIDO,
  MENSAJE_MOTIVO_LARGO,
  MENSAJE_MOTIVO_OBLIGATORIO,
  mensajeMontoExcedido,
} from './textos';

interface Intento {
  clave: string;
  firma: string;
}

interface PropiedadesRegistroCobro {
  factura: FacturaPorCobrar;
  referencia?: CuotaReferenciaCobro | null;
  alRegistrar: (respuesta: RespuestaRegistrarPago) => void;
  mostrarConsecuencias?: boolean;
}

export function RegistroCobro({
  factura,
  referencia = null,
  alRegistrar,
  mostrarConsecuencias = false,
}: PropiedadesRegistroCobro) {
  const [abierto, asignarAbierto] = useState(false);
  const [monto, asignarMonto] = useState('');
  const [medio, asignarMedio] = useState<MedioPago | null>(null);
  const [errorMonto, asignarErrorMonto] = useState<string | undefined>(undefined);
  const [errorMedio, asignarErrorMedio] = useState<string | undefined>(undefined);
  const [motivo, asignarMotivo] = useState('');
  const [errorMotivo, asignarErrorMotivo] = useState<string | undefined>(undefined);
  const clienteConsultas = useQueryClient();
  const actualizandoCobro = useRef(false);
  const [estaActualizandoCobro, asignarActualizandoCobro] = useState(false);
  const intento = useRef<Intento | null>(null);
  const enviando = useRef(false);
  const idMedio = `medio-cobro-${factura.numero}`;
  const conMotivo = exigeMotivo(monto, referencia);

  const mutacion = useMutation({
    mutationFn: function (solicitud: SolicitudRegistrarPago) {
      return registrarPago(factura.numero, solicitud);
    },
    onSuccess: function (respuesta) {
      intento.current = null;
      asignarAbierto(false);
      alRegistrar(respuesta);
    },
    onError: function (error) {
      if (esErrorMotivoObligatorio(error)) {
        actualizandoCobro.current = true;
        asignarActualizandoCobro(true);
        void clienteConsultas
          .invalidateQueries({ queryKey: clavesFinanzas.cobroFactura(factura.numero) })
          .finally(function () {
            actualizandoCobro.current = false;
            asignarActualizandoCobro(false);
          });
      }
    },
    onSettled: function () {
      enviando.current = false;
    },
  });

  function abrir() {
    asignarMonto(formatearMontoEditable(factura.disponible));
    asignarMedio(null);
    asignarMotivo('');
    asignarErrorMonto(undefined);
    asignarErrorMedio(undefined);
    asignarErrorMotivo(undefined);
    intento.current = null;
    mutacion.reset();
    asignarAbierto(true);
  }

  function cerrar() {
    asignarAbierto(false);
    mutacion.reset();
  }

  function validarMonto(): number | null {
    const valor = interpretarMonto(monto);
    if (valor === null) {
      asignarErrorMonto(MENSAJE_MONTO_INVALIDO);
      return null;
    }
    if (aCentavos(valor) <= 0) {
      asignarErrorMonto(MENSAJE_MONTO_CERO);
      return null;
    }
    if (aCentavos(valor) > aCentavos(factura.disponible)) {
      asignarErrorMonto(mensajeMontoExcedido(factura.disponible));
      return null;
    }
    asignarErrorMonto(undefined);
    return valor;
  }

  function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    if (enviando.current || actualizandoCobro.current) {
      return;
    }
    const valor = validarMonto();
    const motivoLimpio = conMotivo ? motivo.trim() : '';
    let mensajeMotivo: string | undefined;
    if (conMotivo && motivoLimpio === '') {
      mensajeMotivo = MENSAJE_MOTIVO_OBLIGATORIO;
    } else if (motivoLimpio.length > MAXIMO_MOTIVO) {
      mensajeMotivo = MENSAJE_MOTIVO_LARGO;
    }
    asignarErrorMedio(medio === null ? MENSAJE_MEDIO_OBLIGATORIO : undefined);
    asignarErrorMotivo(mensajeMotivo);
    if (valor === null || medio === null || mensajeMotivo) {
      return;
    }
    const firma = `${aCentavos(valor)}|${medio}|${motivoLimpio}`;
    if (!intento.current || intento.current.firma !== firma) {
      intento.current = { clave: generarUuid(), firma };
    }
    enviando.current = true;
    const solicitud: SolicitudRegistrarPago = {
      monto: valor,
      medio,
      claveIdempotencia: intento.current.clave,
    };
    if (motivoLimpio) {
      solicitud.motivo = motivoLimpio;
    }
    mutacion.mutate(solicitud);
  }

  if (!abierto) {
    return (
      <button
        type="button"
        aria-label={`Registrar cobro de la factura #${factura.numero}`}
        onClick={abrir}
        className={`${CLASES_BOTON_PRINCIPAL} w-full`}
      >
        <Wallet size={TAMANO_ICONO.control} aria-hidden="true" />
        Registrar cobro
      </button>
    );
  }

  const ocupado = mutacion.isPending;

  return (
    <form
      aria-label={`Registrar cobro de la factura #${factura.numero}`}
      onSubmit={enviar}
      noValidate
      className="flex flex-col gap-4 rounded-md border border-borde bg-fondo p-3"
    >
      <CampoMonto
        id={`monto-cobro-${factura.numero}`}
        etiqueta="Monto cobrado"
        valor={monto}
        error={errorMonto}
        deshabilitado={ocupado}
        alCambiar={function (valor) {
          asignarMonto(valor);
          asignarErrorMonto(undefined);
        }}
      />
      <fieldset
        disabled={ocupado}
        aria-describedby={errorMedio ? `${idMedio}-error` : undefined}
        className="flex flex-col gap-1"
      >
        <legend className={CLASES_ETIQUETA}>Medio de pago</legend>
        <div className="grid grid-cols-2 gap-2">
          {MEDIOS_PAGO.map(function (opcion) {
            return (
              <label key={opcion} className="flex min-h-12 items-center gap-3 text-texto">
                <input
                  type="radio"
                  name={idMedio}
                  value={opcion}
                  checked={medio === opcion}
                  onChange={function () {
                    asignarMedio(opcion);
                    asignarErrorMedio(undefined);
                  }}
                  className="h-5 w-5"
                />
                {ETIQUETAS_MEDIO[opcion]}
              </label>
            );
          })}
        </div>
        {errorMedio && (
          <p id={`${idMedio}-error`} className={CLASES_ERROR_CAMPO}>
            {errorMedio}
          </p>
        )}
        {mostrarConsecuencias && medio !== null && (
          <p aria-live="polite" className="text-cuerpo-pequeno text-texto-suave">
            {CONSECUENCIAS_MEDIO[medio]}
          </p>
        )}
      </fieldset>
      {conMotivo && referencia && (
        <CampoMotivo
          id={`motivo-cobro-${factura.numero}`}
          referencia={referencia}
          valor={motivo}
          error={errorMotivo}
          deshabilitado={ocupado}
          alCambiar={function (valor) {
            asignarMotivo(valor);
            asignarErrorMotivo(undefined);
          }}
        />
      )}
      <ErroresApi error={mutacion.isError ? mutacion.error : null} />
      <div className="grid gap-2 sm:grid-cols-2">
        <button
          type="submit"
          disabled={ocupado || estaActualizandoCobro}
          className={CLASES_BOTON_PRINCIPAL}
        >
          {ocupado
            ? 'Registrando…'
            : estaActualizandoCobro
              ? 'Actualizando cobro…'
              : 'Registrar cobro'}
        </button>
        <button
          type="button"
          disabled={ocupado}
          onClick={cerrar}
          className={CLASES_BOTON_SECUNDARIO}
        >
          Cancelar
        </button>
      </div>
    </form>
  );
}
