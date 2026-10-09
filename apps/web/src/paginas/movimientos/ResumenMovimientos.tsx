import { useId } from 'react';
import { NOMBRE_VARIANTE_UNICA, type MovimientoRegistrado } from '@almacenity/tipos';
import { AvisoExito } from '../../componentes/AvisoExito';
import { CLASES_BOTON_PRINCIPAL } from '../../componentes/formulario/estilos';

interface PropiedadesResumenMovimientos {
  titulo: string;
  movimientos: MovimientoRegistrado[];
  describir: (movimiento: MovimientoRegistrado) => string;
  textoBoton: string;
  alRegistrarOtro: () => void;
}

export function ResumenMovimientos({
  titulo,
  movimientos,
  describir,
  textoBoton,
  alRegistrarOtro,
}: PropiedadesResumenMovimientos) {
  const idTitulo = useId();
  return (
    <section
      aria-labelledby={idTitulo}
      className="flex flex-col gap-4 rounded-xl bg-white p-4 shadow-sm md:p-6"
    >
      <h2 id={idTitulo} className="text-lg font-semibold text-slate-800">
        {titulo}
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
              <span className="text-slate-600">{describir(movimiento)}</span>
            </li>
          );
        })}
      </ul>
      <button
        type="button"
        onClick={alRegistrarOtro}
        className={`${CLASES_BOTON_PRINCIPAL} self-start`}
      >
        {textoBoton}
      </button>
    </section>
  );
}
