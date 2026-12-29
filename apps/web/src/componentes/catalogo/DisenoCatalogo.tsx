import { Outlet, useMatch } from 'react-router';
import { useConfiguracionCentral } from '../../carrito/useCompraCentral';
import { AnclaBoton } from '../formulario/AnclaBoton';
import { EnlaceBoton } from '../formulario/EnlaceBoton';
import { RUTA_INICIO, type EstadoInicioSesion } from '../../rutas/navegacion';
import { AvisoNotificacionesPush } from '../../notificaciones/AvisoNotificacionesPush';
import { RUTA_INICIAR_SESION } from '../../sesion/almacenamiento';
import { useSesion } from '../../sesion/useSesion';
import { BotonTema } from '../BotonTema';
import { MarcaAplicacion } from '../navegacion/MarcaAplicacion';
import { AvisoComprasSuspendidas } from './AvisoComprasSuspendidas';
import { BotonCarrito } from './BotonCarrito';
import { NavegacionCliente } from './NavegacionCliente';

const ORIGEN_CATALOGO: EstadoInicioSesion = { origen: '/catalogo' };

function EnlaceEntrada() {
  const { entradaCentral } = useConfiguracionCentral();
  const central = entradaCentral === undefined ? null : new URL(entradaCentral);
  if (central !== null && central.origin !== window.location.origin) {
    return (
      <AnclaBoton href={central.href} variante="principal">
        Iniciar sesión
      </AnclaBoton>
    );
  }
  return (
    <EnlaceBoton
      to={{ pathname: RUTA_INICIAR_SESION, search: central?.search }}
      state={ORIGEN_CATALOGO}
      variante="principal"
    >
      Iniciar sesión
    </EnlaceBoton>
  );
}

function AccesoSesion() {
  const { usuario, cargando } = useSesion();
  if (usuario) {
    return (
      <div className="flex items-center gap-3">
        <span className="hidden text-cuerpo-pequeno font-medium text-texto sm:inline">
          {usuario.nombre}
        </span>
        <EnlaceBoton to={RUTA_INICIO} variante="secundario">
          Mi panel
        </EnlaceBoton>
      </div>
    );
  }
  if (cargando) {
    return null;
  }
  return <EnlaceEntrada />;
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
          <BotonTema />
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
