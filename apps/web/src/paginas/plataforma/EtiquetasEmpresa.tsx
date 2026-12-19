import type { EmpresaPlataforma } from '@almacenity/tipos';
import { Etiqueta } from '../../componentes/Etiqueta';
import {
  TEXTO_ESTADO_EMPRESA,
  TEXTO_SUSCRIPCION,
  VARIANTE_ESTADO_COMERCIAL,
  VARIANTE_ESTADO_EMPRESA,
} from './textos';

export function EtiquetasEmpresa({ empresa }: { empresa: EmpresaPlataforma }) {
  return (
    <div className="flex flex-wrap gap-2">
      <Etiqueta variante={VARIANTE_ESTADO_EMPRESA[empresa.estadoOperativo]}>
        {TEXTO_ESTADO_EMPRESA[empresa.estadoOperativo]}
      </Etiqueta>
      {empresa.suspendidaPorImpago && <Etiqueta variante="peligro">Por impago</Etiqueta>}
      {empresa.suscripcion && (
        <Etiqueta variante={VARIANTE_ESTADO_COMERCIAL[empresa.suscripcion.estadoComercial]}>
          {`Suscripción: ${TEXTO_SUSCRIPCION[empresa.suscripcion.estadoComercial].toLowerCase()}`}
        </Etiqueta>
      )}
      {!empresa.activa && <Etiqueta variante="neutra">Sin publicar</Etiqueta>}
      {empresa.interna && <Etiqueta variante="informacion">Interna</Etiqueta>}
    </div>
  );
}
