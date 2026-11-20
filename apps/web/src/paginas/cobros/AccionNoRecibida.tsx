import type { DetalleExcepcionPago, SolicitudAccionExcepcionPago } from '@almacenity/tipos';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { CircleAlert } from 'lucide-react';
import { useRef, useState, type FormEvent } from 'react';
import { ErrorApi } from '../../api/cliente';
import { clavesFinanzas, ejecutarAccionExcepcionPago } from '../../api/finanzas';
import { ErroresApi } from '../../componentes/formulario/ErroresApi';
import {
  CLASES_AYUDA,
  CLASES_BOTON_PELIGRO,
  CLASES_BOTON_SECUNDARIO,
  CLASES_CONTROL,
  CLASES_ERROR_CAMPO,
  CLASES_ETIQUETA,
} from '../../componentes/formulario/estilos';
import { TAMANO_ICONO } from '../../componentes/iconos';
import { generarUuid } from '../../pedidos/claveIdempotencia';
import { formatearPesos } from '../../utilidades/formato';
import { errorFechaHecho, instanteDeCampo, valorCampoFechaHora } from './fechaHecho';

const MAXIMO_NOTA = 500;
const ESTADO_CONFLICTO = 409;
export const MENSAJE_NOTA_OBLIGATORIA = 'Escribe una nota que explique la revisión';
export const MENSAJE_NO_RECIBIDA =
  'La transferencia quedó marcada como no recibida y la excepción se cerró.';

type Paso = 'cerrado' | 'formulario' | 'confirmacion';

interface Intento {
  firma: string;
  solicitud: SolicitudAccionExcepcionPago;
}

function esConflictoDeVersion(error: unknown): boolean {
  if (!(error instanceof ErrorApi) || error.estado !== ESTADO_CONFLICTO) {
    return false;
  }
  const datos = error.datos;
  return (
    typeof datos === 'object' &&
    datos !== null &&
    typeof (datos as { version?: unknown }).version === 'number'
  );
}

interface PropiedadesAccionNoRecibida {
  detalle: DetalleExcepcionPago;
  alCompletar: (mensaje: string) => void;
}

export function AccionNoRecibida({ detalle, alCompletar }: PropiedadesAccionNoRecibida) {
  const clienteConsultas = useQueryClient();
  const [paso, asignarPaso] = useState<Paso>('cerrado');
  const [nota, asignarNota] = useState('');
  const [fecha, asignarFecha] = useState('');
  const [errorNota, asignarErrorNota] = useState<string | null>(null);
  const [errorFecha, asignarErrorFecha] = useState<string | null>(null);
  const intento = useRef<Intento | null>(null);
  const enviando = useRef(false);
  const prefijo = `no-recibida-${detalle.id}`;

  const mutacion = useMutation({
    mutationFn: function (solicitud: SolicitudAccionExcepcionPago) {
      return ejecutarAccionExcepcionPago(detalle.id, solicitud);
    },
    onSuccess: function (actualizado) {
      intento.current = null;
      asignarPaso('cerrado');
      clienteConsultas.setQueryData(clavesFinanzas.excepcionPago(detalle.id), actualizado);
      void clienteConsultas.invalidateQueries({ queryKey: clavesFinanzas.listasExcepcionesPago });
      alCompletar(MENSAJE_NO_RECIBIDA);
    },
    onSettled: function () {
      enviando.current = false;
    },
  });

  if (!detalle.accionesDisponibles.includes('marcar_no_recibida')) {
    return null;
  }

  function abrir() {
    asignarNota('');
    asignarFecha(valorCampoFechaHora(new Date()));
    asignarErrorNota(null);
    asignarErrorFecha(null);
    intento.current = null;
    mutacion.reset();
    asignarPaso('formulario');
  }

  function cerrar() {
    asignarPaso('cerrado');
    mutacion.reset();
  }

  function revisar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const sinNota = nota.trim() === '' ? MENSAJE_NOTA_OBLIGATORIA : null;
    const fechaInvalida = errorFechaHecho(fecha, detalle.abiertaEn, new Date());
    asignarErrorNota(sinNota);
    asignarErrorFecha(fechaInvalida);
    if (sinNota || fechaInvalida) {
      return;
    }
    mutacion.reset();
    asignarPaso('confirmacion');
  }

  function confirmar() {
    if (enviando.current) {
      return;
    }
    const firma = JSON.stringify([nota.trim(), fecha, detalle.version]);
    if (!intento.current || intento.current.firma !== firma) {
      intento.current = {
        firma,
        solicitud: {
          accion: 'marcar_no_recibida',
          nota: nota.trim(),
          fechaHecho: instanteDeCampo(fecha, new Date()) as string,
          versionEsperada: detalle.version,
          claveIdempotencia: generarUuid(),
        },
      };
    }
    enviando.current = true;
    mutacion.mutate(intento.current.solicitud);
  }

  function recargar() {
    intento.current = null;
    asignarPaso('cerrado');
    mutacion.reset();
    void clienteConsultas.invalidateQueries({
      queryKey: clavesFinanzas.excepcionPago(detalle.id),
    });
  }

  if (paso === 'cerrado') {
    return (
      <button
        type="button"
        aria-label={`Marcar como no recibida la excepción #${detalle.id}`}
        onClick={abrir}
        className={`${CLASES_BOTON_SECUNDARIO} w-full sm:w-auto sm:self-start`}
      >
        Marcar como no recibida
      </button>
    );
  }

  const ocupado = mutacion.isPending;
  const conflicto = esConflictoDeVersion(mutacion.error);

  return (
    <form
      aria-label={`Marcar como no recibida la excepción #${detalle.id}`}
      onSubmit={revisar}
      noValidate
      className="flex flex-col gap-4 rounded-md border border-borde bg-superficie p-3"
    >
      <p className="text-cuerpo-pequeno text-texto-suave">
        Úsalo cuando confirmes que la transferencia nunca llegó al banco. La excepción se cierra sin
        reembolso.
      </p>
      <fieldset disabled={paso === 'confirmacion'} className="flex flex-col gap-4">
        <div className="flex flex-col gap-1">
          <label htmlFor={`${prefijo}-nota`} className={CLASES_ETIQUETA}>
            Nota
          </label>
          <textarea
            id={`${prefijo}-nota`}
            rows={3}
            maxLength={MAXIMO_NOTA}
            aria-invalid={errorNota ? true : undefined}
            aria-describedby={`${prefijo}-nota-ayuda${errorNota ? ` ${prefijo}-nota-error` : ''}`}
            value={nota}
            onChange={function (evento) {
              asignarNota(evento.target.value);
              asignarErrorNota(null);
            }}
            className={CLASES_CONTROL}
          />
          <p id={`${prefijo}-nota-ayuda`} className={CLASES_AYUDA}>
            Obligatoria · {`${nota.length}/${MAXIMO_NOTA}`}
          </p>
          {errorNota && (
            <p id={`${prefijo}-nota-error`} className={CLASES_ERROR_CAMPO}>
              <CircleAlert size={TAMANO_ICONO.etiqueta} className="shrink-0" aria-hidden="true" />
              {errorNota}
            </p>
          )}
        </div>
        <div className="flex flex-col gap-1">
          <label htmlFor={`${prefijo}-fecha`} className={CLASES_ETIQUETA}>
            Fecha y hora del hecho
          </label>
          <input
            id={`${prefijo}-fecha`}
            type="datetime-local"
            aria-invalid={errorFecha ? true : undefined}
            aria-describedby={errorFecha ? `${prefijo}-fecha-error` : undefined}
            value={fecha}
            onChange={function (evento) {
              asignarFecha(evento.target.value);
              asignarErrorFecha(null);
            }}
            className={`${CLASES_CONTROL} sm:max-w-xs`}
          />
          {errorFecha && (
            <p id={`${prefijo}-fecha-error`} className={CLASES_ERROR_CAMPO}>
              <CircleAlert size={TAMANO_ICONO.etiqueta} className="shrink-0" aria-hidden="true" />
              {errorFecha}
            </p>
          )}
        </div>
      </fieldset>
      {paso === 'confirmacion' ? (
        <div
          role="alertdialog"
          aria-labelledby={`${prefijo}-titulo`}
          aria-describedby={`${prefijo}-detalle`}
          className="flex flex-col gap-3 rounded-md border border-borde bg-fondo p-3"
        >
          <p id={`${prefijo}-titulo`} className="font-semibold text-texto">
            ¿Marcar como no recibida la transferencia de {formatearPesos(detalle.pago.monto)} de la
            factura #{detalle.factura.numero}?
          </p>
          <p id={`${prefijo}-detalle`} className="text-cuerpo-pequeno text-texto">
            La excepción quedará cerrada sin reembolso. No se puede deshacer.
          </p>
          {conflicto ? (
            <div
              role="alert"
              className="flex flex-col items-start gap-2 rounded-md bg-advertencia-suave px-3 py-2 text-cuerpo-pequeno text-advertencia-texto"
            >
              <p>
                La excepción cambió mientras la revisabas. Recarga el detalle para ver su estado
                actual antes de intentarlo otra vez.
              </p>
              <button type="button" onClick={recargar} className={CLASES_BOTON_SECUNDARIO}>
                Recargar detalle
              </button>
            </div>
          ) : (
            <ErroresApi error={mutacion.isError ? mutacion.error : null} />
          )}
          {!conflicto && (
            <div className="grid gap-2 sm:grid-cols-2">
              <button
                type="button"
                disabled={ocupado}
                onClick={confirmar}
                className={CLASES_BOTON_PELIGRO}
              >
                {ocupado ? 'Registrando…' : 'Sí, marcar como no recibida'}
              </button>
              <button
                type="button"
                disabled={ocupado}
                onClick={function () {
                  mutacion.reset();
                  asignarPaso('formulario');
                }}
                className={CLASES_BOTON_SECUNDARIO}
              >
                Volver
              </button>
            </div>
          )}
        </div>
      ) : (
        <div className="grid gap-2 sm:grid-cols-2">
          <button type="submit" className={CLASES_BOTON_PELIGRO}>
            Continuar
          </button>
          <button type="button" onClick={cerrar} className={CLASES_BOTON_SECUNDARIO}>
            Cancelar
          </button>
        </div>
      )}
    </form>
  );
}
