import type { FormEvent } from 'react';
import type { LineaAjuste, SolicitudRegistrarAjuste } from '@almacenity/tipos';
import { registrarAjuste } from '../../api/inventario';
import { Etiqueta } from '../../componentes/Etiqueta';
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
import { DescarteBorrador } from './DescarteBorrador';
import {
  formatearDiferencia,
  interpretarEntero,
  MENSAJE_MOTIVO_INVALIDO,
  motivoValido,
  nombreLinea,
  type LineaBase,
} from './lineas';
import { ResumenMovimientos } from './ResumenMovimientos';
import { useFormularioMovimientos } from './useFormularioMovimientos';

const CLAVE_BORRADOR_AJUSTE = 'almacenity.borrador.ajuste';
const MENSAJE_CONTADO_INVALIDO = 'Escribe un número entero mayor o igual a 0';
const MENSAJE_SIN_DIFERENCIA = 'Sin diferencia: quita esta línea';
const SUGERENCIAS_AJUSTE = [
  'Conteo físico',
  'Corrección de un registro anterior',
  'Producto encontrado',
  'Producto no encontrado',
];

interface LineaFormulario extends LineaBase {
  stockActual: number;
  activo: boolean;
  contado: string;
}

function crearLinea(elegida: VarianteElegida): LineaFormulario {
  return {
    varianteId: elegida.varianteId,
    producto: elegida.producto,
    variante: elegida.variante,
    stockActual: elegida.stockActual,
    activo: elegida.activo,
    contado: '',
  };
}

function diferencia(linea: LineaFormulario): number | null {
  const contado = interpretarEntero(linea.contado, 0);
  return contado === null ? null : contado - linea.stockActual;
}

function Diferencia({ valor }: { valor: number | null }) {
  if (valor === null) {
    return <span className="text-slate-400">—</span>;
  }
  if (valor === 0) {
    return <span className="text-slate-500">Sin diferencia</span>;
  }
  return (
    <span className={`font-semibold ${valor > 0 ? 'text-emerald-700' : 'text-red-700'}`}>
      {formatearDiferencia(valor)}
    </span>
  );
}

export function FormularioAjuste() {
  const formulario = useFormularioMovimientos<LineaFormulario, SolicitudRegistrarAjuste>(
    CLAVE_BORRADOR_AJUSTE,
    registrarAjuste,
  );
  const { lineas, errores, mutacion } = formulario;

  function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const nuevosErrores: Record<string, string> = {};
    const lineasAjuste: LineaAjuste[] = [];
    for (const linea of lineas) {
      const contado = interpretarEntero(linea.contado, 0);
      if (contado === null) {
        nuevosErrores[`contado-${linea.varianteId}`] = MENSAJE_CONTADO_INVALIDO;
      } else if (contado === linea.stockActual) {
        nuevosErrores[`contado-${linea.varianteId}`] = MENSAJE_SIN_DIFERENCIA;
      } else {
        lineasAjuste.push({ varianteId: linea.varianteId, stockContado: contado });
      }
    }
    if (!motivoValido(formulario.texto)) {
      nuevosErrores.motivo = MENSAJE_MOTIVO_INVALIDO;
    }
    formulario.asignarErrores(nuevosErrores);
    if (Object.keys(nuevosErrores).length > 0) {
      return;
    }
    mutacion.mutate({ lineas: lineasAjuste, motivo: formulario.texto.trim() });
  }

  if (formulario.registrados) {
    return (
      <ResumenMovimientos
        titulo="Ajuste registrado"
        movimientos={formulario.registrados}
        describir={function (movimiento) {
          return `${formatearDiferencia(movimiento.cantidad)} unidades · stock ${movimiento.stockResultante}`;
        }}
        textoBoton="Registrar otro ajuste"
        alRegistrarOtro={formulario.registrarOtro}
      />
    );
  }

  return (
    <form
      onSubmit={enviar}
      className="flex flex-col gap-4 rounded-xl bg-white p-4 shadow-sm md:p-6"
    >
      <BuscadorVariantes
        incluirInactivos
        alElegir={function (elegida) {
          formulario.agregar(elegida, crearLinea);
        }}
      />
      {formulario.avisoDuplicado && (
        <p role="status" className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">
          {formulario.avisoDuplicado}
        </p>
      )}

      {lineas.length === 0 ? (
        <EstadoVacio mensaje="Busca un producto para agregarlo al ajuste." />
      ) : (
        <div className="flex flex-col gap-2">
          <div
            aria-hidden="true"
            className="hidden gap-3 px-3 text-xs font-medium uppercase text-slate-500 md:grid md:grid-cols-[2fr_6rem_7rem_8rem_5rem]"
          >
            <span>Producto</span>
            <span className="text-right">En sistema</span>
            <span>Contado</span>
            <span className="text-right">Diferencia</span>
            <span />
          </div>
          <ul aria-label="Líneas del ajuste" className="flex flex-col gap-2">
            {lineas.map(function (linea) {
              const nombre = nombreLinea(linea);
              return (
                <li
                  key={linea.varianteId}
                  aria-label={nombre}
                  className="grid gap-3 rounded-lg border border-slate-200 p-3 md:grid-cols-[2fr_6rem_7rem_8rem_5rem] md:items-start"
                >
                  <div className="flex flex-col gap-1">
                    <span className="flex flex-wrap items-center gap-2 font-medium text-slate-800">
                      {linea.producto.nombre}
                      {!linea.activo && <Etiqueta variante="neutra">Inactivo</Etiqueta>}
                    </span>
                    <span className="text-xs text-slate-500">
                      {linea.producto.codigo}
                      {linea.variante ? ` · ${linea.variante}` : ''}
                    </span>
                    {!linea.activo && (
                      <span className="text-xs text-amber-800">Solo se puede ajustar a 0</span>
                    )}
                  </div>
                  <div className="flex justify-between text-sm md:block md:pt-2 md:text-right">
                    <span className="text-slate-500 md:hidden">En sistema</span>
                    <span className="text-slate-800">{linea.stockActual}</span>
                  </div>
                  <CampoEntero
                    id={`contado-${linea.varianteId}`}
                    etiqueta={`Contado de ${nombre}`}
                    valor={linea.contado}
                    error={errores[`contado-${linea.varianteId}`]}
                    referencia={formulario.registrarCampo(linea.varianteId)}
                    alCambiar={function (valor) {
                      formulario.actualizar(linea.varianteId, { contado: valor });
                    }}
                  />
                  <div
                    aria-label={`Diferencia de ${nombre}`}
                    className="flex justify-between text-sm md:block md:pt-2 md:text-right"
                  >
                    <span className="text-slate-500 md:hidden">Diferencia</span>
                    <Diferencia valor={diferencia(linea)} />
                  </div>
                  <button
                    type="button"
                    aria-label={`Quitar ${nombre}`}
                    onClick={function () {
                      formulario.quitar(linea.varianteId);
                    }}
                    className={`${CLASES_BOTON_SECUNDARIO} px-3 py-2 text-sm`}
                  >
                    Quitar
                  </button>
                </li>
              );
            })}
          </ul>
          <p className="text-xs text-slate-500">
            El sistema recalcula la diferencia al guardar con el stock de ese momento.
          </p>
        </div>
      )}

      <CampoMotivo
        id="motivo-ajuste"
        valor={formulario.texto}
        sugerencias={SUGERENCIAS_AJUSTE}
        error={errores.motivo}
        alCambiar={formulario.asignarTexto}
      />

      <ErroresApi error={mutacion.error} />

      <div className="flex flex-wrap gap-3">
        <button
          type="submit"
          disabled={lineas.length === 0 || mutacion.isPending}
          className={CLASES_BOTON_PRINCIPAL}
        >
          {mutacion.isPending ? 'Registrando…' : 'Registrar ajuste'}
        </button>
        {formulario.hayContenido && (
          <DescarteBorrador
            mensaje="Se borrarán las líneas y el motivo de este ajuste."
            alDescartar={formulario.descartar}
          />
        )}
      </div>
    </form>
  );
}
