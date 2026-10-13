import { MAXIMO_NOTA } from '../../pedidos/conflictos';
import { CLASES_AYUDA, CLASES_CONTROL, CLASES_ETIQUETA } from '../formulario/estilos';

interface PropiedadesCampoNota {
  valor: string;
  alCambiar: (valor: string) => void;
}

export function CampoNota({ valor, alCambiar }: PropiedadesCampoNota) {
  return (
    <div className="flex flex-col gap-2">
      <label htmlFor="nota-pedido" className={CLASES_ETIQUETA}>
        Indicaciones para la bodega (opcional)
      </label>
      <textarea
        id="nota-pedido"
        rows={3}
        maxLength={MAXIMO_NOTA}
        aria-describedby="contador-nota"
        value={valor}
        onChange={function (evento) {
          alCambiar(evento.target.value);
        }}
        className={CLASES_CONTROL}
      />
      <p id="contador-nota" className={`${CLASES_AYUDA} self-end`}>
        {`${valor.length}/${MAXIMO_NOTA}`}
      </p>
    </div>
  );
}
