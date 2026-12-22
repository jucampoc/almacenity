import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { LogOut } from 'lucide-react';
import { Navigate, NavLink, Outlet, useLocation } from 'react-router';
import type { EstadoSesionOperador } from '@almacenity/tipos';
import { ErrorApi } from '../../api/cliente';
import { cerrarSesionOperador, clavesSoporte, obtenerSesionOperador } from '../../api/soporte';
import { MensajeError } from '../../componentes/MensajeError';
import { ErroresApi } from '../../componentes/formulario/ErroresApi';
import { CLASES_BOTON_TEXTO } from '../../componentes/formulario/estilos';
import { TAMANO_ICONO } from '../../componentes/iconos';
import { CargandoSoporte } from './CargandoSoporte';
import { MarcoAcceso } from './AccesoPlataforma';
import type { EstadoInicioSesion } from '../../rutas/navegacion';
import { RUTA_INICIAR_SESION } from '../../sesion/almacenamiento';
import {
  PERMISO_DOMINIOS,
  PERMISO_EMPRESAS_VER,
  PERMISO_RECHAZOS,
  PERMISO_RECUPERACIONES_VER,
  PERMISO_VER,
  RUTA_PLATAFORMA,
  RUTA_ALMACENAMIENTO,
  RUTA_AVISOS_REVISION,
  RUTA_CORRECCIONES,
  RUTA_DOMINIOS,
  RUTA_EMPRESAS,
  RUTA_RECHAZOS,
  RUTA_RECLAMOS,
  RUTA_RECUPERACIONES,
  TITULO_PLATAFORMA,
} from './textos';

const ENLACES = [
  { ruta: RUTA_EMPRESAS, texto: 'Empresas', permiso: PERMISO_EMPRESAS_VER },
  { ruta: RUTA_ALMACENAMIENTO, texto: 'Almacenamiento', permiso: PERMISO_EMPRESAS_VER },
  { ruta: RUTA_RECLAMOS, texto: 'Reclamos', permiso: PERMISO_VER },
  { ruta: RUTA_RECUPERACIONES, texto: 'Recuperaciones', permiso: PERMISO_RECUPERACIONES_VER },
  { ruta: RUTA_CORRECCIONES, texto: 'Correcciones', permiso: PERMISO_VER },
  { ruta: RUTA_AVISOS_REVISION, texto: 'Avisos en revisión', permiso: PERMISO_VER },
  { ruta: RUTA_DOMINIOS, texto: 'Dominios', permiso: PERMISO_DOMINIOS },
  { ruta: RUTA_RECHAZOS, texto: 'Rechazos por teléfono', permiso: PERMISO_RECHAZOS },
];

function claseEnlace({ isActive }: { isActive: boolean }): string {
  return `flex min-h-12 shrink-0 items-center whitespace-nowrap rounded-sm px-3 text-boton ${
    isActive ? 'bg-primario-suave text-texto-primario' : 'text-texto hover:bg-primario-suave'
  }`;
}

export function DisenoPlataforma() {
  const clienteConsultas = useQueryClient();
  const ubicacion = useLocation();
  const consulta = useQuery({
    queryKey: clavesSoporte.sesion,
    queryFn: obtenerSesionOperador,
    retry: false,
    retryOnMount: false,
    refetchOnWindowFocus: false,
    staleTime: 30_000,
  });
  const salida = useMutation({
    mutationFn: cerrarSesionOperador,
    onSuccess: refrescar,
  });

  function refrescar() {
    clienteConsultas.removeQueries({
      queryKey: clavesSoporte.todo,
      predicate: function (registrada) {
        return registrada.queryKey[1] !== 'sesion';
      },
    });
    void clienteConsultas.resetQueries({ queryKey: clavesSoporte.sesion });
  }

  if (consulta.isPending) {
    return (
      <MarcoAcceso titulo={TITULO_PLATAFORMA}>
        <CargandoSoporte />
      </MarcoAcceso>
    );
  }
  const sinSesion =
    consulta.isError && consulta.error instanceof ErrorApi && consulta.error.estado === 401;
  if (sinSesion || (consulta.isSuccess && !consulta.data.mfaCompletado)) {
    const estado: EstadoInicioSesion = {
      origen: `${ubicacion.pathname}${ubicacion.search}${ubicacion.hash}`,
    };
    return <Navigate to={RUTA_INICIAR_SESION} replace state={estado} />;
  }
  if (consulta.isError) {
    return (
      <MarcoAcceso titulo={TITULO_PLATAFORMA}>
        <MensajeError
          error={consulta.error}
          alReintentar={function () {
            void consulta.refetch();
          }}
        />
      </MarcoAcceso>
    );
  }

  const sesion: EstadoSesionOperador = consulta.data;

  return (
    <div className="flex min-h-dvh flex-col bg-fondo">
      <header className="border-b border-borde bg-superficie">
        <div className="grid w-full grid-cols-1 items-center gap-x-4 gap-y-2 px-4 py-2 md:grid-cols-[auto_minmax(0,1fr)_auto]">
          <NavLink
            to={RUTA_PLATAFORMA}
            aria-label="Almacenity, inicio de la plataforma"
            className="flex min-h-12 items-center gap-2 rounded-sm px-2 text-cuerpo-destacado font-semibold text-texto hover:bg-primario-suave focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primario"
          >
            <img
              src="/logo-completo.webp"
              alt=""
              aria-hidden="true"
              width={40}
              height={32}
              className="h-8 w-10 object-contain"
            />
            <span>Almacenity</span>
          </NavLink>
          <nav aria-label={TITULO_PLATAFORMA} className="flex min-w-0 flex-wrap gap-1">
            {ENLACES.filter(function (enlace) {
              return sesion.permisos.includes(enlace.permiso);
            }).map(function (enlace) {
              return (
                <NavLink key={enlace.ruta} to={enlace.ruta} className={claseEnlace}>
                  {enlace.texto}
                </NavLink>
              );
            })}
          </nav>
          <div className="flex min-w-0 flex-1 items-center justify-end gap-3">
            <p className="truncate text-cuerpo-pequeno text-texto-suave">
              {sesion.operador.nombre}
            </p>
            <button
              type="button"
              disabled={salida.isPending}
              onClick={function () {
                salida.mutate();
              }}
              className={`${CLASES_BOTON_TEXTO} min-h-12 shrink-0`}
            >
              <LogOut size={TAMANO_ICONO.control} aria-hidden="true" />
              Cerrar sesión
            </button>
          </div>
        </div>
      </header>
      <main className="@container mx-auto flex w-full max-w-7xl flex-1 flex-col gap-4 px-4 py-6">
        <ErroresApi error={salida.error} />
        <Outlet context={sesion} />
      </main>
    </div>
  );
}
