import { ShoppingCart } from 'lucide-react';
import { Link, Outlet, useMatch } from 'react-router';
import { useCarrito } from '../../carrito/useCarrito';
import { RUTA_INICIO, type EstadoInicioSesion } from '../../rutas/navegacion';
import { AvisoNotificacionesPush } from '../../notificaciones/AvisoNotificacionesPush';
import { useSesion } from '../../sesion/useSesion';
import { CLASES_BOTON_PRINCIPAL, CLASES_BOTON_SECUNDARIO } from '../formulario/estilos';
import { TAMANO_ICONO } from '../iconos';
import { MarcaAplicacion } from '../navegacion/MarcaAplicacion';
import { AvisoComprasSuspendidas } from './AvisoComprasSuspendidas';
import { NavegacionCliente } from './NavegacionCliente';

const ORIGEN_CATALOGO: EstadoInicioSesion = { origen: '/catalogo' };

function AccesoSesion() {
  const { usuario, cargando } = useSesion();
  if (usuario) {
    return (
      <div className="flex items-center gap-3">
        <span className="hidden text-cuerpo-pequeno font-medium text-texto sm:inline">
          {usuario.nombre}
        </span>
        <Link to={RUTA_INICIO} className={`${CLASES_BOTON_SECUNDARIO} px-3`}>
          Mi panel
        </Link>
      </div>
    );
  }
  if (cargando) {
    return null;
  }
  return (
    <Link to="/iniciar-sesion" state={ORIGEN_CATALOGO} className={`${CLASES_BOTON_PRINCIPAL} px-3`}>
      Iniciar sesión
    </Link>
  );
}

const MAXIMO_VISIBLE = 99;

function BotonCarrito() {
  const { unidades } = useCarrito();
  const etiqueta =
    unidades === 0
      ? 'Carrito vacío'
      : `Carrito, ${unidades} ${unidades === 1 ? 'unidad' : 'unidades'}`;
  return (
    <Link
      to="/catalogo/carrito"
      aria-label={etiqueta}
      className={`${CLASES_BOTON_SECUNDARIO} px-3`}
    >
      <ShoppingCart size={TAMANO_ICONO.control} aria-hidden="true" />
      <span className="hidden sm:inline">Carrito</span>
      {unidades > 0 && (
        <span
          aria-hidden="true"
          className="inline-flex h-[22px] min-w-[22px] items-center justify-center rounded-full bg-texto px-1.5 text-etiqueta font-bold text-superficie tabular-nums"
        >
          {unidades > MAXIMO_VISIBLE ? `${MAXIMO_VISIBLE}+` : unidades}
        </span>
      )}
    </Link>
  );
}

const CLASES_ANCHO_COMPLETO = 'w-full';
const CLASES_ANCHO_COMODO = 'mx-auto max-w-6xl';

export function DisenoCatalogo() {
  const { usuario } = useSesion();
  const esCliente = usuario?.clase === 'cliente';
  const enCatalogo = useMatch({ path: '/catalogo', end: true }) !== null;
  const enInicio = useMatch({ path: RUTA_INICIO, end: true }) !== null;
  const esListado = enCatalogo || (esCliente && enInicio);
  return (
    <div className="min-h-dvh bg-fondo">
      <header className="sticky top-0 z-30 flex min-h-16 items-center gap-2 border-b border-borde bg-superficie px-4 py-2">
        <MarcaAplicacion compacta className="shrink-0" />
        <div className="ml-auto flex items-center gap-2">
          {esCliente ? (
            <NavegacionCliente carrito={<BotonCarrito />} />
          ) : (
            <>
              <BotonCarrito />
              <AccesoSesion />
            </>
          )}
        </div>
      </header>
      <main className={`${esListado ? CLASES_ANCHO_COMPLETO : CLASES_ANCHO_COMODO} p-4 md:p-6`}>
        <AvisoComprasSuspendidas />
        {usuario && <AvisoNotificacionesPush />}
        <Outlet />
      </main>
    </div>
  );
}
