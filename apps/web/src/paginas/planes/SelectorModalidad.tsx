import { CLASES_ETIQUETA } from '../../componentes/formulario/estilos';
import { ETIQUETAS_MODALIDAD, MODALIDADES, type Modalidad } from './calculos';
import { MESES_DEL_ANIO } from './planes';

const EXPLICACIONES: Record<Modalidad, string> = {
  mensual: 'Un cobro al comenzar cada mes.',
  anual: `Un solo cobro por adelantado, que cubre ${MESES_DEL_ANIO} meses. El valor por mes, redondeado al peso, es solo para comparar: no se cobra cada mes.`,
};

interface PropiedadesSelectorModalidad {
  modalidad: Modalidad;
  alCambiar: (modalidad: Modalidad) => void;
}

export function SelectorModalidad({ modalidad, alCambiar }: PropiedadesSelectorModalidad) {
  return (
    <div className="flex flex-col gap-2">
      <fieldset className="flex flex-col gap-2">
        <legend className={`${CLASES_ETIQUETA} mb-2`}>Forma de pago</legend>
        <div className="grid grid-cols-2 gap-2 sm:max-w-sm">
          {MODALIDADES.map(function (opcion) {
            return (
              <label
                key={opcion}
                className="flex min-h-12 cursor-pointer items-center gap-3 rounded-md border-[1.5px] border-borde-interactivo bg-superficie px-4 text-boton text-texto has-checked:border-primario has-checked:bg-primario-suave"
              >
                <input
                  type="radio"
                  name="modalidad"
                  value={opcion}
                  checked={modalidad === opcion}
                  onChange={function () {
                    alCambiar(opcion);
                  }}
                  className="h-5 w-5 shrink-0"
                />
                {ETIQUETAS_MODALIDAD[opcion]}
              </label>
            );
          })}
        </div>
      </fieldset>
      <p role="status" className="text-cuerpo text-texto-suave">
        {EXPLICACIONES[modalidad]}
      </p>
    </div>
  );
}
