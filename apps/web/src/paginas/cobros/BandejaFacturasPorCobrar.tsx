import type { FacturaPorCobrar, RespuestaRegistrarPago } from '@almacenity/tipos';
import { useInfiniteQuery, useQueryClient } from '@tanstack/react-query';
import { Wallet } from 'lucide-react';
import { useRef, useState } from 'react';
import { clavesFinanzas, listarFacturasPorCobrar } from '../../api/finanzas';
import { clavesVentas } from '../../api/ventas';
import { AvisoExito } from '../../componentes/AvisoExito';
import { EstadoVacio } from '../../componentes/EstadoVacio';
import {
  CLASES_BOTON_PRINCIPAL,
  CLASES_BOTON_SECUNDARIO,
} from '../../componentes/formulario/estilos';
import { TAMANO_ICONO } from '../../componentes/iconos';
import { MensajeError } from '../../componentes/MensajeError';
import { formatearFecha } from '../../utilidades/fechas';
import { useTienePermiso } from '../../sesion/useTienePermiso';
import { formatearPesos } from '../../utilidades/formato';
import { DialogoCobroFactura } from './DialogoCobroFactura';
import { ResumenFacturasPorCobrar } from './ResumenFacturasPorCobrar';
import { mensajeCobroRegistrado } from './textos';

function describirTotal(total: number): string {
  return total === 1 ? '1 factura por cobrar' : `${total} facturas por cobrar`;
}

function Dato({ etiqueta, valor }: { etiqueta: string; valor: string }) {
  return (
    <>
      <dt className="text-texto-suave">{etiqueta}</dt>
      <dd className="text-right break-words text-texto tabular-nums">{valor}</dd>
    </>
  );
}

interface PropiedadesTarjetaCobro {
  factura: FacturaPorCobrar;
  soloConsulta: boolean;
  alRegistrar: (respuesta: RespuestaRegistrarPago) => void;
}

function TarjetaCobro({ factura, soloConsulta, alRegistrar }: PropiedadesTarjetaCobro) {
  const [dialogoAbierto, asignarDialogoAbierto] = useState(false);
  const disparador = useRef<HTMLButtonElement>(null);
  const sinDisponible = factura.disponible <= 0;

  function cerrarDialogo() {
    asignarDialogoAbierto(false);
    disparador.current?.focus();
  }
  return (
    <li
      aria-label={`Factura #${factura.numero}`}
      className="flex flex-col gap-3 rounded-lg border border-borde bg-superficie p-4"
    >
      <div className="flex flex-col gap-1">
        <h3 className="text-cuerpo-destacado font-semibold text-texto">
          Factura #{factura.numero}
        </h3>
        <p className="break-words text-texto">{factura.cliente.nombre}</p>
      </div>
      <dl className="grid grid-cols-2 gap-x-3 gap-y-1 text-cuerpo-pequeno">
        <Dato etiqueta="Pedido" valor={`Pedido #${factura.pedido.numero}`} />
        <Dato etiqueta="Fecha" valor={formatearFecha(factura.fecha)} />
        <Dato
          etiqueta="Vencimiento"
          valor={factura.fechaVencimiento ? formatearFecha(factura.fechaVencimiento) : 'No aplica'}
        />
        <Dato etiqueta="Total" valor={formatearPesos(factura.total)} />
        <Dato etiqueta="Saldo" valor={formatearPesos(factura.saldo)} />
        <Dato etiqueta="Pagos pendientes" valor={formatearPesos(factura.pagosPendientes)} />
      </dl>
      <div
        className={`flex items-center justify-between gap-3 rounded-md px-3 py-2 ${
          sinDisponible ? 'bg-fondo' : 'bg-primario-suave'
        }`}
      >
        <span className="text-cuerpo font-semibold text-texto">Disponible para cobrar</span>
        <span className="text-precio font-bold text-texto tabular-nums">
          {formatearPesos(factura.disponible)}
        </span>
      </div>
      {soloConsulta ? null : (
        <div className="mt-auto">
          {sinDisponible ? (
            <p className="text-cuerpo-pequeno text-texto-suave">
              Los pagos pendientes ya cubren el saldo; no se puede registrar otro cobro.
            </p>
          ) : (
            <button
              ref={disparador}
              type="button"
              aria-label={`Registrar cobro de la factura #${factura.numero}`}
              aria-haspopup="dialog"
              onClick={function () {
                asignarDialogoAbierto(true);
              }}
              className={`${CLASES_BOTON_PRINCIPAL} w-full`}
            >
              <Wallet size={TAMANO_ICONO.control} aria-hidden="true" />
              Registrar cobro
            </button>
          )}
          {dialogoAbierto && (
            <DialogoCobroFactura
              numero={factura.numero}
              alCerrar={cerrarDialogo}
              alRegistrar={function (respuesta) {
                asignarDialogoAbierto(false);
                alRegistrar(respuesta);
              }}
            />
          )}
        </div>
      )}
    </li>
  );
}

export function BandejaFacturasPorCobrar({ soloConsulta }: { soloConsulta: boolean }) {
  const clienteConsultas = useQueryClient();
  const [exito, asignarExito] = useState('');
  const registraCualquiera = useTienePermiso('cobros.registrar_todos');
  const consulta = useInfiniteQuery({
    queryKey: clavesFinanzas.listaFacturasPorCobrar({}),
    queryFn: function ({ pageParam }) {
      return listarFacturasPorCobrar({ pagina: pageParam });
    },
    initialPageParam: 1,
    getNextPageParam: function (ultima) {
      return ultima.pagina < ultima.totalPaginas ? ultima.pagina + 1 : undefined;
    },
  });

  function alRegistrar(respuesta: RespuestaRegistrarPago) {
    const numero = respuesta.factura.numero;
    asignarExito(mensajeCobroRegistrado(respuesta));
    void clienteConsultas.invalidateQueries({ queryKey: clavesFinanzas.facturasPorCobrar });
    void clienteConsultas.invalidateQueries({ queryKey: clavesFinanzas.cobroFactura(numero) });
    void clienteConsultas.invalidateQueries({ queryKey: clavesVentas.factura(numero) });
    void clienteConsultas.invalidateQueries({ queryKey: clavesVentas.facturas });
    void clienteConsultas.invalidateQueries({
      queryKey:
        respuesta.pago.medio === 'transferencia'
          ? clavesFinanzas.transferenciasPendientes
          : clavesFinanzas.efectivoPendiente,
    });
  }

  const paginas = consulta.data?.pages ?? [];
  const facturas = paginas.flatMap(function (pagina) {
    return pagina.facturas;
  });
  const ultimaPagina = paginas.length > 0 ? paginas[paginas.length - 1] : null;

  let contenido;
  if (consulta.isPending) {
    contenido = (
      <p role="status" className="py-8 text-center text-cuerpo text-texto-suave">
        Cargando cobros…
      </p>
    );
  } else if (consulta.isError && facturas.length === 0) {
    contenido = (
      <MensajeError
        error={consulta.error}
        alReintentar={function () {
          void consulta.refetch();
        }}
      />
    );
  } else if (facturas.length === 0) {
    contenido = (
      <EstadoVacio
        mensaje={soloConsulta ? 'No hay facturas por cobrar' : 'No tienes facturas por cobrar'}
      />
    );
  } else {
    contenido = (
      <>
        <p className="text-cuerpo-pequeno text-texto-suave">{describirTotal(paginas[0].total)}</p>
        <ul
          aria-label="Facturas por cobrar"
          className="grid gap-3 @3xl:grid-cols-2 @6xl:grid-cols-3"
        >
          {facturas.map(function (factura) {
            return (
              <TarjetaCobro
                key={factura.numero}
                factura={factura}
                soloConsulta={soloConsulta}
                alRegistrar={alRegistrar}
              />
            );
          })}
        </ul>
        {consulta.isFetchNextPageError ? (
          <MensajeError
            error={consulta.error}
            alReintentar={function () {
              void consulta.fetchNextPage();
            }}
          />
        ) : (
          consulta.hasNextPage && (
            <button
              type="button"
              disabled={consulta.isFetchingNextPage}
              onClick={function () {
                void consulta.fetchNextPage();
              }}
              className={`${CLASES_BOTON_SECUNDARIO} w-full sm:w-auto sm:self-center`}
            >
              {consulta.isFetchingNextPage ? 'Cargando…' : 'Cargar más'}
            </button>
          )
        )}
      </>
    );
  }

  return (
    <section
      aria-labelledby="titulo-facturas-por-cobrar"
      className="@container flex min-w-0 flex-col gap-4"
    >
      <h2 id="titulo-facturas-por-cobrar" className="text-subtitulo font-semibold text-texto">
        Facturas por cobrar
      </h2>
      {soloConsulta && (
        <p className="text-cuerpo-pequeno text-texto-suave">
          Facturas de pedidos entregados por todos los repartidores. Solo consulta: el cobro lo
          registra el repartidor.
          {registraCualquiera &&
            ' Para registrar un cobro recibido por ti, ábrelo desde el detalle de la factura en Facturas.'}
        </p>
      )}
      {exito && <AvisoExito mensaje={exito} />}
      {!consulta.isPending && ultimaPagina && <ResumenFacturasPorCobrar pagina={ultimaPagina} />}
      {contenido}
    </section>
  );
}
