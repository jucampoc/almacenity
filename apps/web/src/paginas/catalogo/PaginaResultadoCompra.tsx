import { Heading } from '@astryxdesign/core/Heading';
import type { ResultadoCompraTienda } from '@almacenity/tipos';
import { CircleCheck, TriangleAlert } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { EnlaceBoton } from '../../componentes/formulario/EnlaceBoton';
import { consumirResultadoCompra } from '../../api/compra';
import { CLAVE_CARRITO_MAYORISTA, guardarCarrito } from '../../carrito/almacenamiento';
import { useCarrito } from '../../carrito/useCarrito';
import { leerEnlaceMayorista, rutaMayorista } from '../../catalogo/enlaceMayorista';
import { borrarFragmento, leerFragmento } from '../../compra/almacenamiento';
import { IndicadorCarga } from '../../componentes/IndicadorCarga';
import { ErroresApi } from '../../componentes/formulario/ErroresApi';
import { TAMANO_ICONO } from '../../componentes/iconos';
import { ESTADOS_PEDIDO_CLIENTE } from '../../pedidos/estados';
import { formatearPesos } from '../../utilidades/formato';
import { useTituloDocumento } from '../../utilidades/useTituloDocumento';

type EstadoResultado =
  | { tipo: 'cargando' }
  | { tipo: 'sin_codigo' }
  | { tipo: 'error'; error: unknown }
  | { tipo: 'listo'; resultado: ResultadoCompraTienda };

function textoProductos(cantidad: number): string {
  return cantidad === 1 ? '1 producto' : `${cantidad} productos`;
}

export function PaginaResultadoCompra() {
  useTituloDocumento('Resultado de tu compra');
  const { vaciar } = useCarrito();
  const [codigo] = useState(leerFragmento);
  const [estado, asignarEstado] = useState<EstadoResultado>(
    codigo ? { tipo: 'cargando' } : { tipo: 'sin_codigo' },
  );
  const consultado = useRef(false);

  useEffect(
    function () {
      borrarFragmento();
      if (!codigo || consultado.current) {
        return;
      }
      consultado.current = true;
      consumirResultadoCompra(codigo)
        .then(function (resultado) {
          if (resultado.mayorista) {
            guardarCarrito([], CLAVE_CARRITO_MAYORISTA);
          } else {
            vaciar();
          }
          asignarEstado({ tipo: 'listo', resultado });
        })
        .catch(function (motivo: unknown) {
          asignarEstado({ tipo: 'error', error: motivo });
        });
    },
    [codigo, vaciar],
  );

  if (estado.tipo === 'cargando') {
    return <IndicadorCarga />;
  }
  if (estado.tipo !== 'listo') {
    return (
      <div className="flex flex-col items-center gap-3 rounded-lg border border-borde bg-superficie p-6 text-center">
        <TriangleAlert size={TAMANO_ICONO.vacio} className="text-advertencia" aria-hidden="true" />
        <Heading level={1}>No pudimos mostrar el resultado</Heading>
        {estado.tipo === 'error' ? (
          <ErroresApi error={estado.error} />
        ) : (
          <p className="text-texto-suave">El enlace del resultado está incompleto.</p>
        )}
        <p className="text-cuerpo-pequeno text-texto-suave">
          Si confirmaste un pedido, quedó registrado: puedes consultarlo en «Mis pedidos» con tu
          cuenta de cliente.
        </p>
        <EnlaceBoton to="/catalogo" variante="principal">
          Volver al catálogo
        </EnlaceBoton>
      </div>
    );
  }
  const resultado = estado.resultado;
  const codigoMayorista = resultado.mayorista ? leerEnlaceMayorista() : null;
  return (
    <div className="flex flex-col items-center gap-3 rounded-lg border border-borde bg-superficie p-6 text-center">
      <CircleCheck size={TAMANO_ICONO.vacio} className="text-exito" aria-hidden="true" />
      <Heading level={1}>Pedido #{resultado.numero} recibido</Heading>
      <p className="text-texto-suave">
        {`${textoProductos(resultado.lineas)} por ${formatearPesos(resultado.total)}. Estado: ${ESTADOS_PEDIDO_CLIENTE[resultado.estado].etiqueta}.`}
      </p>
      <p className="text-cuerpo-pequeno text-texto-suave">
        La bodega revisará tu pedido y te confirmará la factura.
      </p>
      <EnlaceBoton
        to={codigoMayorista ? rutaMayorista(codigoMayorista) : '/catalogo'}
        variante="principal"
      >
        Seguir comprando
      </EnlaceBoton>
    </div>
  );
}
