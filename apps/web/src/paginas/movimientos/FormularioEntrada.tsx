import type { FormEvent } from 'react';
import type { LineaEntrada, SolicitudRegistrarEntrada } from '@almacenity/tipos';
import { registrarEntrada } from '../../api/inventario';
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
import { formatearPesos } from '../../utilidades/formato';
import type { EstadoReposicion, LineaReposicion } from '../../utilidades/navegacion';
import { useEstadoNavegacion } from '../../utilidades/useEstadoNavegacion';
import { formatearMontoEditable, interpretarMonto } from '../../utilidades/montos';
import { CampoEntero } from './CampoEntero';
import { DescarteBorrador } from '../../componentes/formulario/DescarteBorrador';
import {
  interpretarEntero,
  MENSAJE_CANTIDAD_INVALIDA,
  nombreLinea,
  type LineaBase,
} from './lineas';
import { ResumenLineas } from './ResumenLineas';
import { ResumenMovimientos } from './ResumenMovimientos';
import { useFormularioMovimientos } from './useFormularioMovimientos';

const CLAVE_BORRADOR_ENTRADA = 'almacenity.borrador.entrada';
const MENSAJE_COSTO_INVALIDO = 'Escribe un costo válido, por ejemplo 14.500 o 14.500,50';

interface LineaFormulario extends LineaBase {
  stockActual: number;
  cantidad: string;
  costo: string;
}

function crearLinea(elegida: VarianteElegida): LineaFormulario {
  return {
    varianteId: elegida.varianteId,
    producto: elegida.producto,
    variante: elegida.variante,
    stockActual: elegida.stockActual,
    cantidad: '1',
    costo: formatearMontoEditable(elegida.costoPromedio),
  };
}

function leerReposicion(estado: unknown): LineaReposicion[] | null {
  const reposicion = (estado as EstadoReposicion | null)?.reposicion;
  return Array.isArray(reposicion) && reposicion.length > 0 ? reposicion : null;
}

function crearLineaReposicion(linea: LineaReposicion): LineaFormulario {
  return {
    varianteId: linea.varianteId,
    producto: linea.producto,
    variante: linea.variante,
    stockActual: linea.stockActual,
    cantidad: String(linea.cantidad),
    costo: formatearMontoEditable(linea.costoPromedio),
  };
}

function textoRepetidas(cantidad: number): string {
  return cantidad === 1
    ? '1 producto ya estaba en la lista'
    : `${cantidad} productos ya estaban en la lista`;
}

function subtotal(linea: LineaFormulario): number | null {
  const cantidad = interpretarEntero(linea.cantidad, 1);
  const costo = interpretarMonto(linea.costo);
  return cantidad === null || costo === null ? null : cantidad * costo;
}

export function FormularioEntrada() {
  const reposicion = useEstadoNavegacion(leerReposicion);
  const formulario = useFormularioMovimientos<LineaFormulario, SolicitudRegistrarEntrada>(
    CLAVE_BORRADOR_ENTRADA,
    registrarEntrada,
    reposicion ? reposicion.map(crearLineaReposicion) : [],
  );
  const { lineas, errores, mutacion } = formulario;

  function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const nuevosErrores: Record<string, string> = {};
    const lineasEntrada: LineaEntrada[] = [];
    for (const linea of lineas) {
      const cantidad = interpretarEntero(linea.cantidad, 1);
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
    formulario.asignarErrores(nuevosErrores);
    if (Object.keys(nuevosErrores).length > 0) {
      return;
    }
    mutacion.mutate({ lineas: lineasEntrada, nota: formulario.texto.trim() || undefined });
  }

  if (formulario.registrados) {
    return (
      <ResumenMovimientos
        titulo="Entrada registrada"
        movimientos={formulario.registrados}
        describir={function (movimiento) {
          return `+${movimiento.cantidad} unidades · stock ${movimiento.stockResultante} · costo promedio ${formatearPesos(movimiento.costoPromedioResultante)}`;
        }}
        textoBoton="Registrar otra entrada"
        alRegistrarOtro={formulario.registrarOtro}
      />
    );
  }

  const unidades = lineas.reduce(function (total, linea) {
    return total + (interpretarEntero(linea.cantidad, 1) ?? 0);
  }, 0);
  const valorTotal = lineas.reduce(function (total, linea) {
    return total + (subtotal(linea) ?? 0);
  }, 0);

  return (
    <form
      onSubmit={enviar}
      className="flex flex-col gap-4 rounded-lg bg-superficie p-4 border border-borde md:p-6"
    >
      <BuscadorVariantes
        alElegir={function (elegida) {
          formulario.agregar(elegida, crearLinea);
        }}
      />
      {formulario.repetidasAlIniciar > 0 && (
        <p
          role="status"
          className="rounded-md bg-advertencia-suave px-3 py-2 text-cuerpo-pequeno text-advertencia-texto"
        >
          {textoRepetidas(formulario.repetidasAlIniciar)}
        </p>
      )}
      {formulario.avisoDuplicado && (
        <p
          role="status"
          className="rounded-md bg-advertencia-suave px-3 py-2 text-cuerpo-pequeno text-advertencia-texto"
        >
          {formulario.avisoDuplicado}
        </p>
      )}

      {lineas.length === 0 ? (
        <EstadoVacio mensaje="Busca un producto para agregarlo a la entrada." />
      ) : (
        <div className="flex flex-col gap-2">
          <div
            aria-hidden="true"
            className="hidden gap-3 px-3 text-cuerpo-pequeno font-medium uppercase text-texto-suave md:grid md:grid-cols-[2fr_6rem_7rem_9rem_8rem_5rem]"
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
              const valorSubtotal = subtotal(linea);
              const nombre = nombreLinea(linea);
              return (
                <li
                  key={linea.varianteId}
                  aria-label={nombre}
                  className="grid gap-3 rounded-md border border-borde p-3 md:grid-cols-[2fr_6rem_7rem_9rem_8rem_5rem] md:items-start"
                >
                  <div className="flex flex-col">
                    <span className="font-medium text-texto">{linea.producto.nombre}</span>
                    <span className="text-cuerpo-pequeno text-texto-suave">
                      {linea.producto.codigo}
                      {linea.variante ? ` · ${linea.variante}` : ''}
                    </span>
                  </div>
                  <div className="flex justify-between text-cuerpo-pequeno md:block md:pt-2 md:text-right">
                    <span className="text-texto-suave md:hidden">Stock actual</span>
                    <span className="text-texto">{linea.stockActual}</span>
                  </div>
                  <CampoEntero
                    id={`cantidad-${linea.varianteId}`}
                    etiqueta={`Cantidad de ${nombre}`}
                    valor={linea.cantidad}
                    error={errores[`cantidad-${linea.varianteId}`]}
                    referencia={formulario.registrarCampo(linea.varianteId)}
                    alCambiar={function (valor) {
                      formulario.actualizar(linea.varianteId, { cantidad: valor });
                    }}
                  />
                  <CampoMonto
                    id={`costo-${linea.varianteId}`}
                    etiqueta={`Costo unitario de ${nombre}`}
                    claseEtiqueta="md:sr-only"
                    valor={linea.costo}
                    error={errores[`costo-${linea.varianteId}`]}
                    alCambiar={function (valor) {
                      formulario.actualizar(linea.varianteId, { costo: valor });
                    }}
                  />
                  <div className="flex justify-between text-cuerpo-pequeno md:block md:pt-2 md:text-right">
                    <span className="text-texto-suave md:hidden">Subtotal</span>
                    <span className="font-medium text-texto">
                      {valorSubtotal === null ? '—' : formatearPesos(valorSubtotal)}
                    </span>
                  </div>
                  <button
                    type="button"
                    aria-label={`Quitar ${nombre}`}
                    onClick={function () {
                      formulario.quitar(linea.varianteId);
                    }}
                    className={`${CLASES_BOTON_SECUNDARIO} px-3 py-2 text-cuerpo-pequeno`}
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
          value={formulario.texto}
          onChange={function (evento) {
            formulario.asignarTexto(evento.target.value);
          }}
          className={CLASES_CONTROL}
        />
      </div>

      <ResumenLineas
        etiqueta="Resumen de la entrada"
        lineas={lineas.length}
        unidades={unidades}
        etiquetaValor="Valor total"
        valor={valorTotal}
      />

      <ErroresApi error={mutacion.error} />

      <div className="flex flex-wrap gap-3">
        <button
          type="submit"
          disabled={lineas.length === 0 || mutacion.isPending}
          className={CLASES_BOTON_PRINCIPAL}
        >
          {mutacion.isPending ? 'Registrando…' : 'Registrar entrada'}
        </button>
        {formulario.hayContenido && (
          <DescarteBorrador
            mensaje="Se borrarán las líneas y la nota de esta entrada."
            alDescartar={formulario.descartar}
          />
        )}
      </div>
    </form>
  );
}
