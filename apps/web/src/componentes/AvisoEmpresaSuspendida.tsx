import { TriangleAlert } from 'lucide-react';
import { useSesion } from '../sesion/useSesion';
import { TAMANO_ICONO } from './iconos';

export function AvisoEmpresaSuspendida() {
  const { usuario } = useSesion();
  if (!usuario?.empresaSuspendida) {
    return null;
  }
  return (
    <section
      role="status"
      aria-labelledby="titulo-empresa-suspendida"
      className="mb-4 flex items-start gap-3 rounded-lg bg-advertencia-suave p-4 text-advertencia-texto md:mb-6 print:hidden"
    >
      <TriangleAlert size={TAMANO_ICONO.nav} className="mt-0.5 shrink-0" aria-hidden="true" />
      <div className="flex min-w-0 flex-col gap-1">
        <h2 id="titulo-empresa-suspendida" className="text-cuerpo-destacado font-semibold">
          Empresa suspendida: modo de solo lectura
        </h2>
        <p className="text-cuerpo">
          Puedes consultar la información, pero no hacer cambios. Tus empleados y clientes no pueden
          entrar ni hacer pedidos mientras dure la suspensión.
        </p>
      </div>
    </section>
  );
}
