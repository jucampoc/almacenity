import { lazy, Suspense } from 'react';
import { Navigate } from 'react-router';
import { IndicadorCarga } from '../componentes/IndicadorCarga';
import { useSesion } from '../sesion/useSesion';
import { RUTA_INICIO } from './navegacion';

const PortadaPublica = lazy(async function () {
  const { PaginaPortada } = await import('../paginas/portada/PaginaPortada');
  return { default: PaginaPortada };
});

export function RaizPublica() {
  const { usuario, cargando } = useSesion();

  if (cargando) {
    return <IndicadorCarga />;
  }
  if (usuario) {
    return <Navigate to={RUTA_INICIO} replace />;
  }
  return (
    <Suspense fallback={<IndicadorCarga />}>
      <PortadaPublica />
    </Suspense>
  );
}
