import type { ClienteFiltroPedidos } from '@almacenity/tipos';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowRight } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { ErrorApi } from '../../api/cliente';
import { buscarClientesPedidos, clavesVentas, obtenerClientePedido } from '../../api/ventas';
import { ErroresApi } from '../../componentes/formulario/ErroresApi';
import {
  CLASES_BOTON_SECUNDARIO,
  CLASES_CONTROL,
  CLASES_ETIQUETA,
} from '../../componentes/formulario/estilos';
import { TAMANO_ICONO } from '../../componentes/iconos';
import { ESPERA_BUSQUEDA_MS } from '../../pedidos/lineasPedido';
import { useValorDiferido } from '../../utilidades/useValorDiferido';

const ESTADO_NO_ENCONTRADO = 404;
const PATRON_NUMERO = /^#?\s*(\d+)$/;
const MAXIMO_NUMERO = 2147483647;
const ID_CLIENTE_ACTIVO = 'cliente-activo-pedidos';
const CLASES_OPCION =
  'flex min-h-12 w-full items-center gap-2 rounded-sm border border-borde bg-superficie px-3 py-2 text-left break-words text-texto hover:border-borde-interactivo';

function leerNumeroPedido(texto: string): number | null {
  const coincidencia = PATRON_NUMERO.exec(texto);
  if (!coincidencia) {
    return null;
  }
  const numero = Number(coincidencia[1]);
  return numero >= 1 && numero <= MAXIMO_NUMERO ? numero : null;
}

interface PropiedadesResultados {
  busqueda: string;
  alElegir: (cliente: ClienteFiltroPedidos) => void;
}

function ResultadosClientes({ busqueda: diferida, alElegir }: PropiedadesResultados) {
  const consulta = useQuery({
    queryKey: clavesVentas.clientesPedidos({ busqueda: diferida }),
    queryFn: function () {
      return buscarClientesPedidos({ busqueda: diferida });
    },
    enabled: diferida !== '',
  });

  if (diferida === '') {
    return null;
  }
  if (consulta.isPending) {
    return (
      <p role="status" className="text-cuerpo-pequeno text-texto-suave">
        Buscando…
      </p>
    );
  }
  if (consulta.isError) {
    return (
      <div className="flex flex-col items-start gap-2">
        <ErroresApi error={consulta.error} />
        <button
          type="button"
          onClick={function () {
            void consulta.refetch();
          }}
          className={CLASES_BOTON_SECUNDARIO}
        >
          Reintentar
        </button>
      </div>
    );
  }
  if (consulta.data.length === 0) {
    return <p className="text-cuerpo-pequeno text-texto-suave">Ningún cliente coincide</p>;
  }
  return (
    <ul aria-label="Clientes encontrados" className="flex flex-col gap-1">
      {consulta.data.map(function (cliente) {
        return (
          <li key={cliente.id}>
            <button
              type="button"
              onClick={function () {
                alElegir(cliente);
              }}
              className={CLASES_OPCION}
            >
              {cliente.nombre}
            </button>
          </li>
        );
      })}
    </ul>
  );
}

interface PropiedadesSelectorClientePedido {
  clienteId: number | undefined;
  alCambiar: (clienteId: number | undefined) => void;
  alIrAPedido: (numero: number) => void;
  permiteClientes?: boolean;
}

export function SelectorClientePedido({
  clienteId,
  alCambiar,
  alIrAPedido,
  permiteClientes = true,
}: PropiedadesSelectorClientePedido) {
  const clienteConsultas = useQueryClient();
  const [texto, asignarTexto] = useState<string | null>(null);
  const [clienteAnterior, asignarClienteAnterior] = useState(clienteId);
  if (clienteAnterior !== clienteId) {
    asignarClienteAnterior(clienteId);
    asignarTexto(null);
  }

  const consultaCliente = useQuery({
    queryKey: clavesVentas.clientePedido(clienteId ?? 0),
    queryFn: function () {
      return obtenerClientePedido(clienteId as number);
    },
    enabled: clienteId !== undefined,
    staleTime: Infinity,
  });
  const conCliente = clienteId !== undefined;
  const noExiste =
    conCliente &&
    consultaCliente.error instanceof ErrorApi &&
    consultaCliente.error.estado === ESTADO_NO_ENCONTRADO;
  const errorCliente = conCliente && consultaCliente.isError && !noExiste;

  useEffect(
    function () {
      if (noExiste) {
        alCambiar(undefined);
      }
    },
    [noExiste, alCambiar],
  );

  const recortado = texto === null ? '' : texto.trim();
  const esNumero = PATRON_NUMERO.test(recortado);
  const numeroPedido = esNumero ? leerNumeroPedido(recortado) : null;
  const busquedaCliente = permiteClientes && !esNumero ? recortado : '';
  const busquedaDiferida = useValorDiferido(busquedaCliente, ESPERA_BUSQUEDA_MS);
  const valor = texto ?? (conCliente ? (consultaCliente.data?.nombre ?? '') : '');

  function cambiarTexto(nuevo: string) {
    asignarTexto(nuevo);
    if (nuevo.trim() === '' && conCliente) {
      alCambiar(undefined);
    }
  }

  function elegirCliente(cliente: ClienteFiltroPedidos) {
    clienteConsultas.setQueryData(clavesVentas.clientePedido(cliente.id), cliente);
    asignarTexto(null);
    alCambiar(cliente.id);
  }

  function confirmar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    if (numeroPedido !== null) {
      alIrAPedido(numeroPedido);
    }
  }

  let estadoCliente = null;
  if (conCliente && texto === null) {
    if (errorCliente) {
      estadoCliente = (
        <span role="alert" className="text-cuerpo-pequeno text-error-texto">
          No se pudo cargar el nombre del cliente
        </span>
      );
    } else if (!consultaCliente.data) {
      estadoCliente = (
        <span role="status" className="text-cuerpo-pequeno text-texto-suave">
          Cargando cliente…
        </span>
      );
    }
  }
  const editandoConCliente = conCliente && texto !== null;
  if (editandoConCliente) {
    estadoCliente = (
      <span id={ID_CLIENTE_ACTIVO} className="text-cuerpo-pequeno text-texto">
        Sigue filtrando por{' '}
        <strong className="font-semibold">
          {consultaCliente.data?.nombre ?? 'el cliente seleccionado'}
        </strong>
      </span>
    );
  }

  return (
    <form role="search" onSubmit={confirmar} noValidate className="flex flex-col gap-2 sm:max-w-md">
      <div className="flex flex-col gap-1">
        <label htmlFor="buscar-cliente-pedido" className={CLASES_ETIQUETA}>
          {permiteClientes ? 'Buscar cliente o pedido' : 'Ir al pedido #'}
        </label>
        <input
          id="buscar-cliente-pedido"
          type="text"
          autoComplete="off"
          maxLength={100}
          placeholder={permiteClientes ? 'Nombre del cliente o número de pedido' : 'Número'}
          value={valor}
          aria-describedby={editandoConCliente ? ID_CLIENTE_ACTIVO : undefined}
          onChange={function (evento) {
            cambiarTexto(evento.target.value);
          }}
          className={CLASES_CONTROL}
        />
      </div>
      {(estadoCliente || conCliente) && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          {estadoCliente}
          <div className="ml-auto flex flex-wrap gap-2">
            {errorCliente && texto === null && (
              <button
                type="button"
                onClick={function () {
                  void consultaCliente.refetch();
                }}
                className={CLASES_BOTON_SECUNDARIO}
              >
                Reintentar
              </button>
            )}
            {conCliente && (
              <button
                type="button"
                onClick={function () {
                  asignarTexto(null);
                  alCambiar(undefined);
                }}
                className={CLASES_BOTON_SECUNDARIO}
              >
                Quitar cliente
              </button>
            )}
          </div>
        </div>
      )}
      {numeroPedido !== null && (
        <button type="submit" className={CLASES_OPCION}>
          <ArrowRight size={TAMANO_ICONO.control} aria-hidden="true" />
          Ir al pedido #{numeroPedido}
        </button>
      )}
      {busquedaCliente !== '' && (
        <ResultadosClientes busqueda={busquedaDiferida} alElegir={elegirCliente} />
      )}
      {!permiteClientes && recortado !== '' && !esNumero && (
        <p className="text-cuerpo-pequeno text-texto-suave">Escribe un número de pedido</p>
      )}
    </form>
  );
}
