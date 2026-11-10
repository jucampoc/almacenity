import type { DetalleFacturaInterna, LineaFacturaDetalle } from '@almacenity/tipos';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, FileX } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link, useLocation, useParams } from 'react-router';
import { ErrorApi } from '../../api/cliente';
import { clavesVentas, obtenerFactura } from '../../api/ventas';
import { Etiqueta } from '../../componentes/Etiqueta';
import { EtiquetaEstadoPedido } from '../../componentes/EtiquetaEstadoPedido';
import { CLASES_BOTON_PRINCIPAL } from '../../componentes/formulario/estilos';
import { TAMANO_ICONO } from '../../componentes/iconos';
import { MensajeError } from '../../componentes/MensajeError';
import { formatearFecha } from '../../utilidades/fechas';
import { formatearPesos } from '../../utilidades/formato';
import { useTituloDocumento } from '../../utilidades/useTituloDocumento';
import { ESTADOS_FACTURA_ETIQUETA, FORMAS_PAGO_ETIQUETA } from './estados';
import { leerBusquedaFacturas, RUTA_FACTURAS } from './navegacion';

const ESTADO_NO_ENCONTRADO = 404;
const PATRON_NUMERO = /^[1-9]\d*$/;
const MAXIMO_NUMERO = 2147483647;
const CLASES_ENLACE_VOLVER =
  'inline-flex min-h-12 items-center gap-2 self-start rounded-sm px-2 -ml-2 text-boton text-texto-primario hover:underline';
const CLASES_SECCION = 'flex flex-col gap-3 rounded-lg border border-borde bg-superficie p-4';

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

function Dato({ etiqueta, children }: { etiqueta: string; children: ReactNode }) {
  return (
    <>
      <dt className="text-texto-suave">{etiqueta}</dt>
      <dd className="text-right break-words text-texto">{children}</dd>
    </>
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
  return (
    <>
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-titulo font-bold text-texto">Factura #{factura.numero}</h1>
        <Etiqueta variante={estado.variante}>{estado.etiqueta}</Etiqueta>
      </div>
      <section aria-label="Datos de la factura" className={CLASES_SECCION}>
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
          <Dato etiqueta="Plazo">{describirPlazo(factura.plazoDias)}</Dato>
          <Dato etiqueta="Vencimiento">
            {factura.fechaVencimiento ? formatearFecha(factura.fechaVencimiento) : 'No aplica'}
          </Dato>
        </dl>
      </section>
      <section aria-labelledby="titulo-lineas" className={CLASES_SECCION}>
        <h2 id="titulo-lineas" className="text-cuerpo-destacado font-semibold text-texto">
          Productos
        </h2>
        <ul aria-label="Líneas de la factura" className="divide-y divide-borde">
          {factura.lineas.map(function (linea) {
            return <LineaFactura key={linea.varianteId} linea={linea} />;
          })}
        </ul>
        <dl className="grid grid-cols-2 gap-x-3 gap-y-1 border-t border-borde pt-3">
          <dt className="text-texto">Total</dt>
          <dd className="text-right text-texto tabular-nums">{formatearPesos(factura.total)}</dd>
          <dt className="font-semibold text-texto">Saldo</dt>
          <dd className="text-right text-precio font-bold text-texto tabular-nums">
            {formatearPesos(factura.saldo)}
          </dd>
        </dl>
      </section>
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
  const rutaVolver = `${RUTA_FACTURAS}${leerBusquedaFacturas(ubicacion.state)}`;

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
    <div className="flex max-w-3xl flex-col gap-4">
      <Link to={rutaVolver} className={CLASES_ENLACE_VOLVER}>
        <ArrowLeft size={TAMANO_ICONO.control} aria-hidden="true" />
        Volver a facturas
      </Link>
      {contenido}
    </div>
  );
}
