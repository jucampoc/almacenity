import { useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { clavesAcceso, obtenerAccesoDelHost } from '../api/configuracion';
import { useConfiguracionCentral } from '../carrito/useCompraCentral';
import { IndicadorCarga } from '../componentes/IndicadorCarga';
import { MensajeError } from '../componentes/MensajeError';
import { AccesoCuentaEmpresa } from './acceso/AccesoCuentaEmpresa';
import { AccesoPlataforma } from './plataforma/AccesoPlataforma';
import { useTituloDocumento } from '../utilidades/useTituloDocumento';

export const MENSAJE_SIN_INICIO_SESION =
  'En esta dirección no se puede iniciar sesión. Entra desde la dirección de acceso de Almacenity.';

function RedireccionCentral() {
  const { compraCentral, entradaCentral } = useConfiguracionCentral();

  useEffect(
    function () {
      if (entradaCentral) {
        window.location.replace(entradaCentral);
      }
    },
    [entradaCentral],
  );

  if (entradaCentral || compraCentral === 'cargando') {
    return <IndicadorCarga />;
  }
  return (
    <main className="flex min-h-dvh items-center justify-center bg-fondo px-4 py-8">
      <div className="flex w-full max-w-sm flex-col gap-4 rounded-lg border border-borde bg-superficie p-6 text-center">
        <h1 className="flex justify-center">
          <img src="/logo-completo.webp" alt="Almacenity" width={200} height={159} />
        </h1>
        <p className="text-cuerpo text-texto">{MENSAJE_SIN_INICIO_SESION}</p>
        <Link
          to="/catalogo"
          className="flex min-h-12 items-center justify-center text-cuerpo font-semibold text-texto-primario underline"
        >
          Ver el catálogo
        </Link>
      </div>
    </main>
  );
}

export function PaginaIniciarSesion() {
  useTituloDocumento('Iniciar sesión');
  const consulta = useQuery({
    queryKey: clavesAcceso.host,
    queryFn: obtenerAccesoDelHost,
    retry: false,
    staleTime: Infinity,
  });

  if (consulta.isPending) {
    return <IndicadorCarga />;
  }
  if (consulta.isError) {
    return (
      <main className="flex min-h-dvh items-center justify-center bg-fondo px-4 py-8">
        <div className="w-full max-w-sm">
          <MensajeError
            error={consulta.error}
            alReintentar={function () {
              void consulta.refetch();
            }}
          />
        </div>
      </main>
    );
  }
  if (consulta.data.ambito === 'plataforma') {
    return <AccesoPlataforma />;
  }
  if (consulta.data.ambito === 'central') {
    return <AccesoCuentaEmpresa />;
  }
  return <RedireccionCentral />;
}
