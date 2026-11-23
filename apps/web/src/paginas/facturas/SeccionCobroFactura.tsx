import type { RespuestaRegistrarPago } from '@almacenity/tipos';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { clavesFinanzas, obtenerCobroFactura } from '../../api/finanzas';
import { clavesVentas } from '../../api/ventas';
import { AvisoExito } from '../../componentes/AvisoExito';
import { MensajeError } from '../../componentes/MensajeError';
import { formatearPesos } from '../../utilidades/formato';
import { RegistroCobro } from '../cobros/RegistroCobro';
import { mensajeCobroEnFactura } from '../cobros/textos';

const CLASES_SECCION = 'flex flex-col gap-3 rounded-lg border border-borde bg-superficie p-4';

export function SeccionCobroFactura({ numero }: { numero: number }) {
  const clienteConsultas = useQueryClient();
  const [exito, asignarExito] = useState('');
  const consulta = useQuery({
    queryKey: clavesFinanzas.cobroFactura(numero),
    queryFn: function () {
      return obtenerCobroFactura(numero);
    },
  });

  function alRegistrar(respuesta: RespuestaRegistrarPago) {
    asignarExito(mensajeCobroEnFactura(respuesta));
    clienteConsultas.setQueryData(clavesFinanzas.cobroFactura(numero), respuesta.factura);
    void clienteConsultas.invalidateQueries({ queryKey: clavesFinanzas.cobroFactura(numero) });
    void clienteConsultas.invalidateQueries({ queryKey: clavesVentas.factura(numero) });
    void clienteConsultas.invalidateQueries({ queryKey: clavesVentas.facturas });
    void clienteConsultas.invalidateQueries({ queryKey: clavesFinanzas.facturasPorCobrar });
    if (respuesta.pago.medio === 'transferencia') {
      void clienteConsultas.invalidateQueries({
        queryKey: clavesFinanzas.transferenciasPendientes,
      });
    }
  }

  let contenido;
  if (consulta.isPending) {
    contenido = (
      <p role="status" className="text-cuerpo text-texto-suave">
        Cargando el cobro…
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
    const cobro = consulta.data;
    let accion;
    if (cobro.saldo <= 0) {
      accion = (
        <p className="text-cuerpo-pequeno text-texto-suave">
          La factura no tiene saldo por cobrar.
        </p>
      );
    } else if (cobro.disponible <= 0) {
      accion = (
        <p className="text-cuerpo-pequeno text-texto-suave">
          Los pagos pendientes ya cubren el saldo; no se puede registrar otro cobro.
        </p>
      );
    } else {
      accion = (
        <RegistroCobro
          factura={cobro}
          referencia={cobro.planCuotas?.referencia ?? null}
          alRegistrar={alRegistrar}
          mostrarConsecuencias
        />
      );
    }
    contenido = (
      <>
        <dl className="grid grid-cols-2 gap-x-3 gap-y-1 text-cuerpo">
          <dt className="text-texto-suave">Saldo</dt>
          <dd className="text-right text-texto tabular-nums">{formatearPesos(cobro.saldo)}</dd>
          <dt className="text-texto-suave">Pagos pendientes</dt>
          <dd className="text-right text-texto tabular-nums">
            {formatearPesos(cobro.pagosPendientes)}
          </dd>
          <dt className="font-semibold text-texto">Disponible para cobrar</dt>
          <dd className="text-right text-precio font-bold text-texto tabular-nums">
            {formatearPesos(cobro.disponible)}
          </dd>
        </dl>
        <p className="text-cuerpo-pequeno text-texto-suave">
          Los pagos pendientes son transferencias por confirmar; no se descuentan del saldo hasta
          confirmarlas. El efectivo queda confirmado al registrarlo y baja el saldo de inmediato.
        </p>
        {accion}
      </>
    );
  }

  return (
    <section aria-labelledby="titulo-cobro-factura" className={`${CLASES_SECCION} print:hidden`}>
      <h2 id="titulo-cobro-factura" className="text-cuerpo-destacado font-semibold text-texto">
        Cobro
      </h2>
      {exito && <AvisoExito mensaje={exito} />}
      {contenido}
    </section>
  );
}
