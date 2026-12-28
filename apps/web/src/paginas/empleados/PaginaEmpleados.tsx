import { Heading } from '@astryxdesign/core/Heading';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import type { FiltroEmpleados } from '@almacenity/tipos';
import { EnlaceBoton } from '../../componentes/formulario/EnlaceBoton';
import { clavesEmpleados, listarEmpleados } from '../../api/empleados';
import { AvisoExito } from '../../componentes/AvisoExito';
import { EstadoVacio } from '../../componentes/EstadoVacio';
import { EtiquetaEstado } from '../../componentes/EtiquetaEstado';
import { MensajeError } from '../../componentes/MensajeError';
import { CLASES_CONTROL, CLASES_ETIQUETA } from '../../componentes/formulario/estilos';
import { nombreDelRol } from '../../sesion/etiquetasRol';
import { useAvisoNavegacion } from '../../utilidades/useAvisoNavegacion';
import { useFiltrosUrl } from '../../utilidades/useFiltrosUrl';

export function PaginaEmpleados() {
  const { busqueda, textoBusqueda, asignarTextoBusqueda } = useFiltrosUrl();
  const aviso = useAvisoNavegacion();

  const filtro: FiltroEmpleados = {};
  if (busqueda) {
    filtro.busqueda = busqueda;
  }

  const consulta = useQuery({
    queryKey: clavesEmpleados.lista(filtro),
    queryFn: function () {
      return listarEmpleados(filtro);
    },
    placeholderData: keepPreviousData,
  });

  let contenido;
  if (consulta.isPending) {
    contenido = (
      <p role="status" className="text-texto-suave">
        Cargando empleados…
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
  } else if (consulta.data.length === 0) {
    contenido = <EstadoVacio mensaje="No hay empleados que coincidan" />;
  } else {
    contenido = (
      <ul className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
        {consulta.data.map(function (empleado) {
          return (
            <li key={empleado.id}>
              <Link
                to={`/empleados/${empleado.id}`}
                className="flex h-full flex-col gap-1 rounded-lg border border-borde bg-superficie p-4 hover:border-borde-interactivo"
              >
                <span className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-texto">{empleado.nombre}</span>
                  <EtiquetaEstado activo={empleado.activo} />
                </span>
                <span className="text-cuerpo-pequeno text-texto-suave">
                  {empleado.telefono ?? empleado.correo ?? ''}
                </span>
                <span className="text-cuerpo-pequeno text-texto-suave">
                  {nombreDelRol(empleado)}
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Heading level={1}>Empleados</Heading>
        <EnlaceBoton to="/empleados/nuevo" variante="principal">
          Invitar empleado
        </EnlaceBoton>
      </div>
      {aviso && <AvisoExito mensaje={aviso} />}
      <p className="max-w-3xl text-cuerpo-pequeno text-texto-suave">
        Las invitaciones no aparecen aquí: la cuenta se muestra cuando la persona la activa. Sigue,
        reintenta o corrige tus solicitudes en «Solicitudes de invitación», en la página de invitar.
      </p>
      <div className="flex max-w-xl flex-col gap-1">
        <label htmlFor="busqueda-empleados" className={CLASES_ETIQUETA}>
          Buscar
        </label>
        <input
          id="busqueda-empleados"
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
