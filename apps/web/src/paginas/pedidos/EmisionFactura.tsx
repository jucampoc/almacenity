import {
  FORMAS_PAGO,
  NUMERO_MAXIMO_CUOTAS,
  PERIODICIDADES_CUOTAS,
  type DetallePedidoEmpleado,
  type FacturaEmpleado,
  type FormaPago,
  type PeriodicidadCuotas,
  type PlanCuotasFactura,
} from '@almacenity/tipos';
import { useMutation } from '@tanstack/react-query';
import { CircleAlert, FileText } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { facturarPedido } from '../../api/ventas';
import { CampoTexto } from '../../componentes/formulario/CampoTexto';
import { ErroresApi } from '../../componentes/formulario/ErroresApi';
import {
  CLASES_BOTON_PRINCIPAL,
  CLASES_BOTON_SECUNDARIO,
  CLASES_ERROR_CAMPO,
  CLASES_ETIQUETA,
} from '../../componentes/formulario/estilos';
import { TAMANO_ICONO } from '../../componentes/iconos';
import { clasificarErrorEdicion } from '../../pedidos/conflictos';
import { hoyEnZona } from '../../utilidades/fechas';
import { FORMAS_PAGO_ETIQUETA } from '../facturas/estados';

export const MENSAJE_PERIODICIDAD_OBLIGATORIA = 'Elige si las cuotas son quincenales o mensuales';
export const MENSAJE_CUOTAS_INVALIDAS = `Escribe un número entero de cuotas entre 1 y ${NUMERO_MAXIMO_CUOTAS}`;
export const MENSAJE_FECHA_INICIO_INVALIDA = 'Elige la fecha de la primera cuota';
export const MENSAJE_FECHA_INICIO_ANTERIOR = 'La primera cuota no puede vencer antes de hoy';

const PATRON_ENTERO = /^\d+$/;
const PATRON_FECHA = /^\d{4}-\d{2}-\d{2}$/;

const ETIQUETAS_PERIODICIDAD: Record<PeriodicidadCuotas, string> = {
  quincenal: 'Quincenal',
  mensual: 'Mensual',
};

interface ErroresPlan {
  periodicidad?: string;
  numeroCuotas?: string;
  fechaInicio?: string;
}

function leerCuotas(texto: string): number | null {
  const limpio = texto.trim();
  if (!PATRON_ENTERO.test(limpio)) {
    return null;
  }
  const cuotas = Number(limpio);
  return cuotas >= 1 && cuotas <= NUMERO_MAXIMO_CUOTAS ? cuotas : null;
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
  const [periodicidad, asignarPeriodicidad] = useState<PeriodicidadCuotas | null>(null);
  const [cuotas, asignarCuotas] = useState('');
  const [fechaInicio, asignarFechaInicio] = useState('');
  const [errores, asignarErrores] = useState<ErroresPlan>({});

  const mutacion = useMutation({
    mutationFn: function (planCuotas: PlanCuotasFactura | null) {
      return facturarPedido(pedido.numero, {
        formaPago,
        ...(planCuotas === null ? {} : { planCuotas }),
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
    asignarErrores({});
    mutacion.reset();
  }

  function elegirFormaPago(opcion: FormaPago) {
    asignarFormaPago(opcion);
    asignarErrores({});
    if (opcion === 'financiado' && !fechaInicio) {
      asignarFechaInicio(hoyEnZona());
    }
  }

  function leerPlan(): PlanCuotasFactura | null {
    const numeroCuotas = leerCuotas(cuotas);
    const fecha = fechaInicio.trim();
    const nuevos: ErroresPlan = {};
    if (periodicidad === null) {
      nuevos.periodicidad = MENSAJE_PERIODICIDAD_OBLIGATORIA;
    }
    if (numeroCuotas === null) {
      nuevos.numeroCuotas = MENSAJE_CUOTAS_INVALIDAS;
    }
    if (!PATRON_FECHA.test(fecha)) {
      nuevos.fechaInicio = MENSAJE_FECHA_INICIO_INVALIDA;
    } else if (fecha < hoyEnZona()) {
      nuevos.fechaInicio = MENSAJE_FECHA_INICIO_ANTERIOR;
    }
    asignarErrores(nuevos);
    if (periodicidad === null || numeroCuotas === null || nuevos.fechaInicio) {
      return null;
    }
    return { periodicidad, numeroCuotas, fechaInicio: fecha };
  }

  function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    if (formaPago === 'contado') {
      asignarErrores({});
      mutacion.mutate(null);
      return;
    }
    const plan = leerPlan();
    if (plan !== null) {
      mutacion.mutate(plan);
    }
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

  const ocupado = mutacion.isPending;

  return (
    <form
      aria-label="Emitir factura"
      onSubmit={enviar}
      noValidate
      className="@container flex flex-col gap-4 rounded-lg border border-borde bg-superficie p-4"
    >
      <fieldset className="flex flex-col gap-2">
        <legend className={CLASES_ETIQUETA}>Forma de pago</legend>
        <div className="grid gap-2 @md:grid-cols-2 @3xl:max-w-xl">
          {FORMAS_PAGO.map(function (opcion) {
            return (
              <label key={opcion} className="flex min-h-12 items-center gap-3 text-texto">
                <input
                  type="radio"
                  name="forma-pago"
                  value={opcion}
                  checked={formaPago === opcion}
                  disabled={ocupado}
                  onChange={function () {
                    elegirFormaPago(opcion);
                  }}
                  className="h-5 w-5"
                />
                {FORMAS_PAGO_ETIQUETA[opcion]}
              </label>
            );
          })}
        </div>
      </fieldset>
      {formaPago === 'financiado' && (
        <div className="grid gap-4 @2xl:grid-cols-3">
          <fieldset
            aria-describedby={errores.periodicidad ? 'periodicidad-cuotas-error' : undefined}
            className="flex flex-col gap-1"
          >
            <legend className={CLASES_ETIQUETA}>Periodicidad</legend>
            <div className="grid grid-cols-2 gap-2">
              {PERIODICIDADES_CUOTAS.map(function (opcion) {
                return (
                  <label key={opcion} className="flex min-h-12 items-center gap-3 text-texto">
                    <input
                      type="radio"
                      name="periodicidad-cuotas"
                      value={opcion}
                      checked={periodicidad === opcion}
                      disabled={ocupado}
                      onChange={function () {
                        asignarPeriodicidad(opcion);
                        asignarErrores(function (anteriores) {
                          return { ...anteriores, periodicidad: undefined };
                        });
                      }}
                      className="h-5 w-5"
                    />
                    {ETIQUETAS_PERIODICIDAD[opcion]}
                  </label>
                );
              })}
            </div>
            {errores.periodicidad && (
              <p id="periodicidad-cuotas-error" className={CLASES_ERROR_CAMPO}>
                <CircleAlert size={TAMANO_ICONO.etiqueta} className="shrink-0" aria-hidden="true" />
                {errores.periodicidad}
              </p>
            )}
          </fieldset>
          <CampoTexto
            id="numero-cuotas"
            etiqueta="Número de cuotas"
            inputMode="numeric"
            autoComplete="off"
            ayuda={`Entre 1 y ${NUMERO_MAXIMO_CUOTAS} cuotas.`}
            error={errores.numeroCuotas}
            value={cuotas}
            disabled={ocupado}
            onChange={function (evento) {
              asignarCuotas(evento.target.value);
              asignarErrores(function (anteriores) {
                return { ...anteriores, numeroCuotas: undefined };
              });
            }}
          />
          <CampoTexto
            id="fecha-inicio-cuotas"
            etiqueta="Vencimiento de la primera cuota"
            type="date"
            min={hoyEnZona()}
            ayuda="Desde hoy en adelante."
            error={errores.fechaInicio}
            value={fechaInicio}
            disabled={ocupado}
            onChange={function (evento) {
              asignarFechaInicio(evento.target.value);
              asignarErrores(function (anteriores) {
                return { ...anteriores, fechaInicio: undefined };
              });
            }}
          />
        </div>
      )}
      <ErroresApi error={mutacion.isError ? mutacion.error : null} />
      <div className="flex flex-col gap-2 sm:flex-row">
        <button type="submit" disabled={ocupado} className={CLASES_BOTON_PRINCIPAL}>
          {ocupado ? 'Emitiendo…' : 'Emitir factura'}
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
