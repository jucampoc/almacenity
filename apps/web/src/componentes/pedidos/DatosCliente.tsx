import type { ClienteResumen } from '@almacenity/tipos';
import { User } from 'lucide-react';
import { Etiqueta } from '../Etiqueta';

interface PropiedadesDatosCliente {
  cliente: ClienteResumen;
}

export function DatosCliente({ cliente }: PropiedadesDatosCliente) {
  return (
    <div className="flex min-w-0 flex-1 flex-col gap-1 text-left">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-cuerpo-destacado font-semibold text-texto">{cliente.nombre}</span>
        {cliente.tieneCuenta && (
          <Etiqueta variante="informacion" icono={User}>
            Tiene cuenta
          </Etiqueta>
        )}
      </div>
      <span className="text-cuerpo-pequeno text-texto-suave">{cliente.telefono}</span>
      <span className="text-cuerpo-pequeno text-texto-suave">{cliente.direccion}</span>
    </div>
  );
}
