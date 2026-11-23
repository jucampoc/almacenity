import type {
  CuotaFacturaConEstado,
  DetalleFacturaInterna,
  LineaFacturaDetalle,
  PeriodicidadCuotas,
  PlanCuotasConEstado,
} from '@almacenity/tipos';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, FileX, Printer } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link, useLocation, useParams } from 'react-router';
import { ErrorApi } from '../../api/cliente';
import { clavesVentas, obtenerFactura } from '../../api/ventas';
import { Etiqueta } from '../../componentes/Etiqueta';
import { EtiquetaEstadoPedido } from '../../componentes/EtiquetaEstadoPedido';
import {
  CLASES_BOTON_PRINCIPAL,
  CLASES_BOTON_SECUNDARIO,
} from '../../componentes/formulario/estilos';
import { TAMANO_ICONO } from '../../componentes/iconos';
import { MensajeError } from '../../componentes/MensajeError';
import { ESTADOS_PEDIDO_INTERNOS } from '../../pedidos/estados';
import { formatearFecha } from '../../utilidades/fechas';
import { formatearPesos } from '../../utilidades/formato';
import { useTituloDocumento } from '../../utilidades/useTituloDocumento';
import { useTienePermiso } from '../../sesion/useTienePermiso';
import { ESTADOS_CUOTA_ETIQUETA, ESTADOS_FACTURA_ETIQUETA, FORMAS_PAGO_ETIQUETA } from './estados';
import { RUTA_FACTURAS, rutaListado } from './navegacion';
import { ExcepcionesFactura } from './ExcepcionesFactura';
import { SeccionCobroFactura } from './SeccionCobroFactura';

const ESTADO_NO_ENCONTRADO = 404;
const PATRON_NUMERO = /^[1-9]\d*$/;
const MAXIMO_NUMERO = 2147483647;
const CLASES_ENLACE_VOLVER =
  'inline-flex min-h-12 items-center gap-2 self-start rounded-sm px-2 -ml-2 text-boton text-texto-primario hover:underline print:hidden';
const CLASES_SECCION =
  'flex flex-col gap-3 rounded-lg border border-borde bg-superficie p-4 print:rounded-none print:border-0 print:p-0';

function leerNumero(valor: string | undefined): number | null {
  if (!valor || !PATRON_NUMERO.test(valor)) {
    return null;
  }
  const numero = Number(valor);
  return numero <= MAXIMO_NUMERO ? numero : null;
}

function describirPlazo(plazoDias: number | null): string {
  if (plazoDias === null) {
    return 'No aplica';
  }
  return plazoDias === 1 ? '1 día' : `${plazoDias} días`;
}

const ETIQUETAS_PERIODICIDAD: Record<PeriodicidadCuotas, string> = {
  quincenal: 'Quincenal',
  mensual: 'Mensual',
};

function describirPlan(plan: PlanCuotasConEstado): string {
  const cuotas = plan.numeroCuotas === 1 ? '1 cuota' : `${plan.numeroCuotas} cuotas`;
  return `${ETIQUETAS_PERIODICIDAD[plan.periodicidad]} · ${cuotas}`;
}

function describirCondicion(factura: DetalleFacturaInterna): { etiqueta: string; valor: string } {
  return factura.planCuotas
    ? { etiqueta: 'Plan de cuotas', valor: describirPlan(factura.planCuotas) }
    : { etiqueta: 'Plazo', valor: describirPlazo(factura.plazoDias) };
}

function proximaCuota(cuotas: CuotaFacturaConEstado[]): CuotaFacturaConEstado | null {
  return (
    cuotas.find(function (cuota) {
      return cuota.porCobrar > 0;
    }) ?? null
  );
}

function ProximaCuota({
  proxima,
  numeroCuotas,
}: {
  proxima: CuotaFacturaConEstado | null;
  numeroCuotas: number;
}) {
  if (!proxima) {
    return (
      <p className="rounded-md bg-fondo p-4 text-cuerpo text-texto print:hidden">
        No hay cuotas pendientes por cobrar.
      </p>
    );
  }
  return (
    <section
      aria-label="Próxima cuota"
      className="flex flex-col gap-3 rounded-md bg-primario-suave p-4 @xl:flex-row @xl:items-center @xl:justify-between print:hidden"
    >
      <p className="text-cuerpo-destacado font-semibold text-texto">Próxima cuota</p>
      <dl className="grid grid-cols-1 gap-3 @md:grid-cols-3 @xl:gap-8">
        <div className="flex flex-col gap-1">
          <dt className="text-cuerpo-pequeno text-texto-suave">Cuota</dt>
          <dd className="text-cuerpo font-semibold text-texto tabular-nums">
            {proxima.numero} de {numeroCuotas}
          </dd>
        </div>
        <div className="flex flex-col gap-1">
          <dt className="text-cuerpo-pequeno text-texto-suave">Vence el</dt>
          <dd className="text-cuerpo font-semibold text-texto">
            {formatearFecha(proxima.vencimiento)}
          </dd>
        </div>
        <div className="flex flex-col gap-1">
          <dt className="text-cuerpo-pequeno text-texto-suave">Por cobrar</dt>
          <dd className="text-precio font-bold text-texto tabular-nums">
            {formatearPesos(proxima.porCobrar)}
          </dd>
        </div>
      </dl>
    </section>
  );
}

const COLUMNAS_IMPORTES: { clave: ImporteCuota; titulo: string }[] = [
  { clave: 'monto', titulo: 'Monto' },
  { clave: 'pagado', titulo: 'Pagado' },
  { clave: 'credito', titulo: 'Crédito' },
  { clave: 'enVerificacion', titulo: 'En verificación' },
  { clave: 'saldo', titulo: 'Saldo' },
  { clave: 'porCobrar', titulo: 'Por cobrar' },
];

type ImporteCuota = 'monto' | 'pagado' | 'credito' | 'enVerificacion' | 'saldo' | 'porCobrar';

function CalendarioCuotas({ factura }: { factura: DetalleFacturaInterna }) {
  const plan = factura.planCuotas;
  if (!plan) {
    return null;
  }
  const proxima = proximaCuota(plan.cuotas);
  const destacada = factura.estado === 'pendiente' ? proxima : null;
  return (
    <section aria-labelledby="titulo-calendario-cuotas" className={`${CLASES_SECCION} @container`}>
      <h2 id="titulo-calendario-cuotas" className="text-cuerpo-destacado font-semibold text-texto">
        Calendario de cuotas
      </h2>
      <div className="flex min-w-0 flex-col gap-4">
        {factura.estado === 'pendiente' && (
          <ProximaCuota proxima={proxima} numeroCuotas={plan.numeroCuotas} />
        )}
        <div className="max-h-96 overflow-auto rounded-md border border-borde print:max-h-none print:overflow-visible print:border-0">
          <table
            aria-label="Cuotas de la factura"
            className="w-full min-w-[52rem] text-cuerpo-pequeno print:min-w-0"
          >
            <thead className="sticky top-0 bg-superficie">
              <tr className="border-b border-borde text-left text-texto-suave">
                <th scope="col" className="px-3 py-2 font-semibold">
                  Cuota
                </th>
                <th scope="col" className="px-3 py-2 font-semibold">
                  Vencimiento
                </th>
                {COLUMNAS_IMPORTES.map(function (columna) {
                  return (
                    <th
                      key={columna.clave}
                      scope="col"
                      className="px-3 py-2 text-right font-semibold"
                    >
                      {columna.titulo}
                    </th>
                  );
                })}
                <th scope="col" className="px-3 py-2 font-semibold">
                  Estado
                </th>
              </tr>
            </thead>
            <tbody>
              {plan.cuotas.map(function (cuota) {
                const esProxima = destacada !== null && cuota.numero === destacada.numero;
                const estado = ESTADOS_CUOTA_ETIQUETA[cuota.estado];
                return (
                  <tr
                    key={cuota.numero}
                    aria-current={esProxima ? 'true' : undefined}
                    className={`border-b border-borde last:border-0 ${esProxima ? 'bg-primario-suave font-semibold' : ''}`}
                  >
                    <th
                      scope="row"
                      className="px-3 py-2 text-left font-normal text-texto tabular-nums"
                    >
                      {cuota.numero}
                    </th>
                    <td className="px-3 py-2 whitespace-nowrap text-texto">
                      {formatearFecha(cuota.vencimiento)}
                    </td>
                    {COLUMNAS_IMPORTES.map(function (columna) {
                      return (
                        <td
                          key={columna.clave}
                          className="px-3 py-2 text-right whitespace-nowrap text-texto tabular-nums"
                        >
                          {formatearPesos(cuota[columna.clave])}
                        </td>
                      );
                    })}
                    <td className="px-3 py-2">
                      <Etiqueta variante={estado.variante}>{estado.etiqueta}</Etiqueta>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}

function Dato({ etiqueta, children }: { etiqueta: string; children: ReactNode }) {
  return (
    <>
      <dt className="text-texto-suave">{etiqueta}</dt>
      <dd className="text-right break-words text-texto">{children}</dd>
    </>
  );
}

function imprimir() {
  window.print();
}

function EncabezadoImpresion({ factura }: { factura: DetalleFacturaInterna }) {
  const anulada = factura.estado === 'anulada';
  return (
    <tr aria-label="Encabezado de la factura" className="border-b-2 border-texto text-left">
      <th colSpan={6} scope="colgroup" className="pb-2 font-normal">
        <div className="flex items-baseline justify-between gap-4">
          <span className="text-subtitulo font-bold">Factura #{factura.numero}</span>
          <span
            className={
              anulada ? 'font-bold tracking-wide text-error-texto uppercase' : 'font-semibold'
            }
          >
            {anulada ? 'Factura anulada' : ESTADOS_FACTURA_ETIQUETA[factura.estado].etiqueta}
          </span>
        </div>
        <div className="flex flex-wrap gap-x-6">
          <span>Cliente: {factura.cliente.nombre}</span>
          <span>Fecha: {formatearFecha(factura.fecha)}</span>
          <span>Pedido #{factura.pedido.numero}</span>
          <span>Estado del pedido: {ESTADOS_PEDIDO_INTERNOS[factura.pedido.estado].etiqueta}</span>
        </div>
        <div className="flex flex-wrap gap-x-6">
          <span>Forma de pago: {FORMAS_PAGO_ETIQUETA[factura.formaPago]}</span>
          <span>
            {describirCondicion(factura).etiqueta}: {describirCondicion(factura).valor}
          </span>
          <span>
            Vencimiento:{' '}
            {factura.fechaVencimiento ? formatearFecha(factura.fechaVencimiento) : 'No aplica'}
          </span>
        </div>
      </th>
    </tr>
  );
}

function TablaImpresion({ factura }: { factura: DetalleFacturaInterna }) {
  return (
    <table
      aria-label="Factura para imprimir"
      className="hidden w-full text-cuerpo-pequeno print:table"
    >
      <thead className="table-header-group">
        <EncabezadoImpresion factura={factura} />
        <tr aria-label="Columnas de productos" className="border-b border-texto text-left">
          <th scope="col" className="py-1 pr-2 font-semibold">
            Cant.
          </th>
          <th scope="col" className="py-1 pr-2 font-semibold">
            Producto
          </th>
          <th scope="col" className="py-1 pr-2 font-semibold">
            Variante
          </th>
          <th scope="col" className="py-1 pr-2 font-semibold">
            Código
          </th>
          <th scope="col" className="py-1 pr-2 text-right font-semibold">
            Precio unitario
          </th>
          <th scope="col" className="py-1 text-right font-semibold">
            Subtotal
          </th>
        </tr>
      </thead>
      <tbody>
        {factura.lineas.map(function (linea) {
          return (
            <tr key={linea.varianteId} className="break-inside-avoid border-b border-borde">
              <td className="py-1 pr-2 tabular-nums">{linea.cantidad}</td>
              <td className="py-1 pr-2">{linea.producto}</td>
              <td className="py-1 pr-2">{linea.variante ?? '—'}</td>
              <td className="py-1 pr-2">
                {linea.codigoVariante ? `${linea.codigo} · ${linea.codigoVariante}` : linea.codigo}
              </td>
              <td className="py-1 pr-2 text-right tabular-nums">
                {formatearPesos(linea.precioUnitario)}
              </td>
              <td className="py-1 text-right tabular-nums">{formatearPesos(linea.subtotal)}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

function LineaFactura({ linea }: { linea: LineaFacturaDetalle }) {
  const codigos = linea.codigoVariante ? `${linea.codigo} · ${linea.codigoVariante}` : linea.codigo;
  return (
    <li className="flex gap-3 py-3">
      <span className="min-w-12 shrink-0 text-cuerpo-destacado font-bold text-texto tabular-nums">
        {linea.cantidad} ×
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="font-semibold break-words text-texto">{linea.producto}</span>
        {linea.variante && (
          <span className="text-cuerpo-pequeno break-words text-texto">{linea.variante}</span>
        )}
        <span className="text-cuerpo-pequeno break-words text-texto-suave">{codigos}</span>
        <span className="text-cuerpo-pequeno text-texto-suave">
          {formatearPesos(linea.precioUnitario)} c/u
        </span>
      </div>
      <span className="shrink-0 text-right font-semibold text-texto tabular-nums">
        {formatearPesos(linea.subtotal)}
      </span>
    </li>
  );
}

function DetalleFactura({ factura }: { factura: DetalleFacturaInterna }) {
  const estado = ESTADOS_FACTURA_ETIQUETA[factura.estado];
  const puedeCobrar = useTienePermiso('cobros.registrar_todos');
  return (
    <>
      <div className="flex flex-wrap items-center gap-3 print:hidden">
        <h1 className="text-titulo font-bold text-texto">Factura #{factura.numero}</h1>
        <Etiqueta variante={estado.variante}>{estado.etiqueta}</Etiqueta>
        <button type="button" onClick={imprimir} className={`${CLASES_BOTON_SECUNDARIO} ml-auto`}>
          <Printer size={TAMANO_ICONO.control} aria-hidden="true" />
          Imprimir
        </button>
      </div>
      {factura.estado === 'anulada' && (
        <p
          role="note"
          className="rounded-md border-2 border-error bg-error-suave p-3 text-center text-subtitulo font-bold tracking-wide text-error-texto uppercase print:hidden"
        >
          Factura anulada
        </p>
      )}
      <section aria-label="Datos de la factura" className={`${CLASES_SECCION} print:hidden`}>
        <dl className="grid grid-cols-2 gap-x-3 gap-y-2 text-cuerpo">
          <Dato etiqueta="Cliente">{factura.cliente.nombre}</Dato>
          <Dato etiqueta="Pedido">
            <span className="inline-flex flex-wrap items-center justify-end gap-2">
              Pedido #{factura.pedido.numero}
              <EtiquetaEstadoPedido estado={factura.pedido.estado} interna />
            </span>
          </Dato>
          <Dato etiqueta="Fecha">{formatearFecha(factura.fecha)}</Dato>
          <Dato etiqueta="Forma de pago">{FORMAS_PAGO_ETIQUETA[factura.formaPago]}</Dato>
          <Dato etiqueta={describirCondicion(factura).etiqueta}>
            {describirCondicion(factura).valor}
          </Dato>
          <Dato etiqueta="Vencimiento">
            {factura.fechaVencimiento ? formatearFecha(factura.fechaVencimiento) : 'No aplica'}
          </Dato>
        </dl>
      </section>
      <CalendarioCuotas factura={factura} />
      <section aria-labelledby="titulo-lineas" className={CLASES_SECCION}>
        <h2
          id="titulo-lineas"
          className="text-cuerpo-destacado font-semibold text-texto print:hidden"
        >
          Productos
        </h2>
        <ul aria-label="Líneas de la factura" className="divide-y divide-borde print:hidden">
          {factura.lineas.map(function (linea) {
            return <LineaFactura key={linea.varianteId} linea={linea} />;
          })}
        </ul>
        <TablaImpresion factura={factura} />
        <dl className="grid grid-cols-2 gap-x-3 gap-y-1 border-t border-borde pt-3">
          <dt className="text-texto">Total</dt>
          <dd className="text-right text-texto tabular-nums">{formatearPesos(factura.total)}</dd>
          <dt className="font-semibold text-texto">Saldo</dt>
          <dd className="text-right text-precio font-bold text-texto tabular-nums">
            {formatearPesos(factura.saldo)}
          </dd>
        </dl>
      </section>
      {puedeCobrar && factura.estado !== 'anulada' && (
        <SeccionCobroFactura numero={factura.numero} />
      )}
      <ExcepcionesFactura factura={factura} />
      <p className="hidden text-cuerpo-pequeno text-texto print:block">
        Forma de pago: {FORMAS_PAGO_ETIQUETA[factura.formaPago]} ·{' '}
        {describirCondicion(factura).etiqueta}: {describirCondicion(factura).valor} · Vencimiento:{' '}
        {factura.fechaVencimiento ? formatearFecha(factura.fechaVencimiento) : 'No aplica'}
      </p>
    </>
  );
}

function FacturaInexistente() {
  return (
    <div className="flex flex-col items-center gap-3 px-4 py-8 text-center">
      <FileX size={TAMANO_ICONO.vacio} className="text-texto-suave" aria-hidden="true" />
      <h1 className="text-subtitulo font-semibold text-texto">No encontramos esta factura</h1>
      <Link to={RUTA_FACTURAS} className={CLASES_BOTON_PRINCIPAL}>
        Ir a facturas
      </Link>
    </div>
  );
}

export function PaginaFactura() {
  const { numero } = useParams();
  const ubicacion = useLocation();
  const numeroFactura = leerNumero(numero);
  useTituloDocumento(`Factura #${numero ?? ''}`);
  const rutaVolver = rutaListado(ubicacion.search);

  const consulta = useQuery({
    queryKey: clavesVentas.factura(numeroFactura ?? 0),
    queryFn: function () {
      return obtenerFactura(numeroFactura as number);
    },
    enabled: numeroFactura !== null,
  });

  let contenido;
  if (numeroFactura === null) {
    contenido = <FacturaInexistente />;
  } else if (consulta.isPending) {
    contenido = (
      <p role="status" className="py-8 text-center text-cuerpo text-texto-suave">
        Cargando la factura…
      </p>
    );
  } else if (
    consulta.isError &&
    consulta.error instanceof ErrorApi &&
    consulta.error.estado === ESTADO_NO_ENCONTRADO
  ) {
    contenido = <FacturaInexistente />;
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
    contenido = <DetalleFactura factura={consulta.data} />;
  }

  return (
    <div className="flex max-w-3xl flex-col gap-4 print:max-w-none">
      <Link to={rutaVolver} className={CLASES_ENLACE_VOLVER}>
        <ArrowLeft size={TAMANO_ICONO.control} aria-hidden="true" />
        Volver a facturas
      </Link>
      {contenido}
    </div>
  );
}
