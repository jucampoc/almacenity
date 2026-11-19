import type { FiltroReporteVentas, ReporteProductos, ReporteUtilidad } from '@almacenity/tipos';
import { Link, useLocation } from 'react-router';
import { GraficaBarras, type DatoBarra } from '../../componentes/graficas/GraficaBarras';
import { GraficaColumnas } from '../../componentes/graficas/GraficaColumnas';
import { useTienePermiso } from '../../sesion/useTienePermiso';
import { formatearPesos } from '../../utilidades/formato';
import { useReporteProductos, useReporteUtilidad, useReporteVentas } from './consultas';
import {
  describirCantidadFacturas,
  formatearDia,
  formatearMargen,
  formatearUnidades,
  SIN_VARIANTE,
} from './formato';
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

function composicion(reporte: ReporteUtilidad): DatoBarra[] {
  return [
    {
      clave: 'ventas',
      etiqueta: 'Ventas brutas',
      valor: reporte.ventasBrutas,
      texto: formatearPesos(reporte.ventasBrutas),
      serie: 'ventas',
    },
    {
      clave: 'creditos',
      etiqueta: 'Devoluciones',
      valor: reporte.creditosAprobados,
      texto: formatearPesos(reporte.creditosAprobados),
      serie: 'creditos',
    },
    {
      clave: 'costos',
      etiqueta: 'Costo vendido',
      valor: reporte.costoVendido,
      texto: formatearPesos(reporte.costoVendido),
      serie: 'costos',
    },
    {
      clave: 'utilidad',
      etiqueta: reporte.utilidadBruta < 0 ? 'Utilidad bruta (pérdida)' : 'Utilidad bruta',
      valor: reporte.utilidadBruta,
      texto: formatearPesos(reporte.utilidadBruta),
      serie: reporte.utilidadBruta < 0 ? 'perdida' : 'utilidad',
    },
  ];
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
      <h2 id="titulo-resumen" className="text-subtitulo font-semibold text-texto">
        Resumen del período
      </h2>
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
                        valor={formatearPesos(reporte.utilidadBruta)}
                        detalle={`Ventas netas ${formatearPesos(reporte.ventasNetas)}`}
                        serie={reporte.utilidadBruta < 0 ? 'perdida' : 'utilidad'}
                      />
                      <TarjetaMetrica
                        etiqueta="Margen"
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
                    titulo="Facturación por día"
                    unidad="Pesos (COP) facturados cada día, sin facturas anuladas"
                    encabezadoValor="Total facturado"
                    serie="ventas"
                    datos={reporte.dias.map(function (dia) {
                      return {
                        clave: dia.fecha,
                        etiqueta: formatearDia(dia.fecha),
                        valor: dia.total,
                        texto: formatearPesos(dia.total),
                      };
                    })}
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
                      titulo="Ventas, costo y utilidad"
                      unidad="Pesos (COP) de pedidos entregados en el período"
                      datos={composicion(reporte)}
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
                      titulo="Productos más entregados"
                      unidad={`Unidades entregadas, los ${Math.min(PRODUCTOS_EN_RESUMEN, reporte.productos.length)} primeros`}
                      datos={reporte.productos.slice(0, PRODUCTOS_EN_RESUMEN).map(function (fila) {
                        return {
                          clave: String(fila.posicion),
                          etiqueta: fila.producto.nombre,
                          detalle: fila.variante ? fila.variante.nombre : SIN_VARIANTE,
                          valor: fila.unidadesEntregadas,
                          texto: formatearUnidades(fila.unidadesEntregadas),
                          serie: 'unidades',
                        };
                      })}
                      pie={
                        <Link
                          to={{ pathname: '/reportes/productos', search }}
                          className="inline-flex min-h-12 items-center text-cuerpo font-semibold text-primario underline-offset-4 hover:underline"
                        >
                          Ver el ranking completo
                        </Link>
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
