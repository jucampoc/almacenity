import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { LogOut, MonitorSmartphone } from 'lucide-react';
import { useNavigate } from 'react-router';
import type { SesionPropia } from '@almacenity/tipos';
import { Boton } from '../formulario/Boton';
import {
  cerrarOtrasSesiones,
  cerrarSesionPropia,
  clavesSesiones,
  listarSesionesPropias,
} from '../../api/sesiones';
import { AvisoExito } from '../AvisoExito';
import { Etiqueta } from '../Etiqueta';
import { MensajeError } from '../MensajeError';
import { ErroresApi } from '../formulario/ErroresApi';
import { FilaCuenta, TarjetaFilas } from './FilaCuenta';
import { RUTA_INICIAR_SESION } from '../../sesion/almacenamiento';
import { useSesion } from '../../sesion/useSesion';
import { formatearFechaHora } from '../../utilidades/fechas';

const DESCRIPCION_GENERICA = 'Navegador sin identificar';

function FilaSesion({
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
    <li>
      <FilaCuenta
        titulo={titulo}
        icono={MonitorSmartphone}
        etiqueta={sesion.actual && <Etiqueta variante="informacion">Esta sesión</Etiqueta>}
        detalle={
          <dl className="flex flex-col gap-x-6 gap-y-1 text-cuerpo-pequeno @2xl:flex-row @2xl:flex-wrap">
            <div className="flex flex-wrap gap-x-2">
              <dt>Inició:</dt>
              <dd className="text-texto">{formatearFechaHora(sesion.creadaEn)}</dd>
            </div>
            <div className="flex flex-wrap gap-x-2">
              <dt>Último uso:</dt>
              <dd className="text-texto">{formatearFechaHora(sesion.ultimaActividadEn)}</dd>
            </div>
            <div className="flex flex-wrap gap-x-2">
              <dt>Vence:</dt>
              <dd className="text-texto">{formatearFechaHora(sesion.venceEn)}</dd>
            </div>
          </dl>
        }
        acciones={
          <Boton
            disabled={cerrando}
            onClick={alCerrar}
            aria-label={`Cerrar la sesión de ${titulo}${sesion.actual ? ' (esta sesión)' : ''}`}
            icono={LogOut}
          >
            Cerrar
          </Boton>
        }
      />
    </li>
  );
}

export function SesionesPropias() {
  const clienteConsultas = useQueryClient();
  const navegar = useNavigate();
  const { cerrarSesion } = useSesion();
  const consulta = useQuery({
    queryKey: clavesSesiones.propias,
    queryFn: listarSesionesPropias,
  });

  const cierre = useMutation({
    mutationFn: function (sesion: SesionPropia) {
      return cerrarSesionPropia(sesion.id);
    },
    onSuccess: function (_vacio, sesion) {
      if (sesion.actual) {
        cerrarSesion();
        navegar(RUTA_INICIAR_SESION, { replace: true });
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
  if (consulta.isPending) {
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
    const sesiones = [...consulta.data].sort(function (una, otra) {
      return Number(otra.actual) - Number(una.actual);
    });
    const otras = sesiones.filter(function (sesion) {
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
          <Boton
            disabled={otras === 0 || cierreOtras.isPending}
            onClick={function () {
              cierreOtras.mutate();
            }}
            variante="secundario"
            icono={LogOut}
          >
            Cerrar las demás
          </Boton>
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
        <TarjetaFilas>
          <ul className="divide-y divide-borde">
            {sesiones.map(function (sesion) {
              return (
                <FilaSesion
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
        </TarjetaFilas>
      </>
    );
  }

  return <div className="flex w-full flex-col gap-4">{contenido}</div>;
}
