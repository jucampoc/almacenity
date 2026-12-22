import { useEffect } from 'react';
import { Link } from 'react-router';
import { CLASES_BOTON_PRINCIPAL, CLASES_BOTON_SECUNDARIO } from '../componentes/formulario/estilos';
import { borrarIntentoGoogle } from '../sesion/intentoGoogle';
import { RUTA_INICIAR_SESION } from '../sesion/almacenamiento';
import { useTituloDocumento } from '../utilidades/useTituloDocumento';
import { RUTA_PLANES } from './portada/sitio';

export function PaginaRegistroGoogle() {
  useTituloDocumento('Suscripción');

  useEffect(function () {
    borrarIntentoGoogle();
  }, []);

  return (
    <main className="flex min-h-dvh items-center justify-center bg-fondo px-4 py-8">
      <section className="flex w-full max-w-md flex-col gap-4 rounded-lg border border-borde bg-superficie p-6">
        <img
          src="/logo-completo.webp"
          alt="Almacenity"
          width={120}
          height={96}
          className="mx-auto"
        />
        <h1 className="text-center text-titulo font-bold text-texto">Suscripción a Almacenity</h1>
        <p className="text-center text-cuerpo text-texto">
          Confirmamos tu identidad con Google. El registro y la suscripción estarán disponibles
          próximamente.
        </p>
        <Link
          to={RUTA_INICIAR_SESION}
          className={`${CLASES_BOTON_PRINCIPAL} flex items-center justify-center`}
        >
          Volver al inicio de sesión
        </Link>
        <Link to={RUTA_PLANES} className={CLASES_BOTON_SECUNDARIO}>
          Ver planes
        </Link>
      </section>
    </main>
  );
}
