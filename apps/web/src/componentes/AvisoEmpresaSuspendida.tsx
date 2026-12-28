import { Heading } from '@astryxdesign/core/Heading';
import { Aviso } from './Aviso';
import { useSesion } from '../sesion/useSesion';

export function AvisoEmpresaSuspendida() {
  const { usuario } = useSesion();
  if (!usuario?.empresaSuspendida) {
    return null;
  }
  return (
    <Aviso
      role="status"
      aria-labelledby="titulo-empresa-suspendida"
      variante="advertencia"
      className="mb-4 md:mb-6 print:hidden"
    >
      <div className="flex min-w-0 flex-col gap-1">
        <Heading
          level={2}
          id="titulo-empresa-suspendida"
          className="text-cuerpo-destacado font-semibold"
        >
          Empresa suspendida: modo de solo lectura
        </Heading>
        <p className="text-cuerpo">
          Puedes consultar la información, pero no hacer cambios. Tus empleados y clientes no pueden
          entrar ni hacer pedidos mientras dure la suspensión.
        </p>
      </div>
    </Aviso>
  );
}
