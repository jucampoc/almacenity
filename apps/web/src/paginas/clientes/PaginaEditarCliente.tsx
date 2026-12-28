import { ArrowLeft } from 'lucide-react';
import { Heading } from '@astryxdesign/core/Heading';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useNavigate, useParams } from 'react-router';
import type { PerfilCliente, SolicitudActualizarCliente } from '@almacenity/tipos';
import { EnlaceBoton } from '../../componentes/formulario/EnlaceBoton';
import { EnlaceTexto } from '../../componentes/formulario/EnlaceTexto';
import { Boton } from '../../componentes/formulario/Boton';
import { ErrorApi } from '../../api/cliente';
import {
  actualizarCliente,
  clavesVentas,
  desactivarCliente,
  obtenerCliente,
} from '../../api/ventas';
import { MensajeError } from '../../componentes/MensajeError';
import { ConfirmacionDesactivacion } from '../../componentes/formulario/ConfirmacionDesactivacion';
import { ErroresApi } from '../../componentes/formulario/ErroresApi';
import { calcularCambios } from '../../utilidades/cambios';
import type { EstadoConAviso } from '../../utilidades/navegacion';
import { FormularioPerfilCliente, type DatosPerfilCliente } from './FormularioPerfilCliente';

interface PropiedadesDesactivacion {
  cliente: PerfilCliente;
}

function DesactivacionCliente({ cliente }: PropiedadesDesactivacion) {
  const clienteConsultas = useQueryClient();
  const navegar = useNavigate();
  const [confirmando, asignarConfirmando] = useState(false);
  const mutacion = useMutation({
    mutationFn: function () {
      return desactivarCliente(cliente.id);
    },
    onSuccess: async function () {
      clienteConsultas.removeQueries({ queryKey: clavesVentas.cliente(cliente.id) });
      await clienteConsultas.invalidateQueries({ queryKey: clavesVentas.clientes });
      const estado: EstadoConAviso = { aviso: `Cliente «${cliente.nombre}» desactivado` };
      navegar('/clientes', { state: estado });
    },
  });

  return (
    <section
      aria-labelledby="titulo-desactivar-cliente"
      className="flex flex-col gap-3 rounded-lg border border-borde bg-superficie p-4 md:p-6"
    >
      <Heading
        level={2}
        id="titulo-desactivar-cliente"
        className="text-cuerpo-destacado font-semibold"
      >
        Desactivar perfil
      </Heading>
      <p className="text-cuerpo-pequeno text-texto-suave">
        El perfil y su historial de pedidos se conservan y se puede reactivar desde la pestaña
        Inactivos. Mientras esté inactivo no se pueden hacer pedidos con él.
        {cliente.tieneCuenta &&
          ' Su cuenta de acceso sigue funcionando: desactivar el perfil no la desactiva.'}
      </p>
      {confirmando ? (
        <ConfirmacionDesactivacion
          mensaje={`¿Desactivar el perfil de ${cliente.nombre}?`}
          deshabilitado={mutacion.isPending}
          alConfirmar={function () {
            mutacion.mutate();
          }}
          alCancelar={function () {
            asignarConfirmando(false);
            mutacion.reset();
          }}
        />
      ) : (
        <div>
          <Boton
            onClick={function () {
              asignarConfirmando(true);
            }}
            variante="peligro"
          >
            Desactivar perfil
          </Boton>
        </div>
      )}
      <ErroresApi error={mutacion.error} />
    </section>
  );
}

interface PropiedadesEdicion {
  cliente: PerfilCliente;
}

function EdicionCliente({ cliente }: PropiedadesEdicion) {
  const clienteConsultas = useQueryClient();
  const base: DatosPerfilCliente = {
    nombre: cliente.nombre,
    telefono: cliente.telefono ?? '',
    direccion: cliente.direccion,
    correoContacto: cliente.correoContacto,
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
        key={`${cliente.nombre}|${cliente.telefono}|${cliente.direccion}|${cliente.correoContacto}`}
        inicial={base}
        correoVerificado={cliente.correoContactoVerificado}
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
      <DesactivacionCliente cliente={cliente} />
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
        <EnlaceTexto to="/clientes" subrayado className="font-semibold">
          Volver a la lista de clientes
        </EnlaceTexto>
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
        <Heading level={1}>{consulta.data ? consulta.data.nombre : 'Editar cliente'}</Heading>
        <EnlaceBoton to="/clientes" variante="texto" icono={ArrowLeft}>
          Volver
        </EnlaceBoton>
      </div>
      {contenido}
    </div>
  );
}
