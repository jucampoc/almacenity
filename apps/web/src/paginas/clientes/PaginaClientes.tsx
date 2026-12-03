import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router';
import type { FiltroClientes } from '@almacenity/tipos';
import { clavesVentas, listarClientes } from '../../api/ventas';
import { AvisoExito } from '../../componentes/AvisoExito';
import { ControlesPaginacion } from '../../componentes/ControlesPaginacion';
import { EstadoVacio } from '../../componentes/EstadoVacio';
import { MensajeError } from '../../componentes/MensajeError';
import {
  CLASES_BOTON_PRINCIPAL,
  CLASES_CONTROL,
  CLASES_ETIQUETA,
} from '../../componentes/formulario/estilos';
import { DatosCliente } from '../../componentes/pedidos/DatosCliente';
import { useAvisoNavegacion } from '../../utilidades/useAvisoNavegacion';
import { useFiltrosUrl } from '../../utilidades/useFiltrosUrl';

interface EstadoPagina {
  busqueda: string;
  pagina: number;
}

export function PaginaClientes() {
  const { busqueda, textoBusqueda, asignarTextoBusqueda } = useFiltrosUrl();
  const aviso = useAvisoNavegacion();
  const [estado, asignarEstado] = useState<EstadoPagina>({ busqueda, pagina: 1 });
  const pagina = estado.busqueda === busqueda ? estado.pagina : 1;

  const filtro: FiltroClientes = { pagina };
  if (busqueda) {
    filtro.busqueda = busqueda;
  }

  const consulta = useQuery({
    queryKey: clavesVentas.listaClientes(filtro),
    queryFn: function () {
      return listarClientes(filtro);
    },
    placeholderData: keepPreviousData,
  });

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
    contenido = <EstadoVacio mensaje="No hay clientes que coincidan" />;
  } else {
    contenido = (
      <>
        <ul className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
          {consulta.data.clientes.map(function (cliente) {
            return (
              <li key={cliente.id}>
                <Link
                  to={`/clientes/${cliente.id}`}
                  className="flex h-full rounded-lg border border-borde bg-superficie p-4 hover:border-borde-interactivo"
                >
                  <DatosCliente cliente={cliente} />
                </Link>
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
              asignarEstado({ busqueda, pagina: siguiente });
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
      {aviso && <AvisoExito mensaje={aviso} />}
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
      {contenido}
    </div>
  );
}
