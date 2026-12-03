import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router';
import type { ClienteResumen, FiltroClientes } from '@almacenity/tipos';
import {
  clavesVentas,
  listarClientes,
  listarClientesInactivos,
  reactivarCliente,
} from '../../api/ventas';
import { AvisoExito } from '../../componentes/AvisoExito';
import { ControlesPaginacion } from '../../componentes/ControlesPaginacion';
import { EstadoVacio } from '../../componentes/EstadoVacio';
import { MensajeError } from '../../componentes/MensajeError';
import { ErroresApi } from '../../componentes/formulario/ErroresApi';
import {
  CLASES_BOTON_PRINCIPAL,
  CLASES_BOTON_SECUNDARIO,
  CLASES_CONTROL,
  CLASES_ETIQUETA,
} from '../../componentes/formulario/estilos';
import { DatosCliente } from '../../componentes/pedidos/DatosCliente';
import { useSesion } from '../../sesion/useSesion';
import { useAvisoNavegacion } from '../../utilidades/useAvisoNavegacion';
import { useFiltrosUrl } from '../../utilidades/useFiltrosUrl';

type Vista = 'activos' | 'inactivos';

const VISTAS: { id: Vista; etiqueta: string }[] = [
  { id: 'activos', etiqueta: 'Activos' },
  { id: 'inactivos', etiqueta: 'Inactivos' },
];

interface EstadoPagina {
  busqueda: string;
  vista: Vista;
  pagina: number;
}

interface PropiedadesTarjetaInactivo {
  cliente: ClienteResumen;
  puedeReactivar: boolean;
  pendiente: boolean;
  alReactivar: () => void;
}

function TarjetaInactivo({
  cliente,
  puedeReactivar,
  pendiente,
  alReactivar,
}: PropiedadesTarjetaInactivo) {
  if (!puedeReactivar) {
    return (
      <div className="flex h-full rounded-lg border border-borde bg-superficie p-4">
        <DatosCliente cliente={cliente} />
      </div>
    );
  }
  return (
    <div className="flex h-full flex-col gap-3 rounded-lg border border-borde bg-superficie p-4">
      <DatosCliente cliente={cliente} />
      <div className="mt-auto">
        <button
          type="button"
          onClick={alReactivar}
          disabled={pendiente}
          aria-label={`Reactivar a ${cliente.nombre}`}
          className={CLASES_BOTON_SECUNDARIO}
        >
          {pendiente ? 'Reactivando…' : 'Reactivar'}
        </button>
      </div>
    </div>
  );
}

export function PaginaClientes() {
  const clienteConsultas = useQueryClient();
  const { busqueda, textoBusqueda, asignarTextoBusqueda } = useFiltrosUrl();
  const avisoNavegacion = useAvisoNavegacion();
  const { usuario } = useSesion();
  const puedeReactivar = usuario?.clase === 'dueno';
  const [estado, asignarEstado] = useState<EstadoPagina>({
    busqueda,
    vista: 'activos',
    pagina: 1,
  });
  const vista = estado.vista;
  const pagina = estado.busqueda === busqueda ? estado.pagina : 1;

  const filtro: FiltroClientes = { pagina };
  if (busqueda) {
    filtro.busqueda = busqueda;
  }

  const consulta = useQuery({
    queryKey:
      vista === 'activos'
        ? clavesVentas.listaClientes(filtro)
        : clavesVentas.listaClientesInactivos(filtro),
    queryFn: function () {
      return vista === 'activos' ? listarClientes(filtro) : listarClientesInactivos(filtro);
    },
    placeholderData: keepPreviousData,
  });

  const reactivacion = useMutation({
    mutationFn: function (cliente: ClienteResumen) {
      return reactivarCliente(cliente.id);
    },
    onSuccess: async function () {
      await clienteConsultas.invalidateQueries({ queryKey: clavesVentas.clientes });
    },
  });

  function elegirVista(siguiente: Vista) {
    reactivacion.reset();
    asignarEstado({ busqueda, vista: siguiente, pagina: 1 });
  }

  let contenido;
  if (consulta.isPending) {
    contenido = (
      <p role="status" className="text-texto-suave">
        Cargando clientes…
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
  } else if (consulta.data.clientes.length === 0) {
    contenido = (
      <EstadoVacio
        mensaje={
          vista === 'activos'
            ? 'No hay clientes que coincidan'
            : 'No hay clientes inactivos que coincidan'
        }
      />
    );
  } else {
    contenido = (
      <>
        <ul className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
          {consulta.data.clientes.map(function (cliente) {
            return (
              <li key={cliente.id}>
                {vista === 'activos' ? (
                  <Link
                    to={`/clientes/${cliente.id}`}
                    className="flex h-full rounded-lg border border-borde bg-superficie p-4 hover:border-borde-interactivo"
                  >
                    <DatosCliente cliente={cliente} />
                  </Link>
                ) : (
                  <TarjetaInactivo
                    cliente={cliente}
                    puedeReactivar={puedeReactivar}
                    pendiente={reactivacion.isPending && reactivacion.variables?.id === cliente.id}
                    alReactivar={function () {
                      reactivacion.mutate(cliente);
                    }}
                  />
                )}
              </li>
            );
          })}
        </ul>
        {consulta.data.totalPaginas > 1 && (
          <ControlesPaginacion
            etiqueta="Páginas de clientes"
            pagina={pagina}
            total={consulta.data.totalPaginas}
            alCambiar={function (siguiente) {
              asignarEstado({ busqueda, vista, pagina: siguiente });
            }}
          />
        )}
      </>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-titulo font-bold text-texto">Clientes</h1>
        <Link to="/clientes/nuevo" className={CLASES_BOTON_PRINCIPAL}>
          Nuevo cliente
        </Link>
      </div>
      {avisoNavegacion && <AvisoExito mensaje={avisoNavegacion} />}
      <div
        role="tablist"
        aria-label="Estado de los clientes"
        className="flex gap-1 border-b border-borde"
      >
        {VISTAS.map(function (opcion) {
          const seleccionada = opcion.id === vista;
          return (
            <button
              key={opcion.id}
              id={`vista-${opcion.id}`}
              type="button"
              role="tab"
              aria-selected={seleccionada}
              aria-controls="panel-clientes"
              tabIndex={seleccionada ? 0 : -1}
              onClick={function () {
                elegirVista(opcion.id);
              }}
              className={
                seleccionada
                  ? '-mb-px border-b-2 border-primario px-3 py-3 text-cuerpo-pequeno font-semibold text-texto'
                  : 'px-3 py-3 text-cuerpo-pequeno text-texto-suave hover:text-texto'
              }
            >
              {opcion.etiqueta}
            </button>
          );
        })}
      </div>
      <div
        role="tabpanel"
        id="panel-clientes"
        aria-labelledby={`vista-${vista}`}
        className="flex flex-col gap-4"
      >
        <div className="flex max-w-xl flex-col gap-1">
          <label htmlFor="busqueda-clientes" className={CLASES_ETIQUETA}>
            Buscar
          </label>
          <input
            id="busqueda-clientes"
            type="search"
            placeholder="Nombre o teléfono"
            value={textoBusqueda}
            onChange={function (evento) {
              asignarTextoBusqueda(evento.target.value);
            }}
            className={CLASES_CONTROL}
          />
        </div>
        {vista === 'inactivos' && (
          <p className="max-w-2xl text-cuerpo-pequeno text-texto-suave">
            Un perfil inactivo conserva sus datos y su historial de pedidos. Mientras esté inactivo
            no se pueden hacer pedidos con él.
            {!puedeReactivar && ' Solo el Administrador de la empresa puede reactivarlo.'}
          </p>
        )}
        <ErroresApi error={reactivacion.error} />
        {reactivacion.isSuccess && reactivacion.variables && (
          <AvisoExito mensaje={`Cliente «${reactivacion.variables.nombre}» reactivado`} />
        )}
        {contenido}
      </div>
    </div>
  );
}
