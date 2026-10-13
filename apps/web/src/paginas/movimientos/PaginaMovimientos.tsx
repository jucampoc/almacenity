import type { ComponentType } from 'react';
import { useSearchParams } from 'react-router';
import { FormularioAjuste } from './FormularioAjuste';
import { FormularioEntrada } from './FormularioEntrada';
import { FormularioSalida } from './FormularioSalida';

interface PestanaMovimiento {
  id: string;
  etiqueta: string;
  Formulario: ComponentType;
}

const PESTANAS: PestanaMovimiento[] = [
  { id: 'entrada', etiqueta: 'Registrar entrada', Formulario: FormularioEntrada },
  { id: 'salida', etiqueta: 'Registrar salida', Formulario: FormularioSalida },
  { id: 'ajuste', etiqueta: 'Ajuste', Formulario: FormularioAjuste },
];

const PARAMETRO_PESTANA = 'tipo';

export function PaginaMovimientos() {
  const [parametros, asignarParametros] = useSearchParams();
  const activa =
    PESTANAS.find(function (pestana) {
      return pestana.id === parametros.get(PARAMETRO_PESTANA);
    }) ?? PESTANAS[0];
  const Formulario = activa.Formulario;

  function elegir(id: string) {
    asignarParametros(
      function (anteriores) {
        const siguientes = new URLSearchParams(anteriores);
        siguientes.set(PARAMETRO_PESTANA, id);
        return siguientes;
      },
      { replace: true },
    );
  }

  return (
    <div className="flex max-w-5xl flex-col gap-4">
      <h1 className="text-titulo font-bold text-texto">Entradas y salidas</h1>
      <div
        role="tablist"
        aria-label="Tipo de movimiento"
        className="flex gap-2 border-b border-borde"
      >
        {PESTANAS.map(function (pestana) {
          const seleccionada = pestana.id === activa.id;
          return (
            <button
              key={pestana.id}
              id={`pestana-${pestana.id}`}
              type="button"
              role="tab"
              aria-selected={seleccionada}
              aria-controls={`panel-${pestana.id}`}
              tabIndex={seleccionada ? 0 : -1}
              onClick={function () {
                elegir(pestana.id);
              }}
              className={
                seleccionada
                  ? '-mb-px border-b-2 border-primario px-3 py-2 text-cuerpo-pequeno font-semibold text-texto'
                  : 'px-3 py-2 text-cuerpo-pequeno text-texto-suave hover:text-texto'
              }
            >
              {pestana.etiqueta}
            </button>
          );
        })}
      </div>
      <div role="tabpanel" id={`panel-${activa.id}`} aria-labelledby={`pestana-${activa.id}`}>
        <Formulario key={activa.id} />
      </div>
    </div>
  );
}
