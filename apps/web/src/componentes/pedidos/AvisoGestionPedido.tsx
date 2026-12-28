import { Aviso } from '../Aviso';
import type { AvisoGestion } from '../../pedidos/useGestionPedido';
import { AvisoExito } from '../AvisoExito';

export function AvisoGestionPedido({ aviso }: { aviso: AvisoGestion | null }) {
  if (!aviso) {
    return null;
  }
  if (aviso.tipo === 'exito') {
    return <AvisoExito mensaje={aviso.texto} />;
  }
  return (
    <Aviso role="alert" variante="advertencia">
      {aviso.texto}
    </Aviso>
  );
}
