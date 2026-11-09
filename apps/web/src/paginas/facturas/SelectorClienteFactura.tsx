import type { ClienteFiltroFacturas } from '@almacenity/tipos';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { ErrorApi } from '../../api/cliente';
import { buscarClientesFacturas, clavesVentas, obtenerClienteFactura } from '../../api/ventas';
import { ErroresApi } from '../../componentes/formulario/ErroresApi';
import {
  CLASES_BOTON_SECUNDARIO,
  CLASES_CONTROL,
  CLASES_ETIQUETA,
} from '../../componentes/formulario/estilos';
import { ESPERA_BUSQUEDA_MS } from '../../pedidos/lineasPedido';
import { useValorDiferido } from '../../utilidades/useValorDiferido';

const ESTADO_NO_ENCONTRADO = 404;

interface PropiedadesClienteElegido {
  clienteId: number;
  alCambiar: (clienteId: number | undefined) => void;
}

function ClienteElegido({ clienteId, alCambiar }: PropiedadesClienteElegido) {
  const consulta = useQuery({
    queryKey: clavesVentas.clienteFactura(clienteId),
    queryFn: function () {
      return obtenerClienteFactura(clienteId);
    },
    staleTime: Infinity,
  });
  const noExiste =
    consulta.error instanceof ErrorApi && consulta.error.estado === ESTADO_NO_ENCONTRADO;

  useEffect(
    function () {
      if (noExiste) {
        alCambiar(undefined);
      }
    },
    [noExiste, alCambiar],
  );

  let nombre;
  if (consulta.data) {
    nombre = <span className="min-w-0 break-words text-texto">{consulta.data.nombre}</span>;
  } else if (consulta.isError && !noExiste) {
    nombre = (
      <span role="alert" className="min-w-0 text-cuerpo-pequeno text-error-texto">
        No se pudo cargar el nombre del cliente
      </span>
    );
  } else {
    nombre = (
      <span role="status" className="min-w-0 text-cuerpo-pequeno text-texto-suave">
        Cargando cliente…
      </span>
    );
  }

  return (
    <div className="flex flex-col gap-1">
      <span className={CLASES_ETIQUETA}>Cliente</span>
      <div className="flex flex-wrap items-center justify-between gap-3">
        {nombre}
        <div className="flex flex-wrap gap-2">
          {consulta.isError && !noExiste && (
            <button
              type="button"
              onClick={function () {
                void consulta.refetch();
              }}
              className={CLASES_BOTON_SECUNDARIO}
            >
              Reintentar
            </button>
          )}
          <button
            type="button"
            onClick={function () {
              alCambiar(undefined);
            }}
            className={CLASES_BOTON_SECUNDARIO}
          >
            Quitar cliente
          </button>
        </div>
      </div>
    </div>
  );
}

interface PropiedadesBuscador {
  alElegir: (cliente: ClienteFiltroFacturas) => void;
}

function BuscadorCliente({ alElegir }: PropiedadesBuscador) {
  const [texto, asignarTexto] = useState('');
  const busqueda = useValorDiferido(texto.trim(), ESPERA_BUSQUEDA_MS);
  const consulta = useQuery({
    queryKey: clavesVentas.clientesFacturas({ busqueda }),
    queryFn: function () {
      return buscarClientesFacturas({ busqueda });
    },
    enabled: busqueda !== '',
  });

  let resultados = null;
  if (busqueda !== '') {
    if (consulta.isPending) {
      resultados = (
        <p role="status" className="text-cuerpo-pequeno text-texto-suave">
          Buscando…
        </p>
      );
    } else if (consulta.isError) {
      resultados = (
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
    } else if (consulta.data.length === 0) {
      resultados = <p className="text-cuerpo-pequeno text-texto-suave">Ningún cliente coincide</p>;
    } else {
      resultados = (
        <ul aria-label="Clientes encontrados" className="flex flex-col gap-1">
          {consulta.data.map(function (cliente) {
            return (
              <li key={cliente.id}>
                <button
                  type="button"
                  onClick={function () {
                    alElegir(cliente);
                  }}
                  className="min-h-12 w-full rounded-sm border border-borde bg-superficie px-3 py-2 text-left break-words text-texto hover:border-borde-interactivo"
                >
                  {cliente.nombre}
                </button>
              </li>
            );
          })}
        </ul>
      );
    }
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-col gap-1">
        <label htmlFor="facturas-cliente" className={CLASES_ETIQUETA}>
          Cliente
        </label>
        <input
          id="facturas-cliente"
          type="text"
          autoComplete="off"
          maxLength={100}
          placeholder="Buscar por nombre"
          value={texto}
          onChange={function (evento) {
            asignarTexto(evento.target.value);
          }}
          className={CLASES_CONTROL}
        />
      </div>
      {resultados}
    </div>
  );
}

interface PropiedadesSelectorClienteFactura {
  clienteId: number | undefined;
  alCambiar: (clienteId: number | undefined) => void;
}

export function SelectorClienteFactura({
  clienteId,
  alCambiar,
}: PropiedadesSelectorClienteFactura) {
  const clienteConsultas = useQueryClient();

  if (clienteId !== undefined) {
    return <ClienteElegido clienteId={clienteId} alCambiar={alCambiar} />;
  }
  return (
    <BuscadorCliente
      alElegir={function (cliente) {
        clienteConsultas.setQueryData(clavesVentas.clienteFactura(cliente.id), cliente);
        alCambiar(cliente.id);
      }}
    />
  );
}
