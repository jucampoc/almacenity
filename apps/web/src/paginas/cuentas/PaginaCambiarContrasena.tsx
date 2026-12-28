import { Heading } from '@astryxdesign/core/Heading';
import { FormularioContrasena } from '../../componentes/cuentas/FormularioContrasena';
import { RUTA_INICIO } from '../../rutas/navegacion';
import { useTituloDocumento } from '../../utilidades/useTituloDocumento';

const CLASES_TARJETA =
  'flex min-w-0 flex-col gap-4 rounded-lg border border-borde bg-superficie p-4 md:p-6';

export function PaginaCambiarContrasena() {
  useTituloDocumento('Contraseña');
  return (
    <div className="flex w-full max-w-xl flex-col gap-4 md:gap-6">
      <Heading level={1}>Contraseña</Heading>
      <FormularioContrasena origen={RUTA_INICIO} className={CLASES_TARJETA} />
    </div>
  );
}
