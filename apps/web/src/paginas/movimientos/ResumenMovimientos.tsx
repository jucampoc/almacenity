import { Heading } from '@astryxdesign/core/Heading';
import { useId } from 'react';
import { NOMBRE_VARIANTE_UNICA, type MovimientoRegistrado } from '@almacenity/tipos';
import { Boton } from '../../componentes/formulario/Boton';
import { AvisoExito } from '../../componentes/AvisoExito';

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
      className="flex flex-col gap-4 rounded-lg bg-superficie p-4 border border-borde md:p-6"
    >
      <Heading level={2} id={idTitulo} className="text-cuerpo-destacado font-semibold">
        {titulo}
      </Heading>
      <AvisoExito
        mensaje={`Se registraron ${movimientos.length} ${movimientos.length === 1 ? 'movimiento' : 'movimientos'}.`}
      />
      <ul className="flex flex-col divide-y divide-borde">
        {movimientos.map(function (movimiento) {
          return (
            <li key={movimiento.id} className="flex flex-col gap-1 py-2 text-cuerpo-pequeno">
              <span className="font-medium text-texto">
                {movimiento.producto.nombre}
                {movimiento.variante !== NOMBRE_VARIANTE_UNICA ? ` (${movimiento.variante})` : ''}
              </span>
              <span className="text-texto-suave">{describir(movimiento)}</span>
            </li>
          );
        })}
      </ul>
      <Boton onClick={alRegistrarOtro} variante="principal" className="self-start">
        {textoBoton}
      </Boton>
    </section>
  );
}
