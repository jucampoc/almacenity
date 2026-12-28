import {
  Table,
  TableBody,
  TableCell,
  TableHeader,
  TableHeaderCell,
  TableRow,
} from '@astryxdesign/core/Table';
import { Heading } from '@astryxdesign/core/Heading';
import type { FiltroReporteVentas, ReporteProductos } from '@almacenity/tipos';
import { GraficaBarras } from '../../componentes/graficas/GraficaBarras';
import { formatearPesos } from '../../utilidades/formato';
import { useReporteProductos } from './consultas';
import { barrasProductos, claveDeRango } from './detalles';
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

function RankingProductos({ reporte, rango }: { reporte: ReporteProductos; rango: string }) {
  return (
    <>
      <GraficaBarras
        key={rango}
        titulo={`Los ${Math.min(PRODUCTOS_EN_GRAFICA, reporte.productos.length)} con más unidades entregadas`}
        unidad="Unidades entregadas"
        datos={barrasProductos(reporte.productos.slice(0, PRODUCTOS_EN_GRAFICA))}
      />
      <div className="overflow-x-auto rounded-lg border border-borde bg-superficie">
        <Table hasHover>
          <caption className="pb-2 text-left text-cuerpo-destacado font-semibold text-texto">
            Ranking de productos
          </caption>
          <TableHeader>
            <TableRow isHeaderRow>
              <TableHeaderCell scope="col" className="text-right">
                #
              </TableHeaderCell>
              <TableHeaderCell scope="col">Producto</TableHeaderCell>
              <TableHeaderCell scope="col">Variante</TableHeaderCell>
              <TableHeaderCell scope="col" className="text-right">
                Unidades entregadas
              </TableHeaderCell>
              <TableHeaderCell scope="col" className="text-right">
                Ventas brutas
              </TableHeaderCell>
            </TableRow>
          </TableHeader>
          <TableBody>
            {reporte.productos.map(function (fila) {
              return (
                <TableRow key={fila.posicion}>
                  <TableCell className="text-right text-texto tabular-nums">
                    {fila.posicion}
                  </TableCell>
                  <TableHeaderCell scope="row" className="font-normal text-texto">
                    <span className="block">{fila.producto.nombre}</span>
                    <span className="block text-texto-suave">{fila.producto.codigo}</span>
                  </TableHeaderCell>
                  <TableCell className="text-texto">
                    {fila.variante ? (
                      fila.variante.nombre
                    ) : (
                      <span className="text-texto-suave">{SIN_VARIANTE}</span>
                    )}
                  </TableCell>
                  <TableCell className="text-right whitespace-nowrap text-texto tabular-nums">
                    {formatearUnidades(fila.unidadesEntregadas)}
                  </TableCell>
                  <TableCell className="text-right whitespace-nowrap text-texto tabular-nums">
                    {formatearPesos(fila.ventasBrutas)}
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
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
      <Heading level={2} id="titulo-productos" className="text-subtitulo font-semibold">
        Productos más entregados
      </Heading>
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
          return <RankingProductos reporte={reporte} rango={claveDeRango(filtro)} />;
        }}
      </EstadoConsulta>
    </section>
  );
}
