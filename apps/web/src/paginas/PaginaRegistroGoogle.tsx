import { BotonTemaEsquina } from '../componentes/BotonTema';
import { Heading } from '@astryxdesign/core/Heading';
import { useEffect } from 'react';
import { EnlaceBoton } from '../componentes/formulario/EnlaceBoton';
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
    <main className="relative flex min-h-dvh items-center justify-center bg-fondo px-4 py-16">
      <BotonTemaEsquina />
      <section className="flex w-full max-w-md flex-col gap-4 rounded-lg border border-borde bg-superficie p-6">
        <img
          src="/logo-completo.webp"
          alt="Almacenity"
          width={120}
          height={96}
          className="mx-auto rounded-lg"
        />
        <Heading level={1} className="text-center font-bold">
          Suscripción a Almacenity
        </Heading>
        <p className="text-center text-cuerpo text-texto">
          Confirmamos tu identidad con Google. El registro y la suscripción estarán disponibles
          próximamente.
        </p>
        <EnlaceBoton to={RUTA_INICIAR_SESION} variante="principal">
          Volver al inicio de sesión
        </EnlaceBoton>
        <EnlaceBoton to={RUTA_PLANES} variante="secundario">
          Ver planes
        </EnlaceBoton>
      </section>
    </main>
  );
}
