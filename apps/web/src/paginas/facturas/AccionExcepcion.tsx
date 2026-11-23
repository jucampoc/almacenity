import {
  MEDIOS_PAGO,
  type AccionExcepcionPago,
  type DetalleExcepcionPago,
  type MedioPago,
  type PersonaExcepcion,
  type SolicitudAccionExcepcionPago,
} from '@almacenity/tipos';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { CircleAlert } from 'lucide-react';
import { useRef, useState, type FormEvent, type ReactNode } from 'react';
import { ErrorApi } from '../../api/cliente';
import { clavesFinanzas, ejecutarAccionExcepcionPago } from '../../api/finanzas';
import { clavesVentas } from '../../api/ventas';
import { ErroresApi } from '../../componentes/formulario/ErroresApi';
import {
  CLASES_AYUDA,
  CLASES_BOTON_PRINCIPAL,
  CLASES_BOTON_SECUNDARIO,
  CLASES_CONTROL,
  CLASES_ERROR_CAMPO,
  CLASES_ETIQUETA,
} from '../../componentes/formulario/estilos';
import { TAMANO_ICONO } from '../../componentes/iconos';
import { generarUuid } from '../../pedidos/claveIdempotencia';
import { useSesion } from '../../sesion/useSesion';
import { formatearPesos } from '../../utilidades/formato';
import { ETIQUETAS_MEDIO } from '../cobros/textos';
import { errorFechaHecho, instanteDeCampo } from './fechaHecho';
import {
  DESCRIPCIONES_ACCION_EXCEPCION,
  ETIQUETAS_ACCION_EXCEPCION,
  MENSAJES_ACCION_EXITOSA,
} from './textosExcepciones';

const MAXIMO_NOTA = 500;
const MAXIMO_REFERENCIA = 100;
const ESTADO_CONFLICTO = 409;
export const MENSAJE_ACCION_OBLIGATORIA = 'Elige qué pasó con el dinero';
export const MENSAJE_NOTA_OBLIGATORIA = 'Escribe una nota que explique lo ocurrido';
export const MENSAJE_CUSTODIA_OBLIGATORIA = 'Indica dónde está el dinero';
export const MENSAJE_PERSONA_OBLIGATORIA = 'Elige una persona';
export const MENSAJE_MEDIO_OBLIGATORIO = 'Elige el medio de la devolución';

type Paso = 'cerrado' | 'formulario' | 'confirmacion';
type CampoPersona = 'custodioId' | 'entregadoPorId' | 'recibidoPorId';
type Errores = Partial<
  Record<'accion' | 'nota' | 'fecha' | 'custodia' | 'medioSalida' | CampoPersona, string>
>;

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

function personasConocidas(
  detalle: DetalleExcepcionPago,
  actual: PersonaExcepcion | null,
): PersonaExcepcion[] {
  const candidatas: (PersonaExcepcion | null)[] = [
    actual,
    detalle.custodio,
    detalle.pago.recibidoPor,
    detalle.abiertaPor,
  ];
  for (const evento of detalle.eventos) {
    candidatas.push(evento.entregadoPor, evento.recibidoPor, evento.custodioResultante);
  }
  const vistas = new Map<number, PersonaExcepcion>();
  for (const persona of candidatas) {
    if (persona && !vistas.has(persona.id)) {
      vistas.set(persona.id, persona);
    }
  }
  return [...vistas.values()];
}

function MensajeCampo({ id, error }: { id: string; error?: string }) {
  if (!error) {
    return null;
  }
  return (
    <p id={id} className={CLASES_ERROR_CAMPO}>
      <CircleAlert size={TAMANO_ICONO.etiqueta} className="shrink-0" aria-hidden="true" />
      {error}
    </p>
  );
}

function Opciones<T extends string>({
  nombre,
  leyenda,
  opciones,
  valor,
  error,
  alElegir,
}: {
  nombre: string;
  leyenda: string;
  opciones: { valor: T; etiqueta: ReactNode }[];
  valor: T | null;
  error?: string;
  alElegir: (valor: T) => void;
}) {
  return (
    <fieldset
      aria-describedby={error ? `${nombre}-error` : undefined}
      className="flex flex-col gap-1"
    >
      <legend className={CLASES_ETIQUETA}>{leyenda}</legend>
      <div className="flex flex-col gap-2">
        {opciones.map(function (opcion) {
          return (
            <label
              key={opcion.valor}
              className="flex min-h-12 items-center gap-3 rounded-md border border-borde px-3 py-2 text-texto has-checked:border-primario has-checked:bg-primario-suave"
            >
              <input
                type="radio"
                name={nombre}
                value={opcion.valor}
                checked={valor === opcion.valor}
                onChange={function () {
                  alElegir(opcion.valor);
                }}
                className="h-5 w-5 shrink-0"
              />
              <span>{opcion.etiqueta}</span>
            </label>
          );
        })}
      </div>
      <MensajeCampo id={`${nombre}-error`} error={error} />
    </fieldset>
  );
}

function SelectorPersona({
  id,
  etiqueta,
  personas,
  valor,
  error,
  alElegir,
}: {
  id: string;
  etiqueta: string;
  personas: PersonaExcepcion[];
  valor: string;
  error?: string;
  alElegir: (valor: string) => void;
}) {
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className={CLASES_ETIQUETA}>
        {etiqueta}
      </label>
      <select
        id={id}
        value={valor}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-error` : undefined}
        onChange={function (evento) {
          alElegir(evento.target.value);
        }}
        className={CLASES_CONTROL}
      >
        <option value="">Elige una persona</option>
        {personas.map(function (persona) {
          return (
            <option key={persona.id} value={String(persona.id)}>
              {persona.nombre}
            </option>
          );
        })}
      </select>
      <MensajeCampo id={`${id}-error`} error={error} />
    </div>
  );
}

interface PropiedadesAccionExcepcion {
  detalle: DetalleExcepcionPago;
  numeroFactura: number;
  alCompletar: (mensaje: string) => void;
}

export function AccionExcepcion({
  detalle,
  numeroFactura,
  alCompletar,
}: PropiedadesAccionExcepcion) {
  const clienteConsultas = useQueryClient();
  const { usuario } = useSesion();
  const [paso, asignarPaso] = useState<Paso>('cerrado');
  const [accion, asignarAccion] = useState<AccionExcepcionPago | null>(null);
  const [nota, asignarNota] = useState('');
  const [fecha, asignarFecha] = useState('');
  const [referencia, asignarReferencia] = useState('');
  const [custodia, asignarCustodia] = useState<'banco' | 'persona' | null>(null);
  const [personas, asignarPersonas] = useState<Record<CampoPersona, string>>({
    custodioId: '',
    entregadoPorId: '',
    recibidoPorId: '',
  });
  const [medioSalida, asignarMedioSalida] = useState<MedioPago | null>(null);
  const [errores, asignarErrores] = useState<Errores>({});
  const intento = useRef<Intento | null>(null);
  const enviando = useRef(false);
  const prefijo = `excepcion-${detalle.id}`;
  const conocidas = personasConocidas(
    detalle,
    usuario ? { id: usuario.id, nombre: usuario.nombre } : null,
  );

  const mutacion = useMutation({
    mutationFn: function (solicitud: SolicitudAccionExcepcionPago) {
      return ejecutarAccionExcepcionPago(detalle.id, solicitud);
    },
    onSuccess: function (actualizado, solicitud) {
      intento.current = null;
      asignarPaso('cerrado');
      asignarAccion(null);
      clienteConsultas.setQueryData(clavesFinanzas.excepcionPago(detalle.id), actualizado);
      void clienteConsultas.invalidateQueries({
        queryKey: clavesFinanzas.excepcionPago(detalle.id),
      });
      void clienteConsultas.invalidateQueries({ queryKey: clavesVentas.factura(numeroFactura) });
      alCompletar(MENSAJES_ACCION_EXITOSA[solicitud.accion]);
    },
    onSettled: function () {
      enviando.current = false;
    },
  });

  if (detalle.accionesDisponibles.length === 0) {
    return null;
  }

  function abrir() {
    asignarAccion(null);
    asignarNota('');
    asignarFecha('');
    asignarReferencia('');
    asignarCustodia(null);
    asignarPersonas({ custodioId: '', entregadoPorId: '', recibidoPorId: '' });
    asignarMedioSalida(null);
    asignarErrores({});
    intento.current = null;
    mutacion.reset();
    asignarPaso('formulario');
  }

  function cerrar() {
    asignarPaso('cerrado');
    mutacion.reset();
  }

  function cambiarPersona(campo: CampoPersona, valor: string) {
    asignarPersonas(function (anteriores) {
      return { ...anteriores, [campo]: valor };
    });
    asignarErrores(function (anteriores) {
      return { ...anteriores, [campo]: undefined };
    });
  }

  function validar(): Errores {
    const encontrados: Errores = {};
    if (accion === null) {
      encontrados.accion = MENSAJE_ACCION_OBLIGATORIA;
    }
    if (nota.trim() === '') {
      encontrados.nota = MENSAJE_NOTA_OBLIGATORIA;
    }
    const errorFecha = errorFechaHecho(fecha, detalle.abiertaEn, new Date());
    if (errorFecha) {
      encontrados.fecha = errorFecha;
    }
    if (accion === 'verificar_recepcion') {
      if (custodia === null) {
        encontrados.custodia = MENSAJE_CUSTODIA_OBLIGATORIA;
      } else if (custodia === 'persona' && personas.custodioId === '') {
        encontrados.custodioId = MENSAJE_PERSONA_OBLIGATORIA;
      }
    }
    if (accion === 'entregar_a_bodega') {
      if (personas.entregadoPorId === '') {
        encontrados.entregadoPorId = MENSAJE_PERSONA_OBLIGATORIA;
      }
      if (personas.recibidoPorId === '') {
        encontrados.recibidoPorId = MENSAJE_PERSONA_OBLIGATORIA;
      }
    }
    if (accion === 'devolver_al_cliente') {
      if (medioSalida === null) {
        encontrados.medioSalida = MENSAJE_MEDIO_OBLIGATORIO;
      }
      if (personas.entregadoPorId === '') {
        encontrados.entregadoPorId = MENSAJE_PERSONA_OBLIGATORIA;
      }
    }
    return encontrados;
  }

  function revisar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const encontrados = validar();
    asignarErrores(encontrados);
    if (Object.keys(encontrados).length > 0) {
      return;
    }
    mutacion.reset();
    asignarPaso('confirmacion');
  }

  function solicitudActual(
    elegida: AccionExcepcionPago,
  ): Omit<SolicitudAccionExcepcionPago, 'claveIdempotencia'> {
    const solicitud: Omit<SolicitudAccionExcepcionPago, 'claveIdempotencia'> = {
      accion: elegida,
      nota: nota.trim(),
      fechaHecho: instanteDeCampo(fecha, new Date()) as string,
      versionEsperada: detalle.version,
    };
    if (referencia.trim()) {
      solicitud.referencia = referencia.trim();
    }
    if (elegida === 'verificar_recepcion' && custodia) {
      solicitud.custodia = custodia;
      if (custodia === 'persona') {
        solicitud.custodioId = Number(personas.custodioId);
      }
    }
    if (elegida === 'entregar_a_bodega') {
      solicitud.entregadoPorId = Number(personas.entregadoPorId);
      solicitud.recibidoPorId = Number(personas.recibidoPorId);
    }
    if (elegida === 'devolver_al_cliente' && medioSalida) {
      solicitud.medioSalida = medioSalida;
      solicitud.entregadoPorId = Number(personas.entregadoPorId);
    }
    return solicitud;
  }

  function confirmar() {
    if (enviando.current || accion === null) {
      return;
    }
    const datos = solicitudActual(accion);
    const firma = JSON.stringify(datos);
    if (!intento.current || intento.current.firma !== firma) {
      intento.current = { firma, solicitud: { ...datos, claveIdempotencia: generarUuid() } };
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
        aria-label={`Resolver la excepción #${detalle.id}`}
        onClick={abrir}
        className={`${CLASES_BOTON_SECUNDARIO} w-full sm:w-auto sm:self-start`}
      >
        Resolver excepción
      </button>
    );
  }

  const ocupado = mutacion.isPending;
  const conflicto = esConflictoDeVersion(mutacion.error);

  return (
    <form
      aria-label={`Resolver la excepción #${detalle.id}`}
      onSubmit={revisar}
      noValidate
      className="flex flex-col gap-4 rounded-md border border-borde bg-superficie p-3"
    >
      <fieldset disabled={paso === 'confirmacion'} className="flex min-w-0 flex-col gap-4">
        <Opciones
          nombre={`${prefijo}-accion`}
          leyenda="¿Qué pasó con el dinero?"
          valor={accion}
          error={errores.accion}
          opciones={detalle.accionesDisponibles.map(function (disponible) {
            return {
              valor: disponible,
              etiqueta: (
                <span className="flex flex-col">
                  <span>{ETIQUETAS_ACCION_EXCEPCION[disponible]}</span>
                  <span className={CLASES_AYUDA}>{DESCRIPCIONES_ACCION_EXCEPCION[disponible]}</span>
                </span>
              ),
            };
          })}
          alElegir={function (elegida) {
            asignarAccion(elegida);
            asignarErrores({});
          }}
        />
        {accion === 'verificar_recepcion' && (
          <>
            <Opciones
              nombre={`${prefijo}-custodia`}
              leyenda="¿Dónde está el dinero?"
              valor={custodia}
              error={errores.custodia}
              opciones={[
                { valor: 'banco' as const, etiqueta: 'En el banco' },
                { valor: 'persona' as const, etiqueta: 'Con una persona' },
              ]}
              alElegir={function (elegida) {
                asignarCustodia(elegida);
                asignarErrores(function (anteriores) {
                  return { ...anteriores, custodia: undefined };
                });
              }}
            />
            {custodia === 'persona' && (
              <SelectorPersona
                id={`${prefijo}-custodio`}
                etiqueta="Persona que tiene el dinero"
                personas={conocidas}
                valor={personas.custodioId}
                error={errores.custodioId}
                alElegir={function (valor) {
                  cambiarPersona('custodioId', valor);
                }}
              />
            )}
          </>
        )}
        {accion === 'devolver_al_cliente' && (
          <Opciones
            nombre={`${prefijo}-medio`}
            leyenda="Medio de la devolución"
            valor={medioSalida}
            error={errores.medioSalida}
            opciones={MEDIOS_PAGO.map(function (medio) {
              return { valor: medio, etiqueta: ETIQUETAS_MEDIO[medio] };
            })}
            alElegir={function (elegido) {
              asignarMedioSalida(elegido);
              asignarErrores(function (anteriores) {
                return { ...anteriores, medioSalida: undefined };
              });
            }}
          />
        )}
        {(accion === 'entregar_a_bodega' || accion === 'devolver_al_cliente') && (
          <div className="grid gap-4 @xl:grid-cols-2">
            <SelectorPersona
              id={`${prefijo}-entrega`}
              etiqueta="Quién entrega el dinero"
              personas={conocidas}
              valor={personas.entregadoPorId}
              error={errores.entregadoPorId}
              alElegir={function (valor) {
                cambiarPersona('entregadoPorId', valor);
              }}
            />
            {accion === 'entregar_a_bodega' && (
              <SelectorPersona
                id={`${prefijo}-recibe`}
                etiqueta="Quién lo recibe en la bodega"
                personas={conocidas}
                valor={personas.recibidoPorId}
                error={errores.recibidoPorId}
                alElegir={function (valor) {
                  cambiarPersona('recibidoPorId', valor);
                }}
              />
            )}
          </div>
        )}
        <div className="grid gap-4 @xl:grid-cols-2">
          <div className="flex flex-col gap-1">
            <label htmlFor={`${prefijo}-fecha`} className={CLASES_ETIQUETA}>
              Fecha y hora del hecho
            </label>
            <input
              id={`${prefijo}-fecha`}
              type="datetime-local"
              aria-invalid={errores.fecha ? true : undefined}
              aria-describedby={errores.fecha ? `${prefijo}-fecha-error` : undefined}
              value={fecha}
              onChange={function (evento) {
                asignarFecha(evento.target.value);
                asignarErrores(function (anteriores) {
                  return { ...anteriores, fecha: undefined };
                });
              }}
              className={CLASES_CONTROL}
            />
            <MensajeCampo id={`${prefijo}-fecha-error`} error={errores.fecha} />
          </div>
          <div className="flex flex-col gap-1">
            <label htmlFor={`${prefijo}-referencia`} className={CLASES_ETIQUETA}>
              Referencia (opcional)
            </label>
            <input
              id={`${prefijo}-referencia`}
              type="text"
              maxLength={MAXIMO_REFERENCIA}
              value={referencia}
              onChange={function (evento) {
                asignarReferencia(evento.target.value);
              }}
              className={CLASES_CONTROL}
            />
          </div>
        </div>
        <div className="flex flex-col gap-1">
          <label htmlFor={`${prefijo}-nota`} className={CLASES_ETIQUETA}>
            Nota
          </label>
          <textarea
            id={`${prefijo}-nota`}
            rows={3}
            maxLength={MAXIMO_NOTA}
            aria-invalid={errores.nota ? true : undefined}
            aria-describedby={`${prefijo}-nota-ayuda${errores.nota ? ` ${prefijo}-nota-error` : ''}`}
            value={nota}
            onChange={function (evento) {
              asignarNota(evento.target.value);
              asignarErrores(function (anteriores) {
                return { ...anteriores, nota: undefined };
              });
            }}
            className={CLASES_CONTROL}
          />
          <p id={`${prefijo}-nota-ayuda`} className={CLASES_AYUDA}>
            Obligatoria · {`${nota.length}/${MAXIMO_NOTA}`}
          </p>
          <MensajeCampo id={`${prefijo}-nota-error`} error={errores.nota} />
        </div>
      </fieldset>
      {paso === 'confirmacion' && accion !== null ? (
        <div
          role="alertdialog"
          aria-labelledby={`${prefijo}-titulo`}
          aria-describedby={`${prefijo}-detalle`}
          className="flex flex-col gap-3 rounded-md border border-borde bg-fondo p-3"
        >
          <p id={`${prefijo}-titulo`} className="font-semibold text-texto">
            ¿Registrar «{ETIQUETAS_ACCION_EXCEPCION[accion]}» para el pago de{' '}
            {formatearPesos(detalle.pago.monto)} de la factura #{detalle.factura.numero}?
          </p>
          <p id={`${prefijo}-detalle`} className="text-cuerpo-pequeno text-texto">
            {DESCRIPCIONES_ACCION_EXCEPCION[accion]} No se puede deshacer.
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
                className={CLASES_BOTON_PRINCIPAL}
              >
                {ocupado ? 'Registrando…' : 'Sí, registrar'}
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
          <button type="submit" className={CLASES_BOTON_PRINCIPAL}>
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
