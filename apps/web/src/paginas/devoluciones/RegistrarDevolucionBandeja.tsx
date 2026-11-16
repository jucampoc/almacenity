import type { PedidoParaDevolucion } from '@almacenity/tipos';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { Search } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import {
  buscarPedidosParaDevolucion,
  clavesVentas,
  obtenerPedidoParaDevolucion,
} from '../../api/ventas';
import { nombreLineaCarrito } from '../../carrito/lineas';
import { CampoTexto } from '../../componentes/formulario/CampoTexto';
import {
  CLASES_BOTON_PRINCIPAL,
  CLASES_BOTON_SECUNDARIO,
} from '../../componentes/formulario/estilos';
import { TAMANO_ICONO } from '../../componentes/iconos';
import { MensajeError } from '../../componentes/MensajeError';
import { ESPERA_BUSQUEDA_MS } from '../../pedidos/lineasPedido';
import { formatearFecha } from '../../utilidades/fechas';
import { useValorDiferido } from '../../utilidades/useValorDiferido';
import { RegistroDevolucion } from '../pedidos/RegistroDevolucion';

const PATRON_NUMERO = /^#?\s*(\d+)$/;
const MAXIMO_NUMERO = 2147483647;
const MENSAJE_NUMERO_INVALIDO = 'Escribe un número de pedido válido';
const MENSAJE_CAMPO_VACIO = 'Escribe un número de pedido o el nombre del cliente';
const PATRON_LETRA = /\p{L}/u;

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

interface PropiedadesResultados {
  busqueda: string;
  alElegir: (numero: number) => void;
}

function ResultadosPedidos({ busqueda, alElegir }: PropiedadesResultados) {
  const consulta = useInfiniteQuery({
    queryKey: clavesVentas.pedidosParaDevolucion({ busqueda }),
    queryFn: function ({ pageParam }) {
      return buscarPedidosParaDevolucion({ busqueda, pagina: pageParam });
    },
    initialPageParam: 1,
    getNextPageParam: function (ultima) {
      return ultima.pagina < ultima.totalPaginas ? ultima.pagina + 1 : undefined;
    },
  });
  const pedidos = (consulta.data?.pages ?? []).flatMap(function (pagina) {
    return pagina.pedidos;
  });

  if (consulta.isPending) {
    return (
      <p role="status" className="text-cuerpo-pequeno text-texto-suave">
        Buscando pedidos…
      </p>
    );
  }
  if (consulta.isError && pedidos.length === 0) {
    return (
      <MensajeError
        error={consulta.error}
        alReintentar={function () {
          void consulta.refetch();
        }}
      />
    );
  }
  if (pedidos.length === 0) {
    return (
      <p className="text-cuerpo-pequeno text-texto-suave">
        Ningún pedido entregado coincide con ese cliente
      </p>
    );
  }
  return (
    <div className="flex flex-col gap-2">
      <ul aria-label="Pedidos encontrados" className="flex flex-col gap-2">
        {pedidos.map(function (pedido) {
          return (
            <li key={pedido.numero}>
              <button
                type="button"
                aria-label={`Elegir pedido #${pedido.numero} de ${pedido.cliente.nombre}`}
                onClick={function () {
                  alElegir(pedido.numero);
                }}
                className="flex min-h-12 w-full flex-col items-start gap-1 rounded-md border border-borde bg-superficie px-3 py-2 text-left hover:border-borde-interactivo"
              >
                <span className="font-semibold text-texto">Pedido #{pedido.numero}</span>
                <span className="break-words text-cuerpo-pequeno text-texto">
                  {pedido.cliente.nombre}
                </span>
                {pedido.fechaEntrega && (
                  <span className="text-cuerpo-pequeno text-texto-suave">
                    Entregado el {formatearFecha(pedido.fechaEntrega)}
                  </span>
                )}
              </button>
            </li>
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
            className={`${CLASES_BOTON_SECUNDARIO} self-start`}
          >
            {consulta.isFetchingNextPage ? 'Cargando…' : 'Cargar más pedidos'}
          </button>
        )
      )}
    </div>
  );
}

export function RegistrarDevolucionBandeja() {
  const [texto, asignarTexto] = useState('');
  const [error, asignarError] = useState('');
  const [numero, asignarNumero] = useState<number | null>(null);
  const busquedaCliente = PATRON_LETRA.test(texto) ? texto.trim() : '';
  const busquedaDiferida = useValorDiferido(busquedaCliente, ESPERA_BUSQUEDA_MS);

  const consulta = useQuery({
    queryKey: clavesVentas.pedidoParaDevolucion(numero ?? 0),
    queryFn: function () {
      return obtenerPedidoParaDevolucion(numero as number);
    },
    enabled: numero !== null,
  });

  function elegir(elegido: number) {
    asignarError('');
    if (elegido === numero) {
      void consulta.refetch();
      return;
    }
    asignarNumero(elegido);
  }

  function buscar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    if (busquedaCliente !== '') {
      return;
    }
    if (texto.trim() === '') {
      asignarError(MENSAJE_CAMPO_VACIO);
      return;
    }
    const leido = leerNumero(texto);
    if (leido === null) {
      asignarError(MENSAJE_NUMERO_INVALIDO);
      return;
    }
    elegir(leido);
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
  } else if (busquedaCliente !== '' && busquedaDiferida !== '') {
    resultado = <ResultadosPedidos busqueda={busquedaDiferida} alElegir={elegir} />;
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
          etiqueta="Número de pedido o cliente"
          autoComplete="off"
          maxLength={100}
          placeholder="Por ejemplo 15 o Tienda La Esquina"
          ayuda="Escribe el número y pulsa Buscar pedido, o parte del nombre del cliente"
          error={error}
          value={texto}
          onChange={function (evento) {
            asignarTexto(evento.target.value);
            asignarError('');
            asignarNumero(null);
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
