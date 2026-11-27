import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router';
import type { SolicitudActualizarUsuario, UsuarioResumen } from '@almacenity/tipos';
import { ErrorApi } from '../../api/cliente';
import { clavesRoles } from '../../api/roles';
import {
  actualizarUsuario,
  clavesUsuarios,
  obtenerUsuario,
  restablecerContrasena,
} from '../../api/usuarios';
import { AvisoExito } from '../../componentes/AvisoExito';
import { MensajeError } from '../../componentes/MensajeError';
import { ConfirmacionDesactivacion } from '../../componentes/formulario/ConfirmacionDesactivacion';
import { CampoTexto } from '../../componentes/formulario/CampoTexto';
import { ErroresApi } from '../../componentes/formulario/ErroresApi';
import { CLASES_BOTON_PRINCIPAL, CLASES_ETIQUETA } from '../../componentes/formulario/estilos';
import { ETIQUETAS_ROL } from '../../sesion/etiquetasRol';
import { esDueno } from '../../sesion/permisos';
import { useSesion } from '../../sesion/useSesion';
import { calcularCambios } from '../../utilidades/cambios';
import { useDesactivacionConfirmada } from '../../utilidades/useDesactivacionConfirmada';
import { SelectorRol } from './SelectorRol';

const CLASES_DE_EMPLEADO = ['dueno', 'empleado'] as const;

function nombreDelRol(usuario: UsuarioResumen): string {
  return usuario.rolAsignado?.nombre ?? ETIQUETAS_ROL[usuario.rol];
}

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
  const [correo, asignarCorreo] = useState(usuario.correo ?? '');
  const [rolId, asignarRolId] = useState<number | null>(usuario.rolAsignado?.id ?? null);
  const desactivacion = useDesactivacionConfirmada(usuario.activo);

  const cambios: SolicitudActualizarUsuario = calcularCambios(
    {
      nombre: base.nombre,
      correo: base.correo,
      rolId: base.rolAsignado?.id ?? undefined,
      activo: base.activo,
    },
    {
      nombre,
      correo: correo.trim() === '' ? null : correo.trim(),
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
      asignarCorreo(actualizado.correo ?? '');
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
      <h2 className="text-cuerpo-destacado font-semibold text-texto">Datos del usuario</h2>
      <div className="flex flex-col gap-1">
        <span className={CLASES_ETIQUETA}>Teléfono</span>
        <span className="text-texto">{usuario.telefono}</span>
        <span className="text-cuerpo-pequeno text-texto-suave">
          El teléfono no se puede cambiar.
        </span>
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
      <CampoTexto
        id="correo"
        etiqueta="Correo (opcional)"
        type="email"
        maxLength={150}
        ayuda="Déjalo vacío para quitar el correo."
        value={correo}
        onChange={function (evento) {
          asignarCorreo(evento.target.value);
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
                : 'Solo el dueño de la empresa puede cambiar el rol.'}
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

interface PropiedadesFormularioContrasena {
  id: number;
}

function FormularioContrasena({ id }: PropiedadesFormularioContrasena) {
  const [contrasena, asignarContrasena] = useState('');

  const mutacion = useMutation({
    mutationFn: function (nueva: string) {
      return restablecerContrasena(id, { contrasena: nueva });
    },
    onSuccess: function () {
      asignarContrasena('');
    },
  });

  function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    mutacion.mutate(contrasena);
  }

  return (
    <form
      onSubmit={enviar}
      className="flex flex-col gap-4 rounded-lg bg-superficie p-4 border border-borde md:p-6"
    >
      <h2 className="text-cuerpo-destacado font-semibold text-texto">Restablecer contraseña</h2>
      <CampoTexto
        id="nueva-contrasena"
        etiqueta="Nueva contraseña"
        type="password"
        autoComplete="new-password"
        required
        minLength={8}
        maxLength={72}
        ayuda="Entre 8 y 72 caracteres. Compártela con el usuario por un medio seguro."
        value={contrasena}
        onChange={function (evento) {
          asignarContrasena(evento.target.value);
        }}
      />
      <ErroresApi error={mutacion.error} />
      {mutacion.isSuccess && contrasena === '' && <AvisoExito mensaje="Contraseña restablecida" />}
      <div>
        <button type="submit" disabled={mutacion.isPending} className={CLASES_BOTON_PRINCIPAL}>
          {mutacion.isPending ? 'Restableciendo…' : 'Restablecer contraseña'}
        </button>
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
        <Link to="/usuarios" className="font-semibold text-texto-primario underline">
          Volver a la lista de usuarios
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
        <FormularioDatos key={consulta.data.id} usuario={consulta.data} />
        <FormularioContrasena id={consulta.data.id} />
      </>
    );
  }

  return (
    <div className="flex max-w-xl flex-col gap-4">
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-titulo font-bold text-texto">
          {consulta.data ? consulta.data.nombre : 'Editar usuario'}
        </h1>
        <Link to="/usuarios" className="text-cuerpo-pequeno font-medium text-texto underline">
          Volver
        </Link>
      </div>
      {contenido}
    </div>
  );
}
