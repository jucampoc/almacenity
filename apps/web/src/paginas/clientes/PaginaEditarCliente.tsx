import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useParams } from 'react-router';
import type { ClienteResumen, SolicitudActualizarCliente } from '@almacenity/tipos';
import { ErrorApi } from '../../api/cliente';
import { actualizarCliente, clavesVentas, obtenerCliente } from '../../api/ventas';
import { MensajeError } from '../../componentes/MensajeError';
import { calcularCambios } from '../../utilidades/cambios';
import { FormularioPerfilCliente, type DatosPerfilCliente } from './FormularioPerfilCliente';

interface PropiedadesEdicion {
  cliente: ClienteResumen;
}

function EdicionCliente({ cliente }: PropiedadesEdicion) {
  const clienteConsultas = useQueryClient();
  const base: DatosPerfilCliente = {
    nombre: cliente.nombre,
    telefono: cliente.telefono,
    direccion: cliente.direccion,
  };
  const mutacion = useMutation({
    mutationFn: function (solicitud: SolicitudActualizarCliente) {
      return actualizarCliente(cliente.id, solicitud);
    },
    onSuccess: async function (actualizado) {
      clienteConsultas.setQueryData(clavesVentas.cliente(cliente.id), actualizado);
      await clienteConsultas.invalidateQueries({ queryKey: clavesVentas.clientes });
    },
  });

  return (
    <>
      <FormularioPerfilCliente
        key={`${cliente.nombre}|${cliente.telefono}|${cliente.direccion}`}
        inicial={base}
        titulo="Perfil del cliente"
        textoBoton="Guardar cambios"
        pendiente={mutacion.isPending}
        error={mutacion.error}
        exito={mutacion.isSuccess ? 'Cambios guardados' : null}
        deshabilitarSinCambios
        alEnviar={function (datos) {
          mutacion.mutate(calcularCambios(base, datos));
        }}
      />
      {cliente.tieneCuenta && (
        <p className="text-cuerpo-pequeno text-texto-suave">
          Este cliente tiene cuenta. Los cambios solo afectan su perfil: no cambian su cuenta ni sus
          datos de acceso.
        </p>
      )}
    </>
  );
}

export function PaginaEditarCliente() {
  const id = Number(useParams().id);
  const consulta = useQuery({
    queryKey: clavesVentas.cliente(id),
    queryFn: function () {
      return obtenerCliente(id);
    },
  });

  let contenido;
  if (consulta.isPending) {
    contenido = (
      <p role="status" className="text-texto-suave">
        Cargando cliente…
      </p>
    );
  } else if (
    consulta.isError &&
    consulta.error instanceof ErrorApi &&
    consulta.error.estado === 404
  ) {
    contenido = (
      <div className="flex flex-col gap-3">
        <p className="text-texto">El cliente no existe.</p>
        <Link to="/clientes" className="font-semibold text-texto-primario underline">
          Volver a la lista de clientes
        </Link>
      </div>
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
    contenido = <EdicionCliente cliente={consulta.data} />;
  }

  return (
    <div className="flex max-w-xl flex-col gap-4">
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-titulo font-bold text-texto">
          {consulta.data ? consulta.data.nombre : 'Editar cliente'}
        </h1>
        <Link to="/clientes" className="text-cuerpo-pequeno font-medium text-texto underline">
          Volver
        </Link>
      </div>
      {contenido}
    </div>
  );
}
