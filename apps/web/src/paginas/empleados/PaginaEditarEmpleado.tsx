import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router';
import type { SolicitudActualizarEmpleado, UsuarioResumen } from '@almacenity/tipos';
import { ErrorApi } from '../../api/cliente';
import { actualizarEmpleado, clavesEmpleados, obtenerEmpleado } from '../../api/empleados';
import { AvisoExito } from '../../componentes/AvisoExito';
import { MensajeError } from '../../componentes/MensajeError';
import { AccionesCuenta } from '../../componentes/cuentas/AccionesCuenta';
import { ConfirmacionDesactivacion } from '../../componentes/formulario/ConfirmacionDesactivacion';
import { CampoTexto } from '../../componentes/formulario/CampoTexto';
import { ErroresApi } from '../../componentes/formulario/ErroresApi';
import { CLASES_BOTON_PRINCIPAL, CLASES_ETIQUETA } from '../../componentes/formulario/estilos';
import { nombreDelRol } from '../../sesion/etiquetasRol';
import { calcularCambios } from '../../utilidades/cambios';
import { useDesactivacionConfirmada } from '../../utilidades/useDesactivacionConfirmada';

interface PropiedadesFormulario {
  empleado: UsuarioResumen;
}

function FormularioEmpleado({ empleado }: PropiedadesFormulario) {
  const clienteConsultas = useQueryClient();
  const [base, asignarBase] = useState(empleado);
  const [nombre, asignarNombre] = useState(empleado.nombre);
  const desactivacion = useDesactivacionConfirmada(empleado.activo);

  const cambios: SolicitudActualizarEmpleado = calcularCambios(
    { nombre: base.nombre, activo: base.activo },
    { nombre, activo: desactivacion.activo },
  );
  const hayCambios = Object.keys(cambios).length > 0;

  const mutacion = useMutation({
    mutationFn: function (solicitud: SolicitudActualizarEmpleado) {
      return actualizarEmpleado(empleado.id, solicitud);
    },
    onSuccess: async function (actualizado) {
      asignarBase(actualizado);
      asignarNombre(actualizado.nombre);
      desactivacion.reiniciar(actualizado.activo);
      clienteConsultas.setQueryData(clavesEmpleados.detalle(empleado.id), actualizado);
      await clienteConsultas.invalidateQueries({ queryKey: clavesEmpleados.todas });
    },
  });

  function guardar() {
    mutacion.mutate(cambios);
  }

  function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    guardar();
  }

  return (
    <form
      onSubmit={enviar}
      className="flex flex-col gap-4 rounded-lg bg-superficie p-4 border border-borde md:p-6"
    >
      <h2 className="text-cuerpo-destacado font-semibold text-texto">Datos del empleado</h2>
      <div className="flex flex-col gap-1">
        <span className={CLASES_ETIQUETA}>Correo de acceso</span>
        <span className="break-all text-texto">{empleado.correo ?? 'Sin correo'}</span>
      </div>
      <div className="flex flex-col gap-1">
        <span className={CLASES_ETIQUETA}>Teléfono</span>
        <span className="text-texto">{empleado.telefono ?? 'Sin teléfono'}</span>
      </div>
      <CampoTexto
        id="nombre"
        etiqueta="Nombre"
        required
        maxLength={100}
        value={nombre}
        onChange={function (evento) {
          asignarNombre(evento.target.value);
        }}
      />
      <div className="flex flex-col gap-1">
        <span className={CLASES_ETIQUETA}>Rol</span>
        <span className="text-texto">{nombreDelRol(base)}</span>
        <span className="text-cuerpo-pequeno text-texto-suave">
          Solo el Administrador de la empresa puede cambiar el rol.
        </span>
      </div>
      <label className="flex items-center gap-2 text-texto">
        <input
          type="checkbox"
          disabled={base.pendienteActivacion}
          checked={desactivacion.activo}
          onChange={function (evento) {
            desactivacion.cambiarActivo(evento.target.checked);
          }}
          className="h-5 w-5 rounded-sm border-borde-interactivo"
        />
        Cuenta activa
      </label>
      {base.pendienteActivacion && (
        <p className="text-cuerpo-pequeno text-texto-suave">
          La cuenta se activa cuando la persona acepta la invitación.
        </p>
      )}
      {desactivacion.confirmando && (
        <ConfirmacionDesactivacion
          mensaje={`${empleado.nombre} no podrá iniciar sesión y perderá el acceso de inmediato.`}
          deshabilitado={mutacion.isPending}
          alConfirmar={guardar}
          alCancelar={desactivacion.cancelarDesactivacion}
        />
      )}
      <ErroresApi error={mutacion.error} />
      {mutacion.isSuccess && !hayCambios && <AvisoExito mensaje="Cambios guardados" />}
      <div>
        <button
          type="submit"
          disabled={!hayCambios || desactivacion.confirmando || mutacion.isPending}
          className={CLASES_BOTON_PRINCIPAL}
        >
          {mutacion.isPending ? 'Guardando…' : 'Guardar cambios'}
        </button>
      </div>
    </form>
  );
}

export function PaginaEditarEmpleado() {
  const id = Number(useParams().id);
  const consulta = useQuery({
    queryKey: clavesEmpleados.detalle(id),
    queryFn: function () {
      return obtenerEmpleado(id);
    },
  });

  let contenido;
  if (consulta.isPending) {
    contenido = (
      <p role="status" className="text-texto-suave">
        Cargando empleado…
      </p>
    );
  } else if (
    consulta.isError &&
    consulta.error instanceof ErrorApi &&
    consulta.error.estado === 404
  ) {
    contenido = (
      <div className="flex flex-col gap-3">
        <p className="text-texto">El empleado no existe.</p>
        <Link to="/empleados" className="font-semibold text-texto-primario underline">
          Volver a la lista de empleados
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
    contenido = (
      <>
        <FormularioEmpleado key={consulta.data.id} empleado={consulta.data} />
        <AccionesCuenta
          usuario={consulta.data}
          alcance="empleados"
          alActualizar={async function () {
            await consulta.refetch();
          }}
        />
      </>
    );
  }

  return (
    <div className="flex max-w-xl flex-col gap-4">
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-titulo font-bold text-texto">
          {consulta.data ? consulta.data.nombre : 'Editar empleado'}
        </h1>
        <Link to="/empleados" className="text-cuerpo-pequeno font-medium text-texto underline">
          Volver
        </Link>
      </div>
      {contenido}
    </div>
  );
}
