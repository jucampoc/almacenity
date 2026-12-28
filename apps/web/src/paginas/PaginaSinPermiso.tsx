import { Heading } from '@astryxdesign/core/Heading';
import { EnlaceTexto } from '../componentes/formulario/EnlaceTexto';
import { RUTA_INICIO } from '../rutas/navegacion';

export function PaginaSinPermiso() {
  return (
    <div className="flex flex-col gap-4">
      <Heading level={1}>Sin permiso</Heading>
      <p className="text-texto-suave">Tu rol no tiene acceso a esta sección.</p>
      <EnlaceTexto to={RUTA_INICIO} subrayado className="font-semibold">
        Volver al inicio
      </EnlaceTexto>
    </div>
  );
}
