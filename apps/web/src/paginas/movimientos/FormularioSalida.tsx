import type { FormEvent } from 'react';
import type { LineaSalida, SolicitudRegistrarSalida } from '@almacenity/tipos';
import { registrarSalida } from '../../api/inventario';
import { EstadoVacio } from '../../componentes/EstadoVacio';
import { ErroresApi } from '../../componentes/formulario/ErroresApi';
import {
  CLASES_BOTON_PRINCIPAL,
  CLASES_BOTON_SECUNDARIO,
} from '../../componentes/formulario/estilos';
import {
  BuscadorVariantes,
  type VarianteElegida,
} from '../../componentes/inventario/BuscadorVariantes';
import { CampoEntero } from './CampoEntero';
import { CampoMotivo } from './CampoMotivo';
import { DescarteBorrador } from '../../componentes/formulario/DescarteBorrador';
import {
  formatearDiferencia,
  interpretarEntero,
  MENSAJE_CANTIDAD_INVALIDA,
  MENSAJE_MOTIVO_INVALIDO,
  motivoValido,
  nombreLinea,
  type LineaBase,
} from './lineas';
import { ResumenLineas } from './ResumenLineas';
import { ResumenMovimientos } from './ResumenMovimientos';
import { useFormularioMovimientos } from './useFormularioMovimientos';

const CLAVE_BORRADOR_SALIDA = 'almacenity.borrador.salida';
const SUGERENCIAS_SALIDA = [
  'Producto dañado',
  'Consumo interno',
  'Muestra comercial',
  'Pérdida',
  'Devolución al proveedor',
];

interface LineaFormulario extends LineaBase {
  stockDisponible: number;
  costoPromedio: number;
  cantidad: string;
}

function crearLinea(elegida: VarianteElegida): LineaFormulario {
  return {
    varianteId: elegida.varianteId,
    producto: elegida.producto,
    variante: elegida.variante,
    stockDisponible: elegida.stockDisponible,
    costoPromedio: elegida.costoPromedio,
    cantidad: '1',
  };
}

export function FormularioSalida() {
  const formulario = useFormularioMovimientos<LineaFormulario, SolicitudRegistrarSalida>(
    CLAVE_BORRADOR_SALIDA,
    registrarSalida,
  );
  const { lineas, errores, mutacion } = formulario;

  function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const nuevosErrores: Record<string, string> = {};
    const lineasSalida: LineaSalida[] = [];
    for (const linea of lineas) {
      const cantidad = interpretarEntero(linea.cantidad, 1);
      if (cantidad === null) {
        nuevosErrores[`cantidad-${linea.varianteId}`] = MENSAJE_CANTIDAD_INVALIDA;
      } else {
        lineasSalida.push({ varianteId: linea.varianteId, cantidad });
      }
    }
    if (!motivoValido(formulario.texto)) {
      nuevosErrores.motivo = MENSAJE_MOTIVO_INVALIDO;
    }
    formulario.asignarErrores(nuevosErrores);
    if (Object.keys(nuevosErrores).length > 0) {
      return;
    }
    mutacion.mutate({ lineas: lineasSalida, motivo: formulario.texto.trim() });
  }

  if (formulario.registrados) {
    return (
      <ResumenMovimientos
        titulo="Salida registrada"
        movimientos={formulario.registrados}
        describir={function (movimiento) {
          return `${formatearDiferencia(movimiento.cantidad)} unidades · stock ${movimiento.stockResultante}`;
        }}
        textoBoton="Registrar otra salida"
        alRegistrarOtro={formulario.registrarOtro}
      />
    );
  }

  const unidades = lineas.reduce(function (total, linea) {
    return total + (interpretarEntero(linea.cantidad, 1) ?? 0);
  }, 0);
  const valorCosto = lineas.reduce(function (total, linea) {
    return total + (interpretarEntero(linea.cantidad, 1) ?? 0) * linea.costoPromedio;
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
      {formulario.avisoDuplicado && (
        <p
          role="status"
          className="rounded-md bg-advertencia-suave px-3 py-2 text-cuerpo-pequeno text-advertencia-texto"
        >
          {formulario.avisoDuplicado}
        </p>
      )}

      {lineas.length === 0 ? (
        <EstadoVacio mensaje="Busca un producto para agregarlo a la salida." />
      ) : (
        <div className="flex flex-col gap-2">
          <div
            aria-hidden="true"
            className="hidden gap-3 px-3 text-cuerpo-pequeno font-medium uppercase text-texto-suave md:grid md:grid-cols-[2fr_7rem_7rem_5rem]"
          >
            <span>Producto</span>
            <span className="text-right">Disponible</span>
            <span>Cantidad</span>
            <span />
          </div>
          <ul aria-label="Líneas de la salida" className="flex flex-col gap-2">
            {lineas.map(function (linea) {
              const nombre = nombreLinea(linea);
              return (
                <li
                  key={linea.varianteId}
                  aria-label={nombre}
                  className="grid gap-3 rounded-md border border-borde p-3 md:grid-cols-[2fr_7rem_7rem_5rem] md:items-start"
                >
                  <div className="flex flex-col">
                    <span className="font-medium text-texto">{linea.producto.nombre}</span>
                    <span className="text-cuerpo-pequeno text-texto-suave">
                      {linea.producto.codigo}
                      {linea.variante ? ` · ${linea.variante}` : ''}
                    </span>
                  </div>
                  <div className="flex justify-between text-cuerpo-pequeno md:block md:pt-2 md:text-right">
                    <span className="text-texto-suave md:hidden">Disponible</span>
                    <span className="text-texto">{linea.stockDisponible}</span>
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

      <CampoMotivo
        id="motivo-salida"
        valor={formulario.texto}
        sugerencias={SUGERENCIAS_SALIDA}
        error={errores.motivo}
        alCambiar={formulario.asignarTexto}
      />

      <ResumenLineas
        etiqueta="Resumen de la salida"
        lineas={lineas.length}
        unidades={unidades}
        etiquetaValor="Valor al costo"
        valor={valorCosto}
      />

      <ErroresApi error={mutacion.error} />

      <div className="flex flex-wrap gap-3">
        <button
          type="submit"
          disabled={lineas.length === 0 || mutacion.isPending}
          className={CLASES_BOTON_PRINCIPAL}
        >
          {mutacion.isPending ? 'Registrando…' : 'Registrar salida'}
        </button>
        {formulario.hayContenido && (
          <DescarteBorrador
            mensaje="Se borrarán las líneas y el motivo de esta salida."
            alDescartar={formulario.descartar}
          />
        )}
      </div>
    </form>
  );
}
