import { formatearPesos } from '../../utilidades/formato';
import { Aviso } from '../Aviso';

interface PropiedadesAvisoCompraMinima {
  minimo: number;
  total?: number;
}

export function AvisoCompraMinima({ minimo, total }: PropiedadesAvisoCompraMinima) {
  const falta = total === undefined ? 0 : minimo - total;
  return (
    <Aviso role="status" variante={falta > 0 ? 'advertencia' : 'informacion'}>
      {falta > 0
        ? `La compra mínima es de ${formatearPesos(minimo)}. Te faltan ${formatearPesos(falta)}.`
        : `La compra mínima es de ${formatearPesos(minimo)}.`}
    </Aviso>
  );
}
