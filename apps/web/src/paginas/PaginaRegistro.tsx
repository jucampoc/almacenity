import { BotonTemaEsquina } from '../componentes/BotonTema';
import { Heading } from '@astryxdesign/core/Heading';
import { Navigate } from 'react-router';
import { EnlaceBoton } from '../componentes/formulario/EnlaceBoton';
import { useCompraCentral } from '../carrito/useCompraCentral';
import { useComprasDisponibles } from '../carrito/useComprasDisponibles';
import { IndicadorCarga } from '../componentes/IndicadorCarga';
import { AvisoCompraNoDisponible } from '../componentes/catalogo/AvisoCompraNoDisponible';
import { AvisoComprasSuspendidas } from '../componentes/catalogo/AvisoComprasSuspendidas';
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
    <main className="relative flex min-h-dvh items-center justify-center bg-fondo px-4 py-16">
      <BotonTemaEsquina />
      <div className="flex w-full max-w-md flex-col gap-4 rounded-lg border border-borde bg-superficie p-6">
        <img
          src="/logo-completo.webp"
          alt="Almacenity"
          width={120}
          height={96}
          className="mx-auto rounded-lg"
        />
        <Heading level={1} className="text-center">
          Crear cuenta
        </Heading>
        {comprasDisponibles ? (
          <Explicacion compraCentral={compraCentral} />
        ) : (
          <AvisoComprasSuspendidas />
        )}
        <EnlaceBoton to={alCarrito ? '/catalogo/carrito' : '/catalogo'} variante="principal">
          {alCarrito ? 'Ir al carrito' : 'Ver el catálogo'}
        </EnlaceBoton>
      </div>
    </main>
  );
}
