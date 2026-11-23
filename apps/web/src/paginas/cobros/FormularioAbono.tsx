import {
  MEDIOS_PAGO,
  type CobroFactura,
  type MedioPago,
  type RespuestaRegistrarPago,
  type SolicitudRegistrarPago,
} from '@almacenity/tipos';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { CircleAlert } from 'lucide-react';
import { useRef, useState, type FormEvent } from 'react';
import { clavesFinanzas, registrarPago } from '../../api/finanzas';
import { aCentavos } from '../../carrito/lineas';
import { CampoMonto } from '../../componentes/formulario/CampoMonto';
import { ErroresApi } from '../../componentes/formulario/ErroresApi';
import {
  CLASES_AYUDA,
  CLASES_BOTON_PRINCIPAL,
  CLASES_BOTON_SECUNDARIO,
  CLASES_BOTON_TEXTO,
  CLASES_CONTROL,
  CLASES_ERROR_CAMPO,
  CLASES_ETIQUETA,
} from '../../componentes/formulario/estilos';
import { TAMANO_ICONO } from '../../componentes/iconos';
import { generarUuid } from '../../pedidos/claveIdempotencia';
import { MAXIMO_NOTA } from '../../pedidos/conflictos';
import { formatearPesos } from '../../utilidades/formato';
import { formatearMontoEditable, interpretarMonto } from '../../utilidades/montos';
import { claveMutacionAbono } from './abono';
import { CampoMotivo } from './CampoMotivo';
import { esErrorMotivoObligatorio, exigeMotivo, MAXIMO_MOTIVO } from './motivo';
import {
  ETIQUETAS_MEDIO,
  MENSAJE_MEDIO_OBLIGATORIO,
  MENSAJE_MONTO_CERO,
  MENSAJE_MONTO_INVALIDO,
  MENSAJE_MOTIVO_LARGO,
  MENSAJE_MOTIVO_OBLIGATORIO,
  MENSAJE_NOTA_LARGA,
  mensajeMontoExcedido,
} from './textos';

interface Intento {
  clave: string;
  firma: string;
}

interface PropiedadesFormularioAbono {
  cobro: CobroFactura;
  alRegistrar: (respuesta: RespuestaRegistrarPago) => void;
  alCancelar: () => void;
}

export function FormularioAbono({ cobro, alRegistrar, alCancelar }: PropiedadesFormularioAbono) {
  const [monto, asignarMonto] = useState('');
  const [medio, asignarMedio] = useState<MedioPago | null>(null);
  const [nota, asignarNota] = useState('');
  const [motivo, asignarMotivo] = useState('');
  const [errorMotivo, asignarErrorMotivo] = useState<string | undefined>(undefined);
  const [errorMonto, asignarErrorMonto] = useState<string | undefined>(undefined);
  const [errorMedio, asignarErrorMedio] = useState<string | undefined>(undefined);
  const [errorNota, asignarErrorNota] = useState<string | undefined>(undefined);
  const clienteConsultas = useQueryClient();
  const actualizandoCobro = useRef(false);
  const [estaActualizandoCobro, asignarActualizandoCobro] = useState(false);
  const intento = useRef<Intento | null>(null);
  const enviando = useRef(false);
  const prefijo = `abono-${cobro.numero}`;
  const referencia = cobro.planCuotas?.referencia ?? null;
  const conMotivo = exigeMotivo(monto, referencia);

  const mutacion = useMutation({
    mutationKey: claveMutacionAbono(cobro.numero),
    mutationFn: function (solicitud: SolicitudRegistrarPago) {
      return registrarPago(cobro.numero, solicitud);
    },
    onSuccess: function (respuesta) {
      intento.current = null;
      alRegistrar(respuesta);
    },
    onError: function (error) {
      if (esErrorMotivoObligatorio(error)) {
        actualizandoCobro.current = true;
        asignarActualizandoCobro(true);
        void clienteConsultas
          .invalidateQueries({ queryKey: clavesFinanzas.cobroFactura(cobro.numero) })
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
    if (aCentavos(valor) > aCentavos(cobro.disponible)) {
      asignarErrorMonto(mensajeMontoExcedido(cobro.disponible));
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
    const notaLimpia = nota.trim();
    const notaValida = notaLimpia.length <= MAXIMO_NOTA;
    const motivoLimpio = conMotivo ? motivo.trim() : '';
    let mensajeMotivo: string | undefined;
    if (conMotivo && motivoLimpio === '') {
      mensajeMotivo = MENSAJE_MOTIVO_OBLIGATORIO;
    } else if (motivoLimpio.length > MAXIMO_MOTIVO) {
      mensajeMotivo = MENSAJE_MOTIVO_LARGO;
    }
    asignarErrorMedio(medio === null ? MENSAJE_MEDIO_OBLIGATORIO : undefined);
    asignarErrorNota(notaValida ? undefined : MENSAJE_NOTA_LARGA);
    asignarErrorMotivo(mensajeMotivo);
    if (valor === null || medio === null || !notaValida || mensajeMotivo) {
      return;
    }
    const firma = `${aCentavos(valor)}|${medio}|${notaLimpia}|${motivoLimpio}`;
    if (!intento.current || intento.current.firma !== firma) {
      intento.current = { clave: generarUuid(), firma };
    }
    enviando.current = true;
    const solicitud: SolicitudRegistrarPago = {
      monto: valor,
      medio,
      claveIdempotencia: intento.current.clave,
    };
    if (notaLimpia) {
      solicitud.nota = notaLimpia;
    }
    if (motivoLimpio) {
      solicitud.motivo = motivoLimpio;
    }
    mutacion.mutate(solicitud);
  }

  const ocupado = mutacion.isPending;

  return (
    <form
      aria-label={`Registrar abono de la factura #${cobro.numero}`}
      onSubmit={enviar}
      noValidate
      className="flex flex-col gap-4"
    >
      <fieldset
        disabled={ocupado}
        aria-describedby={errorMedio ? `${prefijo}-medio-error` : undefined}
        className="flex flex-col gap-1"
      >
        <legend className={CLASES_ETIQUETA}>Medio de pago</legend>
        <div className="grid grid-cols-2 gap-2">
          {MEDIOS_PAGO.map(function (opcion) {
            return (
              <label
                key={opcion}
                className="flex min-h-12 items-center gap-3 rounded-md border border-borde px-3 text-texto has-checked:border-primario has-checked:bg-primario-suave"
              >
                <input
                  type="radio"
                  name={`${prefijo}-medio`}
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
          <p id={`${prefijo}-medio-error`} className={CLASES_ERROR_CAMPO}>
            <CircleAlert size={TAMANO_ICONO.etiqueta} className="shrink-0" aria-hidden="true" />
            {errorMedio}
          </p>
        )}
      </fieldset>
      <div className="flex flex-col gap-2">
        <CampoMonto
          id={`${prefijo}-monto`}
          etiqueta="Monto cobrado"
          valor={monto}
          error={errorMonto}
          deshabilitado={ocupado}
          alCambiar={function (valor) {
            asignarMonto(valor);
            asignarErrorMonto(undefined);
          }}
        />
        <button
          type="button"
          disabled={ocupado}
          onClick={function () {
            asignarMonto(formatearMontoEditable(cobro.disponible));
            asignarErrorMonto(undefined);
          }}
          className={`${CLASES_BOTON_TEXTO} min-h-12 self-start`}
        >
          Pagar saldo disponible ({formatearPesos(cobro.disponible)})
        </button>
      </div>
      {conMotivo && referencia && (
        <CampoMotivo
          id={`${prefijo}-motivo`}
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
      <div className="flex flex-col gap-1">
        <label htmlFor={`${prefijo}-nota`} className={CLASES_ETIQUETA}>
          Nota (opcional)
        </label>
        <textarea
          id={`${prefijo}-nota`}
          rows={3}
          maxLength={MAXIMO_NOTA}
          disabled={ocupado}
          aria-invalid={errorNota ? true : undefined}
          aria-describedby={`${prefijo}-nota-ayuda${errorNota ? ` ${prefijo}-nota-error` : ''}`}
          value={nota}
          onChange={function (evento) {
            asignarNota(evento.target.value);
            asignarErrorNota(undefined);
          }}
          className={CLASES_CONTROL}
        />
        <p id={`${prefijo}-nota-ayuda`} className={`${CLASES_AYUDA} self-end`}>
          {`${nota.length}/${MAXIMO_NOTA}`}
        </p>
        {errorNota && (
          <p id={`${prefijo}-nota-error`} className={CLASES_ERROR_CAMPO}>
            <CircleAlert size={TAMANO_ICONO.etiqueta} className="shrink-0" aria-hidden="true" />
            {errorNota}
          </p>
        )}
      </div>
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
              : 'Registrar abono'}
        </button>
        <button
          type="button"
          disabled={ocupado}
          onClick={alCancelar}
          className={CLASES_BOTON_SECUNDARIO}
        >
          Cancelar
        </button>
      </div>
    </form>
  );
}
