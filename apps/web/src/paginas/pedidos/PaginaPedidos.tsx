import { Plus } from 'lucide-react';
import { Link } from 'react-router';
import { CLASES_BOTON_PRINCIPAL } from '../../componentes/formulario/estilos';
import { TAMANO_ICONO } from '../../componentes/iconos';
import { useTituloDocumento } from '../../utilidades/useTituloDocumento';

export function PaginaPedidos() {
  useTituloDocumento('Pedidos');
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-titulo font-bold text-texto">Pedidos</h1>
        <Link to="/pedidos/nuevo" className={CLASES_BOTON_PRINCIPAL}>
          <Plus size={TAMANO_ICONO.control} aria-hidden="true" />
          Nuevo pedido
        </Link>
      </div>
      <p className="text-cuerpo text-texto-suave">El listado de pedidos llega pronto.</p>
    </div>
  );
}
