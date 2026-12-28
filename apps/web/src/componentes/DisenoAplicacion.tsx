import { LogOut } from 'lucide-react';
import { Outlet, useNavigate } from 'react-router';
import { Boton } from './formulario/Boton';
import { AvisoNotificacionesPush } from '../notificaciones/AvisoNotificacionesPush';
import { useAbrirDesdeNotificacion } from '../notificaciones/useAbrirDesdeNotificacion';
import { seccionesDeBarra, seccionesVisibles } from '../rutas/secciones';
import { RUTA_INICIAR_SESION } from '../sesion/almacenamiento';
import { nombreDelRol } from '../sesion/etiquetasRol';
import { useSesion } from '../sesion/useSesion';
import { useTiempoRealPedidos } from '../tiempoReal/useTiempoRealPedidos';
import { AvisoEmpresaSuspendida } from './AvisoEmpresaSuspendida';
import { AvisoSuscripcion } from './AvisoSuscripcion';
import { BotonTema } from './BotonTema';
import { BarraNavegacion } from './navegacion/BarraNavegacion';
import { EnlaceCuenta } from './navegacion/EnlaceCuenta';
import { MarcaAplicacion } from './navegacion/MarcaAplicacion';
import { MenuLateral } from './navegacion/MenuLateral';

export function DisenoAplicacion() {
  const { usuario, cerrarSesion } = useSesion();
  const navegar = useNavigate();
  useTiempoRealPedidos();
  useAbrirDesdeNotificacion();
  const secciones = usuario ? seccionesVisibles(usuario) : [];
  const barra = usuario ? seccionesDeBarra(usuario) : { enBarra: [], enMas: [] };
  const nombre = usuario?.nombre ?? '';
  const rol = usuario ? nombreDelRol(usuario) : '';

  function salir() {
    cerrarSesion();
    navegar(RUTA_INICIAR_SESION, { replace: true });
  }

  return (
    <div className="flex min-h-dvh bg-fondo">
      <MenuLateral secciones={secciones} nombre={nombre} rol={rol} alSalir={salir} />
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex min-h-16 items-center gap-3 border-b border-borde bg-superficie px-4 lg:hidden print:hidden!">
          <div className="flex min-w-0 flex-1">
            <MarcaAplicacion compacta />
          </div>
          <EnlaceCuenta nombre={nombre} rol={rol} compacto />
          <BotonTema />
          <Boton onClick={salir} variante="texto" icono={LogOut}>
            Salir
          </Boton>
        </header>
        <main className="min-w-0 flex-1 p-4 pb-24 md:p-6 md:pb-24 lg:pb-6 print:p-0">
          <AvisoEmpresaSuspendida />
          <AvisoSuscripcion />
          <AvisoNotificacionesPush />
          <Outlet />
        </main>
      </div>
      <BarraNavegacion enBarra={barra.enBarra} enMas={barra.enMas} />
    </div>
  );
}
