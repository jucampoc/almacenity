import { Heading } from '@astryxdesign/core/Heading';
import { Navigate } from 'react-router';
import { SesionesPropias } from '../componentes/cuentas/SesionesPropias';
import { RUTA_MI_CUENTA } from '../rutas/navegacion';
import { useSesion } from '../sesion/useSesion';
import { useTituloDocumento } from '../utilidades/useTituloDocumento';

export function PaginaMisSesiones() {
  useTituloDocumento('Mis sesiones');
  const { usuario } = useSesion();
  if (usuario && usuario.clase !== 'cliente') {
    return <Navigate to={RUTA_MI_CUENTA} replace />;
  }
  return (
    <div className="@container flex w-full flex-col gap-4 md:gap-6">
      <header className="flex flex-col gap-1">
        <Heading level={1}>Mis sesiones</Heading>
        <p className="text-cuerpo text-texto-suave">
          Dispositivos donde tu cuenta está abierta en esta empresa. Cada sesión se cierra sola tras
          60 minutos sin uso o 12 horas.
        </p>
      </header>
      <SesionesPropias />
    </div>
  );
}
