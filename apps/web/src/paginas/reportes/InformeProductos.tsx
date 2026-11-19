import type { FiltroReporteVentas, ReporteProductos } from '@almacenity/tipos';
import { GraficaBarras } from '../../componentes/graficas/GraficaBarras';
import { formatearPesos } from '../../utilidades/formato';
import { useReporteProductos } from './consultas';
import { EstadoConsulta } from './EstadoConsulta';
import { formatearUnidades, SIN_VARIANTE } from './formato';

const PRODUCTOS_EN_GRAFICA = 10;

interface PropiedadesInforme {
  filtro: FiltroReporteVentas;
  habilitado: boolean;
}

function sinProductos(reporte: ReporteProductos): boolean {
  return reporte.productos.length === 0;
}

function RankingProductos({ reporte }: { reporte: ReporteProductos }) {
  return (
    <>
      <GraficaBarras
        titulo={`Los ${Math.min(PRODUCTOS_EN_GRAFICA, reporte.productos.length)} con más unidades entregadas`}
        unidad="Unidades entregadas"
        datos={reporte.productos.slice(0, PRODUCTOS_EN_GRAFICA).map(function (fila) {
          return {
            clave: String(fila.posicion),
            etiqueta: fila.producto.nombre,
            detalle: fila.variante ? fila.variante.nombre : SIN_VARIANTE,
            valor: fila.unidadesEntregadas,
            texto: formatearUnidades(fila.unidadesEntregadas),
            serie: 'unidades',
          };
        })}
      />
      <div className="overflow-x-auto">
        <table className="w-full rounded-lg border border-borde bg-superficie text-left text-cuerpo-pequeno">
          <caption className="pb-2 text-left text-cuerpo-destacado font-semibold text-texto">
            Ranking de productos
          </caption>
          <thead className="bg-fondo text-texto-suave">
            <tr>
              <th scope="col" className="px-4 py-3 text-right font-medium">
                #
              </th>
              <th scope="col" className="px-4 py-3 font-medium">
                Producto
              </th>
              <th scope="col" className="px-4 py-3 font-medium">
                Variante
              </th>
              <th scope="col" className="px-4 py-3 text-right font-medium">
                Unidades entregadas
              </th>
              <th scope="col" className="px-4 py-3 text-right font-medium">
                Ventas brutas
              </th>
            </tr>
          </thead>
          <tbody>
            {reporte.productos.map(function (fila) {
              return (
                <tr key={fila.posicion} className="border-t border-borde">
                  <td className="px-4 py-3 text-right text-texto tabular-nums">{fila.posicion}</td>
                  <th scope="row" className="px-4 py-3 font-normal text-texto">
                    <span className="block">{fila.producto.nombre}</span>
                    <span className="block text-texto-suave">{fila.producto.codigo}</span>
                  </th>
                  <td className="px-4 py-3 text-texto">
                    {fila.variante ? (
                      fila.variante.nombre
                    ) : (
                      <span className="text-texto-suave">{SIN_VARIANTE}</span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-right whitespace-nowrap text-texto tabular-nums">
                    {formatearUnidades(fila.unidadesEntregadas)}
                  </td>
                  <td className="px-4 py-3 text-right whitespace-nowrap text-texto tabular-nums">
                    {formatearPesos(fila.ventasBrutas)}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {reporte.total > reporte.productos.length && (
        <p className="text-cuerpo-pequeno text-texto-suave">
          Se muestran los {reporte.productos.length} productos y variantes con más unidades
          entregadas de {reporte.total}.
        </p>
      )}
    </>
  );
}

export function InformeProductos({ filtro, habilitado }: PropiedadesInforme) {
  const consulta = useReporteProductos(filtro, habilitado);
  return (
    <section aria-labelledby="titulo-productos" className="flex flex-col gap-4">
      <h2 id="titulo-productos" className="text-subtitulo font-semibold text-texto">
        Productos más entregados
      </h2>
      <p className="text-cuerpo-pequeno text-texto-suave">
        Unidades entregadas en pedidos entregados durante el período, según la fecha de entrega. No
        descuenta devoluciones. Las ventas brutas usan el precio de cada pedido.
      </p>
      <EstadoConsulta
        consulta={consulta}
        habilitado={habilitado}
        textoCarga="Cargando productos…"
        textoVacio="No hay productos entregados en este período"
        estaVacio={sinProductos}
      >
        {function (reporte) {
          return <RankingProductos reporte={reporte} />;
        }}
      </EstadoConsulta>
    </section>
  );
}
