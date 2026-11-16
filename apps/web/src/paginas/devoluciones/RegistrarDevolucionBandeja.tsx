import type { PedidoParaDevolucion } from '@almacenity/tipos';
import { useQuery } from '@tanstack/react-query';
import { Search } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { clavesVentas, obtenerPedidoParaDevolucion } from '../../api/ventas';
import { nombreLineaCarrito } from '../../carrito/lineas';
import { CampoTexto } from '../../componentes/formulario/CampoTexto';
import { CLASES_BOTON_PRINCIPAL } from '../../componentes/formulario/estilos';
import { TAMANO_ICONO } from '../../componentes/iconos';
import { MensajeError } from '../../componentes/MensajeError';
import { formatearFecha } from '../../utilidades/fechas';
import { RegistroDevolucion } from '../pedidos/RegistroDevolucion';

const PATRON_NUMERO = /^#?\s*(\d+)$/;
const MAXIMO_NUMERO = 2147483647;
const MENSAJE_NUMERO_INVALIDO = 'Escribe un número de pedido válido';

function leerNumero(texto: string): number | null {
  const coincidencia = PATRON_NUMERO.exec(texto.trim());
  if (!coincidencia) {
    return null;
  }
  const numero = Number(coincidencia[1]);
  return numero >= 1 && numero <= MAXIMO_NUMERO ? numero : null;
}

function describirDisponibles(disponible: number, vendida: number): string {
  return `Disponibles ${disponible} de ${vendida} vendidas`;
}

function LineasPedido({ pedido }: { pedido: PedidoParaDevolucion }) {
  return (
    <section
      aria-label={`Pedido #${pedido.numero}`}
      className="flex flex-col gap-3 rounded-lg border border-borde bg-superficie p-4"
    >
      <div className="flex flex-col gap-1">
        <h3 className="text-cuerpo-destacado font-semibold text-texto">Pedido #{pedido.numero}</h3>
        <p className="text-cuerpo text-texto">{pedido.cliente.nombre}</p>
        {pedido.fechaEntrega && (
          <p className="text-cuerpo-pequeno text-texto-suave">
            Entregado el {formatearFecha(pedido.fechaEntrega)}
          </p>
        )}
      </div>
      <ul aria-label="Líneas del pedido" className="flex flex-col divide-y divide-borde">
        {pedido.lineas.map(function (linea) {
          const nombre = nombreLineaCarrito(linea);
          return (
            <li
              key={linea.pedidoDetalleId}
              aria-label={nombre}
              className="flex flex-col gap-2 py-3"
            >
              <div className="flex flex-col gap-1">
                <span className="font-medium text-texto">{nombre}</span>
                <span className="text-cuerpo-pequeno text-texto-suave">
                  {linea.codigoVariante
                    ? `${linea.codigo} · ${linea.codigoVariante}`
                    : linea.codigo}
                </span>
                <span className="text-cuerpo-pequeno text-texto-suave">
                  {describirDisponibles(linea.cantidadDisponible, linea.cantidadVendida)}
                </span>
              </div>
              <RegistroDevolucion
                numeroPedido={pedido.numero}
                linea={{
                  pedidoDetalleId: linea.pedidoDetalleId,
                  nombre: linea.nombre,
                  variante: linea.variante,
                  cantidad: linea.cantidadDisponible,
                }}
                ayuda={describirDisponibles(linea.cantidadDisponible, linea.cantidadVendida)}
              />
            </li>
          );
        })}
      </ul>
    </section>
  );
}

export function RegistrarDevolucionBandeja() {
  const [texto, asignarTexto] = useState('');
  const [error, asignarError] = useState('');
  const [numero, asignarNumero] = useState<number | null>(null);

  const consulta = useQuery({
    queryKey: clavesVentas.pedidoParaDevolucion(numero ?? 0),
    queryFn: function () {
      return obtenerPedidoParaDevolucion(numero as number);
    },
    enabled: numero !== null,
  });

  function buscar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const leido = leerNumero(texto);
    if (leido === null) {
      asignarError(MENSAJE_NUMERO_INVALIDO);
      return;
    }
    asignarError('');
    if (leido === numero) {
      void consulta.refetch();
      return;
    }
    asignarNumero(leido);
  }

  let resultado = null;
  if (numero !== null) {
    if (consulta.isPending) {
      resultado = (
        <p role="status" className="text-cuerpo-pequeno text-texto-suave">
          Buscando el pedido…
        </p>
      );
    } else if (consulta.isError) {
      resultado = (
        <MensajeError
          error={consulta.error}
          alReintentar={function () {
            void consulta.refetch();
          }}
        />
      );
    } else {
      resultado = <LineasPedido pedido={consulta.data} />;
    }
  }

  return (
    <section
      aria-label="Registrar devolución"
      className="flex flex-col gap-3 rounded-lg border border-borde bg-fondo p-4"
    >
      <form
        onSubmit={buscar}
        noValidate
        aria-label="Buscar pedido entregado"
        className="flex flex-col gap-2 sm:max-w-md"
      >
        <CampoTexto
          id="devolucion-numero-pedido"
          etiqueta="Número de pedido"
          inputMode="numeric"
          autoComplete="off"
          placeholder="Por ejemplo 15"
          error={error}
          value={texto}
          onChange={function (evento) {
            asignarTexto(evento.target.value);
          }}
        />
        <button type="submit" className={`${CLASES_BOTON_PRINCIPAL} self-start`}>
          <Search size={TAMANO_ICONO.control} aria-hidden="true" />
          Buscar pedido
        </button>
      </form>
      {resultado}
    </section>
  );
}
