import { Heading } from '@astryxdesign/core/Heading';
import type { FiltroReporteVentas, ReporteProductos, ReporteUtilidad } from '@almacenity/tipos';
import { useLocation } from 'react-router';
import { EnlaceTexto } from '../../componentes/formulario/EnlaceTexto';
import { GraficaBarras } from '../../componentes/graficas/GraficaBarras';
import { GraficaColumnas } from '../../componentes/graficas/GraficaColumnas';
import { useTienePermiso } from '../../sesion/useTienePermiso';
import { formatearPesos } from '../../utilidades/formato';
import { useReporteProductos, useReporteUtilidad, useReporteVentas } from './consultas';
import { describirCantidadFacturas, formatearMargen } from './formato';
import { barrasComposicion, barrasProductos, claveDeRango, columnasFacturacion } from './detalles';
import {
  EXPLICACION_FACTURACION,
  EXPLICACION_MARGEN,
  EXPLICACION_UTILIDAD_BRUTA,
  NOTA_FECHAS,
} from './explicaciones';
import { PanelConsulta } from './PanelConsulta';
import { TarjetaMetrica } from './TarjetaMetrica';

const PRODUCTOS_EN_RESUMEN = 5;

function sinDiasUtilidad(reporte: ReporteUtilidad): boolean {
  return reporte.dias.length === 0;
}

function sinProductos(reporte: ReporteProductos): boolean {
  return reporte.productos.length === 0;
}

function nunca(): boolean {
  return false;
}

interface PropiedadesSeccionResumen {
  filtro: FiltroReporteVentas;
  habilitado: boolean;
}

export function SeccionResumen({ filtro, habilitado }: PropiedadesSeccionResumen) {
  const veCostos = useTienePermiso('costos.ver');
  const { search } = useLocation();
  const ventas = useReporteVentas(filtro, habilitado);
  const utilidad = useReporteUtilidad(filtro, habilitado && veCostos);
  const productos = useReporteProductos(filtro, habilitado);

  return (
    <section aria-labelledby="titulo-resumen" className="flex flex-col gap-4">
      <Heading level={2} id="titulo-resumen" className="text-subtitulo font-semibold">
        Resumen del período
      </Heading>
      {habilitado && (
        <>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <PanelConsulta
              titulo="Facturación"
              consulta={ventas}
              textoCarga="Cargando facturación…"
              textoVacio=""
              estaVacio={nunca}
            >
              {function (reporte) {
                return (
                  <TarjetaMetrica
                    etiqueta="Facturación"
                    explicacion={EXPLICACION_FACTURACION}
                    valor={formatearPesos(reporte.total)}
                    detalle={describirCantidadFacturas(reporte.cantidad)}
                    serie="ventas"
                  />
                );
              }}
            </PanelConsulta>
            {veCostos && (
              <PanelConsulta
                titulo="Utilidad bruta y margen"
                consulta={utilidad}
                textoCarga="Cargando utilidad…"
                textoVacio=""
                estaVacio={nunca}
                className="sm:col-span-2"
              >
                {function (reporte) {
                  return (
                    <>
                      <TarjetaMetrica
                        etiqueta="Utilidad bruta"
                        explicacion={EXPLICACION_UTILIDAD_BRUTA}
                        valor={formatearPesos(reporte.utilidadBruta)}
                        detalle={`Ventas netas ${formatearPesos(reporte.ventasNetas)}`}
                        serie={reporte.utilidadBruta < 0 ? 'perdida' : 'utilidad'}
                      />
                      <TarjetaMetrica
                        etiqueta="Margen"
                        explicacion={EXPLICACION_MARGEN}
                        valor={formatearMargen(reporte.margen)}
                        detalle="Utilidad bruta sobre ventas netas"
                        serie={reporte.utilidadBruta < 0 ? 'perdida' : 'utilidad'}
                      />
                    </>
                  );
                }}
              </PanelConsulta>
            )}
          </div>
          {veCostos && <p className="text-cuerpo-pequeno text-texto-suave">{NOTA_FECHAS}</p>}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <PanelConsulta
              titulo="Facturación por día"
              consulta={ventas}
              textoCarga="Cargando facturación…"
              textoVacio="No hay facturas en este período"
              estaVacio={function (reporte) {
                return reporte.dias.length === 0;
              }}
            >
              {function (reporte) {
                return (
                  <GraficaColumnas
                    key={claveDeRango(filtro)}
                    titulo="Facturación por día"
                    unidad="Pesos (COP) facturados cada día, sin facturas anuladas"
                    encabezadoValor="Total facturado"
                    serie="ventas"
                    datos={columnasFacturacion(reporte.dias)}
                  />
                );
              }}
            </PanelConsulta>
            {veCostos && (
              <PanelConsulta
                titulo="Ventas, costo y utilidad"
                consulta={utilidad}
                textoCarga="Cargando utilidad…"
                textoVacio="No hay entregas ni devoluciones en este período"
                estaVacio={sinDiasUtilidad}
              >
                {function (reporte) {
                  return (
                    <GraficaBarras
                      key={claveDeRango(filtro)}
                      titulo="Ventas, costo y utilidad"
                      unidad="Pesos (COP) de pedidos entregados en el período"
                      datos={barrasComposicion(reporte)}
                    />
                  );
                }}
              </PanelConsulta>
            )}
            <div className={`grid min-w-0 ${veCostos ? 'lg:col-span-2' : ''}`}>
              <PanelConsulta
                titulo="Productos más entregados"
                consulta={productos}
                textoCarga="Cargando productos…"
                textoVacio="No hay productos entregados en este período"
                estaVacio={sinProductos}
              >
                {function (reporte) {
                  return (
                    <GraficaBarras
                      key={claveDeRango(filtro)}
                      titulo="Productos más entregados"
                      unidad={`Unidades entregadas, los ${Math.min(PRODUCTOS_EN_RESUMEN, reporte.productos.length)} primeros`}
                      datos={barrasProductos(reporte.productos.slice(0, PRODUCTOS_EN_RESUMEN))}
                      pie={
                        <EnlaceTexto
                          to={{ pathname: '/reportes/productos', search }}
                          className="min-h-control text-cuerpo font-semibold"
                        >
                          Ver el ranking completo
                        </EnlaceTexto>
                      }
                    />
                  );
                }}
              </PanelConsulta>
            </div>
          </div>
        </>
      )}
    </section>
  );
}
