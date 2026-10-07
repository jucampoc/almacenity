import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  NOMBRE_VARIANTE_UNICA,
  type LineaEntrada,
  type MovimientoRegistrado,
  type SolicitudRegistrarEntrada,
} from '@almacenity/tipos';
import { clavesInventario, registrarEntrada } from '../../api/inventario';
import { AvisoExito } from '../../componentes/AvisoExito';
import { EstadoVacio } from '../../componentes/EstadoVacio';
import { CampoMonto } from '../../componentes/formulario/CampoMonto';
import { ErroresApi } from '../../componentes/formulario/ErroresApi';
import {
  CLASES_BOTON_PRINCIPAL,
  CLASES_BOTON_SECUNDARIO,
  CLASES_CONTROL,
  CLASES_ETIQUETA,
} from '../../componentes/formulario/estilos';
import {
  BuscadorVariantes,
  type VarianteElegida,
} from '../../componentes/inventario/BuscadorVariantes';
import { borrarBorrador, guardarBorrador, leerBorrador } from '../../utilidades/borrador';
import { formatearPesos } from '../../utilidades/formato';
import { formatearMontoEditable, interpretarMonto } from '../../utilidades/montos';

const CLAVE_BORRADOR_ENTRADA = 'almacenity.borrador.entrada';
const MENSAJE_CANTIDAD_INVALIDA = 'Escribe un número entero mayor o igual a 1';
const MENSAJE_COSTO_INVALIDO = 'Escribe un costo válido, por ejemplo 14.500 o 14.500,50';

interface LineaFormulario {
  varianteId: number;
  producto: { id: number; codigo: string; nombre: string };
  variante: string | null;
  stockActual: number;
  cantidad: string;
  costo: string;
}

interface BorradorEntrada {
  lineas: LineaFormulario[];
  nota: string;
}

function leerBorradorEntrada(): BorradorEntrada {
  const guardado = leerBorrador<BorradorEntrada>(CLAVE_BORRADOR_ENTRADA);
  if (!guardado || !Array.isArray(guardado.lineas)) {
    return { lineas: [], nota: '' };
  }
  return { lineas: guardado.lineas, nota: typeof guardado.nota === 'string' ? guardado.nota : '' };
}

function interpretarCantidad(texto: string): number | null {
  const limpio = texto.trim();
  return /^\d+$/.test(limpio) && Number(limpio) >= 1 ? Number(limpio) : null;
}

function subtotal(linea: LineaFormulario): number | null {
  const cantidad = interpretarCantidad(linea.cantidad);
  const costo = interpretarMonto(linea.costo);
  return cantidad === null || costo === null ? null : cantidad * costo;
}

function nombreLinea(linea: LineaFormulario): string {
  return linea.variante ? `${linea.producto.nombre} (${linea.variante})` : linea.producto.nombre;
}

interface PropiedadesResumen {
  movimientos: MovimientoRegistrado[];
  alRegistrarOtra: () => void;
}

function ResumenEntrada({ movimientos, alRegistrarOtra }: PropiedadesResumen) {
  return (
    <section
      aria-labelledby="titulo-resumen-entrada"
      className="flex flex-col gap-4 rounded-xl bg-white p-4 shadow-sm md:p-6"
    >
      <h2 id="titulo-resumen-entrada" className="text-lg font-semibold text-slate-800">
        Entrada registrada
      </h2>
      <AvisoExito
        mensaje={`Se registraron ${movimientos.length} ${movimientos.length === 1 ? 'movimiento' : 'movimientos'}.`}
      />
      <ul className="flex flex-col divide-y divide-slate-100">
        {movimientos.map(function (movimiento) {
          return (
            <li key={movimiento.id} className="flex flex-col gap-1 py-2 text-sm">
              <span className="font-medium text-slate-800">
                {movimiento.producto.nombre}
                {movimiento.variante !== NOMBRE_VARIANTE_UNICA ? ` (${movimiento.variante})` : ''}
              </span>
              <span className="text-slate-600">
                +{movimiento.cantidad} unidades · stock {movimiento.stockResultante} · costo
                promedio {formatearPesos(movimiento.costoPromedioResultante)}
              </span>
            </li>
          );
        })}
      </ul>
      <button
        type="button"
        onClick={alRegistrarOtra}
        className={`${CLASES_BOTON_PRINCIPAL} self-start`}
      >
        Registrar otra entrada
      </button>
    </section>
  );
}

export function FormularioEntrada() {
  const clienteConsultas = useQueryClient();
  const [inicial] = useState(leerBorradorEntrada);
  const camposCantidad = useRef(new Map<number, HTMLInputElement>());
  const [lineas, asignarLineas] = useState<LineaFormulario[]>(inicial.lineas);
  const [nota, asignarNota] = useState(inicial.nota);
  const [errores, asignarErrores] = useState<Record<string, string>>({});
  const [avisoDuplicado, asignarAvisoDuplicado] = useState('');
  const [confirmandoDescartar, asignarConfirmandoDescartar] = useState(false);
  const [registrados, asignarRegistrados] = useState<MovimientoRegistrado[] | null>(null);

  useEffect(
    function () {
      if (lineas.length === 0 && nota.trim() === '') {
        borrarBorrador(CLAVE_BORRADOR_ENTRADA);
      } else {
        guardarBorrador<BorradorEntrada>(CLAVE_BORRADOR_ENTRADA, { lineas, nota });
      }
    },
    [lineas, nota],
  );

  const mutacion = useMutation({
    mutationFn: function (solicitud: SolicitudRegistrarEntrada) {
      return registrarEntrada(solicitud);
    },
    onSuccess: async function (movimientos) {
      asignarRegistrados(movimientos);
      asignarLineas([]);
      asignarNota('');
      asignarErrores({});
      borrarBorrador(CLAVE_BORRADOR_ENTRADA);
      await clienteConsultas.invalidateQueries({ queryKey: clavesInventario.productos });
    },
  });

  function agregar(elegida: VarianteElegida) {
    const existente = lineas.find(function (linea) {
      return linea.varianteId === elegida.varianteId;
    });
    if (existente) {
      asignarAvisoDuplicado(`${nombreLinea(existente)}: ya está en la lista`);
      camposCantidad.current.get(elegida.varianteId)?.focus();
      return;
    }
    asignarAvisoDuplicado('');
    asignarLineas(function (anteriores) {
      return [
        ...anteriores,
        {
          varianteId: elegida.varianteId,
          producto: elegida.producto,
          variante: elegida.variante,
          stockActual: elegida.stockActual,
          cantidad: '1',
          costo: formatearMontoEditable(elegida.costoPromedio),
        },
      ];
    });
  }

  function actualizarLinea(varianteId: number, cambios: Partial<LineaFormulario>) {
    asignarLineas(function (anteriores) {
      return anteriores.map(function (linea) {
        return linea.varianteId === varianteId ? { ...linea, ...cambios } : linea;
      });
    });
  }

  function quitarLinea(varianteId: number) {
    asignarLineas(function (anteriores) {
      return anteriores.filter(function (linea) {
        return linea.varianteId !== varianteId;
      });
    });
  }

  function descartar() {
    asignarLineas([]);
    asignarNota('');
    asignarErrores({});
    asignarAvisoDuplicado('');
    asignarConfirmandoDescartar(false);
    borrarBorrador(CLAVE_BORRADOR_ENTRADA);
  }

  function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const nuevosErrores: Record<string, string> = {};
    const lineasEntrada: LineaEntrada[] = [];
    for (const linea of lineas) {
      const cantidad = interpretarCantidad(linea.cantidad);
      const costo = interpretarMonto(linea.costo);
      if (cantidad === null) {
        nuevosErrores[`cantidad-${linea.varianteId}`] = MENSAJE_CANTIDAD_INVALIDA;
      }
      if (costo === null) {
        nuevosErrores[`costo-${linea.varianteId}`] = MENSAJE_COSTO_INVALIDO;
      }
      if (cantidad !== null && costo !== null) {
        lineasEntrada.push({ varianteId: linea.varianteId, cantidad, costoUnitario: costo });
      }
    }
    asignarErrores(nuevosErrores);
    if (Object.keys(nuevosErrores).length > 0) {
      return;
    }
    mutacion.mutate({ lineas: lineasEntrada, nota: nota.trim() || undefined });
  }

  if (registrados) {
    return (
      <ResumenEntrada
        movimientos={registrados}
        alRegistrarOtra={function () {
          asignarRegistrados(null);
          mutacion.reset();
        }}
      />
    );
  }

  const unidades = lineas.reduce(function (total, linea) {
    return total + (interpretarCantidad(linea.cantidad) ?? 0);
  }, 0);
  const valorTotal = lineas.reduce(function (total, linea) {
    return total + (subtotal(linea) ?? 0);
  }, 0);

  return (
    <form
      onSubmit={enviar}
      className="flex flex-col gap-4 rounded-xl bg-white p-4 shadow-sm md:p-6"
    >
      <BuscadorVariantes alElegir={agregar} />
      {avisoDuplicado && (
        <p role="status" className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">
          {avisoDuplicado}
        </p>
      )}

      {lineas.length === 0 ? (
        <EstadoVacio mensaje="Busca un producto para agregarlo a la entrada." />
      ) : (
        <div className="flex flex-col gap-2">
          <div
            aria-hidden="true"
            className="hidden gap-3 px-3 text-xs font-medium uppercase text-slate-500 md:grid md:grid-cols-[2fr_6rem_7rem_9rem_8rem_5rem]"
          >
            <span>Producto</span>
            <span className="text-right">Stock</span>
            <span>Cantidad</span>
            <span>Costo unitario</span>
            <span className="text-right">Subtotal</span>
            <span />
          </div>
          <ul aria-label="Líneas de la entrada" className="flex flex-col gap-2">
            {lineas.map(function (linea) {
              const errorCantidad = errores[`cantidad-${linea.varianteId}`];
              const valorSubtotal = subtotal(linea);
              const nombre = nombreLinea(linea);
              return (
                <li
                  key={linea.varianteId}
                  aria-label={nombre}
                  className="grid gap-3 rounded-lg border border-slate-200 p-3 md:grid-cols-[2fr_6rem_7rem_9rem_8rem_5rem] md:items-start"
                >
                  <div className="flex flex-col">
                    <span className="font-medium text-slate-800">{linea.producto.nombre}</span>
                    <span className="text-xs text-slate-500">
                      {linea.producto.codigo}
                      {linea.variante ? ` · ${linea.variante}` : ''}
                    </span>
                  </div>
                  <div className="flex justify-between text-sm md:block md:pt-2 md:text-right">
                    <span className="text-slate-500 md:hidden">Stock actual</span>
                    <span className="text-slate-800">{linea.stockActual}</span>
                  </div>
                  <div className="flex flex-col gap-1">
                    <label
                      htmlFor={`cantidad-${linea.varianteId}`}
                      className={`${CLASES_ETIQUETA} md:sr-only`}
                    >
                      Cantidad de {nombre}
                    </label>
                    <input
                      ref={function (elemento) {
                        if (elemento) {
                          camposCantidad.current.set(linea.varianteId, elemento);
                        } else {
                          camposCantidad.current.delete(linea.varianteId);
                        }
                      }}
                      id={`cantidad-${linea.varianteId}`}
                      inputMode="numeric"
                      autoComplete="off"
                      aria-invalid={errorCantidad ? true : undefined}
                      aria-describedby={
                        errorCantidad ? `cantidad-${linea.varianteId}-error` : undefined
                      }
                      value={linea.cantidad}
                      onChange={function (evento) {
                        actualizarLinea(linea.varianteId, { cantidad: evento.target.value });
                      }}
                      className={CLASES_CONTROL}
                    />
                    {errorCantidad && (
                      <p id={`cantidad-${linea.varianteId}-error`} className="text-xs text-red-700">
                        {errorCantidad}
                      </p>
                    )}
                  </div>
                  <CampoMonto
                    id={`costo-${linea.varianteId}`}
                    etiqueta={`Costo unitario de ${nombre}`}
                    claseEtiqueta="md:sr-only"
                    valor={linea.costo}
                    error={errores[`costo-${linea.varianteId}`]}
                    alCambiar={function (valor) {
                      actualizarLinea(linea.varianteId, { costo: valor });
                    }}
                  />
                  <div className="flex justify-between text-sm md:block md:pt-2 md:text-right">
                    <span className="text-slate-500 md:hidden">Subtotal</span>
                    <span className="font-medium text-slate-800">
                      {valorSubtotal === null ? '—' : formatearPesos(valorSubtotal)}
                    </span>
                  </div>
                  <button
                    type="button"
                    aria-label={`Quitar ${nombre}`}
                    onClick={function () {
                      quitarLinea(linea.varianteId);
                    }}
                    className={`${CLASES_BOTON_SECUNDARIO} px-3 py-2 text-sm`}
                  >
                    Quitar
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      <div className="flex flex-col gap-1">
        <label htmlFor="nota-entrada" className={CLASES_ETIQUETA}>
          Nota (opcional)
        </label>
        <input
          id="nota-entrada"
          maxLength={300}
          placeholder="Ej.: factura del proveedor 4521"
          value={nota}
          onChange={function (evento) {
            asignarNota(evento.target.value);
          }}
          className={CLASES_CONTROL}
        />
      </div>

      <dl
        aria-label="Resumen de la entrada"
        className="grid grid-cols-3 gap-3 rounded-lg bg-slate-50 p-3 text-sm"
      >
        <div>
          <dt className="text-slate-500">Líneas</dt>
          <dd className="font-semibold text-slate-800">{lineas.length}</dd>
        </div>
        <div>
          <dt className="text-slate-500">Unidades</dt>
          <dd className="font-semibold text-slate-800">{unidades}</dd>
        </div>
        <div>
          <dt className="text-slate-500">Valor total</dt>
          <dd className="font-semibold text-slate-800">{formatearPesos(valorTotal)}</dd>
        </div>
      </dl>

      <ErroresApi error={mutacion.error} />

      {confirmandoDescartar && (
        <div
          role="alertdialog"
          aria-labelledby="mensaje-descartar"
          className="flex flex-col gap-3 rounded-lg bg-amber-50 p-4"
        >
          <p id="mensaje-descartar" className="text-sm text-amber-900">
            Se borrarán las líneas y la nota de esta entrada.
          </p>
          <div className="flex gap-3">
            <button
              type="button"
              onClick={descartar}
              className="rounded-lg bg-amber-700 px-4 py-2 text-sm font-semibold text-white"
            >
              Confirmar descarte
            </button>
            <button
              type="button"
              onClick={function () {
                asignarConfirmandoDescartar(false);
              }}
              className={CLASES_BOTON_SECUNDARIO}
            >
              Cancelar
            </button>
          </div>
        </div>
      )}

      <div className="flex flex-wrap gap-3">
        <button
          type="submit"
          disabled={lineas.length === 0 || mutacion.isPending}
          className={CLASES_BOTON_PRINCIPAL}
        >
          {mutacion.isPending ? 'Registrando…' : 'Registrar entrada'}
        </button>
        {(lineas.length > 0 || nota.trim() !== '') && !confirmandoDescartar && (
          <button
            type="button"
            onClick={function () {
              asignarConfirmandoDescartar(true);
            }}
            className={CLASES_BOTON_SECUNDARIO}
          >
            Descartar borrador
          </button>
        )}
      </div>
    </form>
  );
}
