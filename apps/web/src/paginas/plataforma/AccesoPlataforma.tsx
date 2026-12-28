import { BotonTemaEsquina } from '../../componentes/BotonTema';
import { Heading } from '@astryxdesign/core/Heading';
import { useState, type ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Navigate, useLocation } from 'react-router';
import { ErrorApi } from '../../api/cliente';
import { clavesSoporte, obtenerSesionOperador } from '../../api/soporte';
import { MensajeError } from '../../componentes/MensajeError';
import type { EstadoInicioSesion } from '../../rutas/navegacion';
import { EnlaceVolverInicio, LogoPortada } from '../acceso/EnlacesPortada';
import { CargandoSoporte } from './CargandoSoporte';
import { FormularioOperador, MfaOperador } from './AccesoOperador';
import { RUTA_PLATAFORMA, TITULO_PLATAFORMA } from './textos';

interface PropiedadesMarcoAcceso {
  titulo: string;
  conPortada?: boolean;
  children: ReactNode;
}

export function MarcoAcceso({ titulo, conPortada = false, children }: PropiedadesMarcoAcceso) {
  return (
    <main className="relative flex min-h-dvh items-center justify-center bg-fondo px-4 py-16">
      <BotonTemaEsquina />
      <div className="flex w-full max-w-md flex-col gap-6 rounded-lg border border-borde bg-superficie p-6">
        {conPortada && <LogoPortada />}
        <Heading level={1}>{titulo}</Heading>
        {children}
        {conPortada && <EnlaceVolverInicio />}
      </div>
    </main>
  );
}

export function AccesoPlataforma({ destinoFijo }: { destinoFijo?: string } = {}) {
  const clienteConsultas = useQueryClient();
  const ubicacion = useLocation();
  const [mostrandoCodigos, asignarMostrandoCodigos] = useState(false);
  const origen =
    destinoFijo ?? (ubicacion.state as EstadoInicioSesion | null)?.origen ?? RUTA_PLATAFORMA;
  const consulta = useQuery({
    queryKey: clavesSoporte.sesion,
    queryFn: obtenerSesionOperador,
    retry: false,
    retryOnMount: false,
    refetchOnWindowFocus: false,
    staleTime: 30_000,
  });

  function refrescar() {
    void clienteConsultas.resetQueries({ queryKey: clavesSoporte.sesion });
  }

  if (consulta.isPending) {
    return (
      <MarcoAcceso titulo={TITULO_PLATAFORMA} conPortada>
        <CargandoSoporte />
      </MarcoAcceso>
    );
  }
  if (consulta.isError) {
    const sinSesion = consulta.error instanceof ErrorApi && consulta.error.estado === 401;
    return (
      <MarcoAcceso titulo={TITULO_PLATAFORMA} conPortada>
        {sinSesion ? (
          <FormularioOperador alEntrar={refrescar} />
        ) : (
          <MensajeError
            error={consulta.error}
            alReintentar={function () {
              void consulta.refetch();
            }}
          />
        )}
      </MarcoAcceso>
    );
  }
  if (!consulta.data.mfaCompletado) {
    return (
      <MarcoAcceso titulo="Verificación en dos pasos" conPortada={!mostrandoCodigos}>
        <MfaOperador
          alCompletar={refrescar}
          alMostrarCodigos={function () {
            asignarMostrandoCodigos(true);
          }}
        />
      </MarcoAcceso>
    );
  }
  return <Navigate to={origen.startsWith(RUTA_PLATAFORMA) ? origen : RUTA_PLATAFORMA} replace />;
}
