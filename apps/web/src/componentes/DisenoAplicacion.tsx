import { LogOut } from 'lucide-react';
import { Outlet, useNavigate } from 'react-router';
import { AvisoNotificacionesPush } from '../notificaciones/AvisoNotificacionesPush';
import { useAbrirDesdeNotificacion } from '../notificaciones/useAbrirDesdeNotificacion';
import { requiereMfa } from '@almacenity/tipos';
import {
  SECCION_CONTRASENA,
  SECCION_CORREO_ACCESO,
  SECCION_MIS_SESIONES,
  SECCION_SEGURIDAD_CUENTA,
  seccionesDeBarra,
  seccionesVisibles,
} from '../rutas/secciones';
import { rutaDeEntrada } from '../sesion/almacenamiento';
import { nombreDelRol } from '../sesion/etiquetasRol';
import { useSesion } from '../sesion/useSesion';
import { useTiempoRealPedidos } from '../tiempoReal/useTiempoRealPedidos';
import { AvisoEmpresaSuspendida } from './AvisoEmpresaSuspendida';
import { AvisoSuscripcion } from './AvisoSuscripcion';
import { CLASES_BOTON_TEXTO } from './formulario/estilos';
import { TAMANO_ICONO } from './iconos';
import { BarraNavegacion } from './navegacion/BarraNavegacion';
import { MarcaAplicacion } from './navegacion/MarcaAplicacion';
import { MenuLateral } from './navegacion/MenuLateral';

export function DisenoAplicacion() {
  const { usuario, cerrarSesion, sesionCentral } = useSesion();
  const navegar = useNavigate();
  useTiempoRealPedidos();
  useAbrirDesdeNotificacion();
  const extras = [
    ...(usuario && requiereMfa(usuario.clase, usuario.permisos) ? [SECCION_SEGURIDAD_CUENTA] : []),
    ...(usuario && usuario.clase !== 'cliente' ? [SECCION_CORREO_ACCESO, SECCION_CONTRASENA] : []),
    ...(sesionCentral ? [SECCION_MIS_SESIONES] : []),
  ];
  const secciones = usuario ? [...seccionesVisibles(usuario), ...extras] : [];
  const barra = usuario ? seccionesDeBarra(usuario) : { enBarra: [], enMas: [] };
  const enMas = [...barra.enMas, ...(usuario ? extras : [])];
  const nombre = usuario?.nombre ?? '';
  const rol = usuario ? nombreDelRol(usuario) : '';

  function salir() {
    const destino = rutaDeEntrada();
    cerrarSesion();
    navegar(destino, { replace: true });
  }

  return (
    <div className="flex min-h-dvh bg-fondo">
      <MenuLateral secciones={secciones} nombre={nombre} rol={rol} alSalir={salir} />
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex min-h-16 items-center gap-3 border-b border-borde bg-superficie px-4 lg:hidden print:hidden!">
          <div className="flex min-w-0 flex-1">
            <MarcaAplicacion />
          </div>
          <div className="hidden text-right sm:block">
            <p className="text-cuerpo-pequeno text-texto">{nombre}</p>
            <p className="text-cuerpo-pequeno text-texto-suave">{rol}</p>
          </div>
          <button type="button" onClick={salir} className={CLASES_BOTON_TEXTO}>
            <LogOut size={TAMANO_ICONO.control} aria-hidden="true" />
            Salir
          </button>
        </header>
        <main className="min-w-0 flex-1 p-4 pb-24 md:p-6 md:pb-24 lg:pb-6 print:p-0">
          <AvisoEmpresaSuspendida />
          <AvisoSuscripcion />
          <AvisoNotificacionesPush />
          <Outlet />
        </main>
      </div>
      <BarraNavegacion enBarra={barra.enBarra} enMas={enMas} />
    </div>
  );
}
