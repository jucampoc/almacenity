import { Navigate, useLocation } from 'react-router';
import { clavesFinanzas, listarEfectivoEnRevision } from '../../api/finanzas';
import {
  SubmenuSecciones,
  type EntradaSubmenu,
} from '../../componentes/navegacion/SubmenuSecciones';
import { cumpleRequisito } from '../../sesion/permisos';
import { useSesion } from '../../sesion/useSesion';
import { useTienePermiso } from '../../sesion/useTienePermiso';
import { useTituloDocumento } from '../../utilidades/useTituloDocumento';
import { BandejaEfectivo } from './BandejaEfectivo';
import { BandejaExcepcionesPago } from './BandejaExcepcionesPago';
import { BandejaFacturasPorCobrar } from './BandejaFacturasPorCobrar';
import { BandejaHistorialCobros } from './BandejaHistorialCobros';
import { BandejaHistorialCuadres } from './BandejaHistorialCuadres';
import { BandejaPagosEnRevision } from './BandejaPagosEnRevision';
import {
  MOSTRAR_TRANSFERENCIAS_PENDIENTES,
  PARAMETRO_MOSTRAR_HISTORIAL,
  PARAMETROS_HISTORIAL_CUADRES,
  RUTA_COBROS,
  rutaVistaCobros,
  VISTAS_COBROS,
  type VistaCobros,
} from './vistas';

function useVistasDisponibles(): EntradaSubmenu[] {
  const { usuario } = useSesion();
  if (!usuario) {
    return [];
  }
  return VISTAS_COBROS.filter(function (definicion) {
    return cumpleRequisito(usuario, { permisos: definicion.permisos });
  }).map(function (definicion) {
    return {
      clave: definicion.vista,
      ruta: rutaVistaCobros(definicion.vista),
      etiqueta: definicion.etiqueta,
    };
  });
}

function tieneFiltrosHistorial(search: string): boolean {
  const parametros = new URLSearchParams(search);
  return PARAMETROS_HISTORIAL_CUADRES.some(function (nombre) {
    return parametros.has(nombre);
  });
}

function destinoInicio(disponibles: EntradaSubmenu[], search: string): string | null {
  const historial = disponibles.find(function (entrada) {
    return entrada.clave === 'cuadres';
  });
  if (historial && tieneFiltrosHistorial(search)) {
    return historial.ruta;
  }
  const veFacturas = disponibles.some(function (entrada) {
    return entrada.clave === 'facturas';
  });
  return veFacturas ? null : disponibles[0].ruta;
}

export function RedireccionTransferenciasCobros() {
  const parametros = new URLSearchParams({
    [PARAMETRO_MOSTRAR_HISTORIAL]: MOSTRAR_TRANSFERENCIAS_PENDIENTES,
  });
  return (
    <Navigate
      to={{ pathname: rutaVistaCobros('historial'), search: `?${parametros.toString()}` }}
      replace
    />
  );
}

export function RedireccionFacturasCobros() {
  const { search, hash } = useLocation();
  return <Navigate to={{ pathname: RUTA_COBROS, search, hash }} replace />;
}

function VistaFacturas() {
  const veTodosLosCobros = useTienePermiso('cobros.ver_todos');
  return <BandejaFacturasPorCobrar soloConsulta={veTodosLosCobros} />;
}

function VistaEfectivo() {
  return (
    <>
      <BandejaEfectivo />
      <BandejaPagosEnRevision
        id="titulo-efectivo-en-revision"
        titulo="Efectivo en revisión"
        descripcion="Efectivo de facturas anuladas. No entra en los cuadres; revísalo manualmente."
        claveConsulta={clavesFinanzas.efectivoEnRevision}
        consultar={listarEfectivoEnRevision}
      />
    </>
  );
}

const CONTENIDO: Record<VistaCobros, () => React.JSX.Element> = {
  facturas: VistaFacturas,
  historial: BandejaHistorialCobros,
  efectivo: VistaEfectivo,
  cuadres: BandejaHistorialCuadres,
  excepciones: BandejaExcepcionesPago,
};

export function PaginaCobros({ vista, inicio = false }: { vista: VistaCobros; inicio?: boolean }) {
  useTituloDocumento('Cobros');
  const disponibles = useVistasDisponibles();
  const { search } = useLocation();
  if (inicio) {
    if (disponibles.length === 0) {
      return <Navigate to="/sin-permiso" replace />;
    }
    const destino = destinoInicio(disponibles, search);
    if (destino) {
      return <Navigate to={{ pathname: destino, search }} replace />;
    }
  }
  const Contenido = CONTENIDO[vista];
  return (
    <div className="@container/cobros flex w-full min-w-0 flex-col gap-5">
      <div className="flex min-w-0 flex-col gap-3">
        <h1 className="text-titulo font-bold text-texto">Cobros</h1>
        {disponibles.length > 1 && (
          <SubmenuSecciones etiqueta="Secciones de cobros" entradas={disponibles} actual={vista} />
        )}
      </div>
      <div className="flex min-w-0 flex-col gap-8">
        <Contenido />
      </div>
    </div>
  );
}
