import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { LogOut, MonitorSmartphone } from 'lucide-react';
import { useNavigate } from 'react-router';
import type { SesionPropia } from '@almacenity/tipos';
import {
  cerrarOtrasSesiones,
  cerrarSesionPropia,
  clavesSesiones,
  listarSesionesPropias,
} from '../api/sesiones';
import { AvisoExito } from '../componentes/AvisoExito';
import { EstadoVacio } from '../componentes/EstadoVacio';
import { Etiqueta } from '../componentes/Etiqueta';
import { MensajeError } from '../componentes/MensajeError';
import { ErroresApi } from '../componentes/formulario/ErroresApi';
import { CLASES_BOTON_SECUNDARIO, CLASES_BOTON_TEXTO } from '../componentes/formulario/estilos';
import { TAMANO_ICONO } from '../componentes/iconos';
import { RUTA_ENTRADA_CENTRAL } from '../sesion/almacenamiento';
import { useSesion } from '../sesion/useSesion';
import { formatearFechaHora } from '../utilidades/fechas';
import { useTituloDocumento } from '../utilidades/useTituloDocumento';

const DESCRIPCION_GENERICA = 'Navegador sin identificar';

function TarjetaSesion({
  sesion,
  cerrando,
  alCerrar,
}: {
  sesion: SesionPropia;
  cerrando: boolean;
  alCerrar: () => void;
}) {
  const titulo = sesion.descripcion ?? DESCRIPCION_GENERICA;
  return (
    <li className="flex h-full min-w-0 flex-col gap-3 rounded-lg border border-borde bg-superficie p-4">
      <div className="flex items-start gap-3">
        <MonitorSmartphone
          size={TAMANO_ICONO.nav}
          className="mt-0.5 shrink-0 text-texto-suave"
          aria-hidden="true"
        />
        <div className="flex min-w-0 flex-1 flex-col items-start gap-1">
          <p className="text-cuerpo-destacado text-texto">{titulo}</p>
          {sesion.actual && <Etiqueta variante="informacion">Esta sesión</Etiqueta>}
        </div>
      </div>
      <dl className="grid grid-cols-1 gap-1 text-cuerpo-pequeno">
        <div className="flex flex-wrap gap-x-2">
          <dt className="text-texto-suave">Inició:</dt>
          <dd className="text-texto">{formatearFechaHora(sesion.creadaEn)}</dd>
        </div>
        <div className="flex flex-wrap gap-x-2">
          <dt className="text-texto-suave">Último uso:</dt>
          <dd className="text-texto">{formatearFechaHora(sesion.ultimaActividadEn)}</dd>
        </div>
        <div className="flex flex-wrap gap-x-2">
          <dt className="text-texto-suave">Vence:</dt>
          <dd className="text-texto">{formatearFechaHora(sesion.venceEn)}</dd>
        </div>
      </dl>
      <button
        type="button"
        disabled={cerrando}
        onClick={alCerrar}
        aria-label={`Cerrar la sesión de ${titulo}${sesion.actual ? ' (esta sesión)' : ''}`}
        className={`${CLASES_BOTON_TEXTO} mt-auto -ml-2 self-start`}
      >
        <LogOut size={TAMANO_ICONO.control} aria-hidden="true" />
        Cerrar
      </button>
    </li>
  );
}

export function PaginaMisSesiones() {
  useTituloDocumento('Mis sesiones');
  const clienteConsultas = useQueryClient();
  const navegar = useNavigate();
  const { sesionCentral, cerrarSesion } = useSesion();
  const consulta = useQuery({
    queryKey: clavesSesiones.propias,
    queryFn: listarSesionesPropias,
    enabled: sesionCentral,
  });

  const cierre = useMutation({
    mutationFn: function (sesion: SesionPropia) {
      return cerrarSesionPropia(sesion.id);
    },
    onSuccess: function (_vacio, sesion) {
      if (sesion.actual) {
        cerrarSesion();
        navegar(RUTA_ENTRADA_CENTRAL, { replace: true });
        return;
      }
      void clienteConsultas.invalidateQueries({ queryKey: clavesSesiones.propias });
    },
  });

  const cierreOtras = useMutation({
    mutationFn: cerrarOtrasSesiones,
    onSuccess: function () {
      void clienteConsultas.invalidateQueries({ queryKey: clavesSesiones.propias });
    },
  });

  let contenido;
  if (!sesionCentral) {
    contenido = (
      <EstadoVacio mensaje="Esta pestaña usa el inicio de sesión anterior, que no registra sesiones en el servidor. Entra con el código de empresa y tu correo para verlas." />
    );
  } else if (consulta.isPending) {
    contenido = (
      <p role="status" className="text-texto-suave">
        Cargando tus sesiones…
      </p>
    );
  } else if (consulta.isError) {
    contenido = (
      <MensajeError
        error={consulta.error}
        alReintentar={function () {
          void consulta.refetch();
        }}
      />
    );
  } else {
    const otras = consulta.data.filter(function (sesion) {
      return !sesion.actual;
    }).length;
    contenido = (
      <>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-cuerpo text-texto-suave">
            {consulta.data.length === 1
              ? 'Tienes 1 sesión abierta en esta empresa.'
              : `Tienes ${consulta.data.length} sesiones abiertas en esta empresa.`}{' '}
            Puedes tener hasta 5.
          </p>
          <button
            type="button"
            disabled={otras === 0 || cierreOtras.isPending}
            onClick={function () {
              cierreOtras.mutate();
            }}
            className={CLASES_BOTON_SECUNDARIO}
          >
            <LogOut size={TAMANO_ICONO.control} aria-hidden="true" />
            Cerrar las demás
          </button>
        </div>
        {cierreOtras.isSuccess && (
          <AvisoExito
            mensaje={
              cierreOtras.data.cerradas === 1
                ? 'Se cerró 1 sesión.'
                : `Se cerraron ${cierreOtras.data.cerradas} sesiones.`
            }
          />
        )}
        <ErroresApi error={cierre.error ?? cierreOtras.error} />
        <ul className="grid grid-cols-1 items-stretch gap-4 @2xl:grid-cols-2 @5xl:grid-cols-3">
          {consulta.data.map(function (sesion) {
            return (
              <TarjetaSesion
                key={sesion.id}
                sesion={sesion}
                cerrando={cierre.isPending && cierre.variables.id === sesion.id}
                alCerrar={function () {
                  cierre.mutate(sesion);
                }}
              />
            );
          })}
        </ul>
      </>
    );
  }

  return (
    <div className="@container flex w-full flex-col gap-4 md:gap-6">
      <header className="flex flex-col gap-1">
        <h1 className="text-titulo font-bold text-texto">Mis sesiones</h1>
        <p className="text-cuerpo text-texto-suave">
          Dispositivos donde tu cuenta está abierta en esta empresa. Cada sesión se cierra sola tras
          60 minutos sin uso o 12 horas.
        </p>
      </header>
      {contenido}
    </div>
  );
}
