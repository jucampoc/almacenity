import type { EmpresaPlataforma } from '@almacenity/tipos';
import { Etiqueta } from '../../componentes/Etiqueta';
import { TEXTO_ESTADO_EMPRESA, VARIANTE_ESTADO_EMPRESA } from './textos';

export function EtiquetasEmpresa({ empresa }: { empresa: EmpresaPlataforma }) {
  return (
    <div className="flex flex-wrap gap-2">
      <Etiqueta variante={VARIANTE_ESTADO_EMPRESA[empresa.estadoOperativo]}>
        {TEXTO_ESTADO_EMPRESA[empresa.estadoOperativo]}
      </Etiqueta>
      {!empresa.activa && <Etiqueta variante="neutra">Sin publicar</Etiqueta>}
      {empresa.interna && <Etiqueta variante="informacion">Interna</Etiqueta>}
    </div>
  );
}
