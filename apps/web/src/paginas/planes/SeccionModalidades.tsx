import { formatearPesos } from '../../utilidades/formato';
import { calcularCobros, MESES_PAGADOS_ANUAL, type CuentasDelPlan } from './calculos';
import { MESES_DE_DESCUENTO_ANUAL, MESES_DEL_ANIO, PLANES, TRATAMIENTO_IMPUESTOS } from './planes';

interface PropiedadesMeses {
  titulo: string;
  descripcion: string;
  pagados: number;
}

function Meses({ titulo, descripcion, pagados }: PropiedadesMeses) {
  return (
    <div className="flex flex-col gap-3">
      <h3 className="text-subtitulo text-texto">{titulo}</h3>
      <div data-meses aria-hidden="true" className="grid grid-cols-12 gap-1 sm:gap-2">
        {Array.from({ length: MESES_DEL_ANIO }, function (_, indice) {
          return (
            <span
              key={indice}
              className={`aspect-square rounded-sm ${indice < pagados ? 'bg-primario' : 'border-2 border-dashed border-primario bg-primario-suave'}`}
            />
          );
        })}
      </div>
      <p className="text-cuerpo text-texto-suave">{descripcion}</p>
    </div>
  );
}

interface FilaComparacion {
  concepto: string;
  campo: keyof CuentasDelPlan;
}

const FILAS: FilaComparacion[] = [
  { concepto: `Mes a mes, ${MESES_DEL_ANIO} cobros`, campo: 'doceMensualidades' },
  { concepto: 'Año por adelantado, 1 cobro', campo: 'totalAnual' },
  { concepto: 'Diferencia a tu favor', campo: 'descuentoAnual' },
];

export function SeccionModalidades() {
  return (
    <section
      id="modalidades"
      aria-labelledby="titulo-modalidades"
      className="scroll-mt-16 border-y border-borde bg-superficie"
    >
      <div className="mx-auto flex max-w-6xl flex-col gap-10 px-4 py-12 md:px-6 lg:py-20">
        <div data-entrada className="flex max-w-prose flex-col gap-3">
          <h2 id="titulo-modalidades" className="text-titulo text-texto lg:text-titulo-grande">
            Mes a mes o el año completo
          </h2>
          <p className="text-cuerpo-destacado text-texto-suave">
            El servicio y los límites son los mismos. Cambia cuándo pagas y cuánto pagas en total.
          </p>
        </div>
        <div className="grid gap-8 md:grid-cols-2 lg:gap-16">
          <Meses
            titulo="Pago mensual"
            descripcion={`Pagas cada mes al comenzarlo. En un año son ${MESES_DEL_ANIO} cobros.`}
            pagados={MESES_DEL_ANIO}
          />
          <Meses
            titulo="Pago anual"
            descripcion={`Pagas todo al comenzar: el valor de ${MESES_PAGADOS_ANUAL} meses. Los otros ${MESES_DE_DESCUENTO_ANUAL} no se cobran.`}
            pagados={MESES_PAGADOS_ANUAL}
          />
        </div>
        <div data-entrada className="relative overflow-x-auto">
          <table className="w-full border-collapse text-left text-cuerpo text-texto">
            <caption className="pb-3 text-left text-cuerpo text-texto-suave">
              Total por {MESES_DEL_ANIO} meses de servicio. {TRATAMIENTO_IMPUESTOS}.
            </caption>
            <thead>
              <tr className="border-b-2 border-borde-interactivo">
                <th scope="col" className="py-3 pr-3 font-semibold">
                  Forma de pago
                </th>
                {PLANES.map(function (plan) {
                  return (
                    <th key={plan.clave} scope="col" className="py-3 pl-3 text-right font-semibold">
                      {plan.nombre}
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody>
              {FILAS.map(function (fila) {
                const peso = fila.campo === 'descuentoAnual' ? 'font-semibold' : 'font-normal';
                return (
                  <tr key={fila.campo} className="border-b border-borde">
                    <th scope="row" className={`py-3 pr-3 ${peso}`}>
                      {fila.concepto}
                    </th>
                    {PLANES.map(function (plan) {
                      return (
                        <td
                          key={plan.clave}
                          className={`py-3 pl-3 text-right whitespace-nowrap tabular-nums ${peso}`}
                        >
                          {formatearPesos(calcularCobros(plan)[fila.campo])}
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}
