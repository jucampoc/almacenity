import { ArrowLeft } from 'lucide-react';
import { Heading } from '@astryxdesign/core/Heading';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { useParams } from 'react-router';
import type { SolicitudActualizarUsuario, UsuarioResumen } from '@almacenity/tipos';
import { EnlaceBoton } from '../../componentes/formulario/EnlaceBoton';
import { EnlaceTexto } from '../../componentes/formulario/EnlaceTexto';
import { Boton } from '../../componentes/formulario/Boton';
import { ErrorApi } from '../../api/cliente';
import { clavesRoles } from '../../api/roles';
import { actualizarUsuario, clavesUsuarios, obtenerUsuario } from '../../api/usuarios';
import { AvisoExito } from '../../componentes/AvisoExito';
import { MensajeError } from '../../componentes/MensajeError';
import { AccionesCuenta } from '../../componentes/cuentas/AccionesCuenta';
import { ConfirmacionDesactivacion } from '../../componentes/formulario/ConfirmacionDesactivacion';
import { CampoTexto } from '../../componentes/formulario/CampoTexto';
import { ErroresApi } from '../../componentes/formulario/ErroresApi';
import { CLASES_ETIQUETA } from '../../componentes/formulario/estilos';
import { nombreDelRol } from '../../sesion/etiquetasRol';
import { esDueno } from '../../sesion/permisos';
import { useSesion } from '../../sesion/useSesion';
import { calcularCambios } from '../../utilidades/cambios';
import { useDesactivacionConfirmada } from '../../utilidades/useDesactivacionConfirmada';
import { SelectorRol } from './SelectorRol';

const CLASES_DE_EMPLEADO = ['dueno', 'empleado'] as const;

interface PropiedadesFormulario {
  usuario: UsuarioResumen;
}

function FormularioDatos({ usuario }: PropiedadesFormulario) {
  const clienteConsultas = useQueryClient();
  const sesion = useSesion();
  const esPropio = sesion.usuario?.id === usuario.id;
  const esCliente = usuario.clase === 'cliente';
  const esDesarrollador = usuario.clase === 'desarrollador';
  const puedeAsignarRol = esDueno(sesion.usuario) && !esCliente && !esDesarrollador;
  const [base, asignarBase] = useState(usuario);
  const [nombre, asignarNombre] = useState(usuario.nombre);
  const [rolId, asignarRolId] = useState<number | null>(usuario.rolAsignado?.id ?? null);
  const desactivacion = useDesactivacionConfirmada(usuario.activo);

  const cambios: SolicitudActualizarUsuario = calcularCambios(
    {
      nombre: base.nombre,
      rolId: base.rolAsignado?.id ?? undefined,
      activo: base.activo,
    },
    {
      nombre,
      rolId: rolId ?? undefined,
      activo: desactivacion.activo,
    },
  );
  const hayCambios = Object.keys(cambios).length > 0;

  const mutacion = useMutation({
    mutationFn: function (solicitud: SolicitudActualizarUsuario) {
      return actualizarUsuario(usuario.id, solicitud);
    },
    onError: async function (error) {
      if (error instanceof ErrorApi && error.estado === 400) {
        await clienteConsultas.invalidateQueries({ queryKey: clavesRoles.lista });
      }
    },
    onSuccess: async function (actualizado) {
      asignarBase(actualizado);
      asignarNombre(actualizado.nombre);
      asignarRolId(actualizado.rolAsignado?.id ?? null);
      desactivacion.reiniciar(actualizado.activo);
      clienteConsultas.setQueryData(clavesUsuarios.detalle(usuario.id), actualizado);
      await clienteConsultas.invalidateQueries({ queryKey: clavesUsuarios.todas });
      await clienteConsultas.invalidateQueries({ queryKey: clavesRoles.lista });
      if (esPropio) {
        await sesion.refrescarSesion();
      }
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
      <Heading level={2} className="text-cuerpo-destacado font-semibold">
        Datos del usuario
      </Heading>
      <div className="flex flex-col gap-1">
        <span className={CLASES_ETIQUETA}>Correo de acceso</span>
        <span className="break-all text-texto">{usuario.correo ?? 'Sin correo'}</span>
        {usuario.nombreUsuario && (
          <span className="break-all text-texto">Nombre de usuario: {usuario.nombreUsuario}</span>
        )}
        <span className="text-cuerpo-pequeno text-texto-suave">
          {usuario.correoVerificado
            ? 'Verificado. Solo la persona puede cambiarlo desde su perfil.'
            : 'Sin verificar. Solo la persona puede cambiarlo desde su perfil.'}
        </span>
      </div>
      <div className="flex flex-col gap-1">
        <span className={CLASES_ETIQUETA}>Teléfono</span>
        <span className="text-texto">{usuario.telefono ?? 'Sin teléfono'}</span>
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
      {puedeAsignarRol ? (
        <SelectorRol
          valor={rolId}
          clases={CLASES_DE_EMPLEADO}
          deshabilitado={esPropio}
          alCambiar={function (rol) {
            asignarRolId(rol ? rol.id : null);
          }}
        />
      ) : (
        <div className="flex flex-col gap-1">
          <span className={CLASES_ETIQUETA}>Rol</span>
          <span className="text-texto">{nombreDelRol(base)}</span>
          <span className="text-cuerpo-pequeno text-texto-suave">
            {esCliente
              ? 'Un cliente no puede cambiar a un rol de empleado. Si lo necesitas, crea un usuario nuevo.'
              : esDesarrollador
                ? 'El rol desarrollador se asigna y se retira desde la plataforma.'
                : 'Solo el Administrador de la empresa puede cambiar el rol.'}
          </span>
        </div>
      )}
      <label className="flex items-center gap-2 text-texto">
        <input
          type="checkbox"
          disabled={esPropio}
          checked={desactivacion.activo}
          onChange={function (evento) {
            desactivacion.cambiarActivo(evento.target.checked);
          }}
          className="h-5 w-5 rounded-sm border-borde-interactivo"
        />
        Usuario activo
      </label>
      {esPropio && (
        <p className="text-cuerpo-pequeno text-texto-suave">
          No puedes cambiar tu propio rol ni desactivarte.
        </p>
      )}
      {desactivacion.confirmando && (
        <ConfirmacionDesactivacion
          mensaje={`${usuario.nombre} no podrá iniciar sesión y perderá el acceso de inmediato.`}
          deshabilitado={mutacion.isPending}
          alConfirmar={guardar}
          alCancelar={desactivacion.cancelarDesactivacion}
        />
      )}
      <ErroresApi error={mutacion.error} />
      {mutacion.isSuccess && !hayCambios && <AvisoExito mensaje="Cambios guardados" />}
      <div>
        <Boton
          type="submit"
          disabled={!hayCambios || desactivacion.confirmando || mutacion.isPending}
          variante="principal"
        >
          {mutacion.isPending ? 'Guardando…' : 'Guardar cambios'}
        </Boton>
      </div>
    </form>
  );
}

export function PaginaEditarUsuario() {
  const id = Number(useParams().id);
  const consulta = useQuery({
    queryKey: clavesUsuarios.detalle(id),
    queryFn: function () {
      return obtenerUsuario(id);
    },
  });

  let contenido;
  if (consulta.isPending) {
    contenido = (
      <p role="status" className="text-texto-suave">
        Cargando usuario…
      </p>
    );
  } else if (
    consulta.isError &&
    consulta.error instanceof ErrorApi &&
    consulta.error.estado === 404
  ) {
    contenido = (
      <div className="flex flex-col gap-3">
        <p className="text-texto">El usuario no existe.</p>
        <EnlaceTexto to="/usuarios" subrayado className="font-semibold">
          Volver a la lista de usuarios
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
    contenido = (
      <>
        <FormularioDatos key={consulta.data.id} usuario={consulta.data} />
        <AccionesCuenta usuario={consulta.data} alcance="usuarios" />
      </>
    );
  }

  return (
    <div className="flex max-w-xl flex-col gap-4">
      <div className="flex items-center justify-between gap-3">
        <Heading level={1}>{consulta.data ? consulta.data.nombre : 'Editar usuario'}</Heading>
        <EnlaceBoton to="/usuarios" variante="texto" icono={ArrowLeft}>
          Volver
        </EnlaceBoton>
      </div>
      {contenido}
    </div>
  );
}
