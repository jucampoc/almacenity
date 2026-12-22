import { Link, Navigate } from 'react-router';
import { useCompraCentral } from '../carrito/useCompraCentral';
import { useComprasDisponibles } from '../carrito/useComprasDisponibles';
import { IndicadorCarga } from '../componentes/IndicadorCarga';
import { AvisoCompraNoDisponible } from '../componentes/catalogo/AvisoCompraNoDisponible';
import { AvisoComprasSuspendidas } from '../componentes/catalogo/AvisoComprasSuspendidas';
import { CLASES_BOTON_PRINCIPAL } from '../componentes/formulario/estilos';
import { RUTA_INICIO } from '../rutas/navegacion';
import { useSesion } from '../sesion/useSesion';
import { useTituloDocumento } from '../utilidades/useTituloDocumento';

function Explicacion({ compraCentral }: { compraCentral: string }) {
  if (compraCentral === 'no_disponible') {
    return <AvisoCompraNoDisponible />;
  }
  if (compraCentral === 'disponible') {
    return (
      <p className="text-cuerpo text-texto">
        Tu cuenta se crea con tu correo al comprar: agrega productos al carrito y elige «Continuar
        compra». Te enviaremos un enlace para confirmar el correo y elegir tu contraseña. Si ya
        tienes una cuenta, allí mismo inicias sesión y completas tus datos.
      </p>
    );
  }
  return (
    <p className="text-cuerpo text-texto">
      Las cuentas de cliente se crean con correo electrónico desde la compra, y esta tienda todavía
      no la tiene habilitada. Mientras tanto puedes ver el catálogo y enviar tu pedido por WhatsApp
      desde el carrito.
    </p>
  );
}

export function PaginaRegistro() {
  useTituloDocumento('Crear cuenta');
  const { usuario, cargando } = useSesion();
  const comprasDisponibles = useComprasDisponibles();
  const compraCentral = useCompraCentral();

  if (cargando || compraCentral === 'cargando') {
    return <IndicadorCarga />;
  }
  if (usuario) {
    return <Navigate to={RUTA_INICIO} replace />;
  }
  const alCarrito = comprasDisponibles && compraCentral === 'disponible';
  return (
    <main className="flex min-h-dvh items-center justify-center bg-fondo px-4 py-8">
      <div className="flex w-full max-w-md flex-col gap-4 rounded-lg border border-borde bg-superficie p-6">
        <img
          src="/logo-completo.webp"
          alt="Almacenity"
          width={120}
          height={96}
          className="mx-auto"
        />
        <h1 className="text-center text-titulo text-texto">Crear cuenta</h1>
        {comprasDisponibles ? (
          <Explicacion compraCentral={compraCentral} />
        ) : (
          <AvisoComprasSuspendidas />
        )}
        <Link
          to={alCarrito ? '/catalogo/carrito' : '/catalogo'}
          className={`${CLASES_BOTON_PRINCIPAL} text-center`}
        >
          {alCarrito ? 'Ir al carrito' : 'Ver el catálogo'}
        </Link>
      </div>
    </main>
  );
}
