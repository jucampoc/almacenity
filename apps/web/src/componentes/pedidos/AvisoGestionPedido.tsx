import { TriangleAlert } from 'lucide-react';
import type { AvisoGestion } from '../../pedidos/useGestionPedido';
import { AvisoExito } from '../AvisoExito';
import { TAMANO_ICONO } from '../iconos';

export function AvisoGestionPedido({ aviso }: { aviso: AvisoGestion | null }) {
  if (!aviso) {
    return null;
  }
  if (aviso.tipo === 'exito') {
    return <AvisoExito mensaje={aviso.texto} />;
  }
  return (
    <p
      role="alert"
      className="flex items-center gap-2 rounded-md bg-advertencia-suave px-4 py-3 text-cuerpo text-advertencia-texto"
    >
      <TriangleAlert size={TAMANO_ICONO.control} className="shrink-0" aria-hidden="true" />
      {aviso.texto}
    </p>
  );
}
