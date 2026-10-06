import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router';
import {
  ROLES,
  type Rol,
  type SolicitudActualizarUsuario,
  type UsuarioResumen,
} from '@almacenity/tipos';
import { ErrorApi } from '../../api/cliente';
import {
  actualizarUsuario,
  clavesUsuarios,
  obtenerUsuario,
  restablecerContrasena,
} from '../../api/usuarios';
import { AvisoExito } from '../../componentes/AvisoExito';
import { MensajeError } from '../../componentes/MensajeError';
import { CampoSelector } from '../../componentes/formulario/CampoSelector';
import { CampoTexto } from '../../componentes/formulario/CampoTexto';
import { ErroresApi } from '../../componentes/formulario/ErroresApi';
import {
  CLASES_BOTON_PRINCIPAL,
  CLASES_BOTON_SECUNDARIO,
  CLASES_ETIQUETA,
} from '../../componentes/formulario/estilos';
import { ETIQUETAS_ROL } from '../../sesion/etiquetasRol';
import { useSesion } from '../../sesion/useSesion';

const ROLES_EMPLEADO = ROLES.filter(function (rol) {
  return rol !== 'cliente';
});

interface PropiedadesFormulario {
  usuario: UsuarioResumen;
}

function FormularioDatos({ usuario }: PropiedadesFormulario) {
  const clienteConsultas = useQueryClient();
  const sesion = useSesion();
  const esPropio = sesion.usuario?.id === usuario.id;
  const esCliente = usuario.rol === 'cliente';
  const [base, asignarBase] = useState(usuario);
  const [nombre, asignarNombre] = useState(usuario.nombre);
  const [correo, asignarCorreo] = useState(usuario.correo ?? '');
  const [rol, asignarRol] = useState<Rol>(usuario.rol);
  const [activo, asignarActivo] = useState(usuario.activo);
  const [confirmandoDesactivacion, asignarConfirmandoDesactivacion] = useState(false);

  const cambios: SolicitudActualizarUsuario = {};
  if (nombre !== base.nombre) {
    cambios.nombre = nombre;
  }
  const correoNuevo = correo.trim() === '' ? null : correo.trim();
  if (correoNuevo !== base.correo) {
    cambios.correo = correoNuevo;
  }
  if (rol !== base.rol) {
    cambios.rol = rol;
  }
  if (activo !== base.activo) {
    cambios.activo = activo;
  }
  const hayCambios = Object.keys(cambios).length > 0;

  const mutacion = useMutation({
    mutationFn: function (solicitud: SolicitudActualizarUsuario) {
      return actualizarUsuario(usuario.id, solicitud);
    },
    onSuccess: async function (actualizado) {
      asignarBase(actualizado);
      asignarNombre(actualizado.nombre);
      asignarCorreo(actualizado.correo ?? '');
      asignarRol(actualizado.rol);
      asignarActivo(actualizado.activo);
      asignarConfirmandoDesactivacion(false);
      clienteConsultas.setQueryData(clavesUsuarios.detalle(usuario.id), actualizado);
      await clienteConsultas.invalidateQueries({ queryKey: clavesUsuarios.todas });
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

  function cambiarActivo(marcado: boolean) {
    asignarActivo(marcado);
    asignarConfirmandoDesactivacion(base.activo && !marcado);
  }

  function cancelarDesactivacion() {
    asignarActivo(base.activo);
    asignarConfirmandoDesactivacion(false);
  }

  return (
    <form
      onSubmit={enviar}
      className="flex flex-col gap-4 rounded-xl bg-white p-4 shadow-sm md:p-6"
    >
      <h2 className="text-lg font-semibold text-slate-800">Datos del usuario</h2>
      <div className="flex flex-col gap-1">
        <span className={CLASES_ETIQUETA}>Teléfono</span>
        <span className="text-slate-800">{usuario.telefono}</span>
        <span className="text-xs text-slate-500">El teléfono no se puede cambiar.</span>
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
      {esCliente ? (
        <div className="flex flex-col gap-1">
          <span className={CLASES_ETIQUETA}>Rol</span>
          <span className="text-slate-800">{ETIQUETAS_ROL.cliente}</span>
          <span className="text-xs text-slate-500">
            Un cliente no puede cambiar a un rol de empleado. Si lo necesitas, crea un usuario
            nuevo.
          </span>
        </div>
      ) : (
        <CampoSelector
          id="rol"
          etiqueta="Rol"
          disabled={esPropio}
          value={rol}
          onChange={function (evento) {
            asignarRol(evento.target.value as Rol);
          }}
        >
          {ROLES_EMPLEADO.map(function (opcion) {
            return (
              <option key={opcion} value={opcion}>
                {ETIQUETAS_ROL[opcion]}
              </option>
            );
          })}
        </CampoSelector>
      )}
      <label className="flex items-center gap-2 text-slate-800">
        <input
          type="checkbox"
          disabled={esPropio}
          checked={activo}
          onChange={function (evento) {
            cambiarActivo(evento.target.checked);
          }}
          className="h-5 w-5 rounded border-slate-300"
        />
        Usuario activo
      </label>
      {esPropio && (
        <p className="text-sm text-slate-500">No puedes cambiar tu propio rol ni desactivarte.</p>
      )}
      {confirmandoDesactivacion && (
        <div
          role="alertdialog"
          aria-labelledby="titulo-desactivacion"
          className="flex flex-col gap-3 rounded-lg bg-amber-50 p-4"
        >
          <p id="titulo-desactivacion" className="text-sm text-amber-900">
            {usuario.nombre} no podrá iniciar sesión y perderá el acceso de inmediato.
          </p>
          <div className="flex gap-3">
            <button
              type="button"
              onClick={guardar}
              disabled={mutacion.isPending}
              className="rounded-lg bg-amber-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-60"
            >
              Confirmar desactivación
            </button>
            <button
              type="button"
              onClick={cancelarDesactivacion}
              className={CLASES_BOTON_SECUNDARIO}
            >
              Cancelar
            </button>
          </div>
        </div>
      )}
      <ErroresApi error={mutacion.error} />
      {mutacion.isSuccess && !hayCambios && <AvisoExito mensaje="Cambios guardados" />}
      <div>
        <button
          type="submit"
          disabled={!hayCambios || confirmandoDesactivacion || mutacion.isPending}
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
      className="flex flex-col gap-4 rounded-xl bg-white p-4 shadow-sm md:p-6"
    >
      <h2 className="text-lg font-semibold text-slate-800">Restablecer contraseña</h2>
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
      <p role="status" className="text-slate-500">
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
        <p className="text-slate-700">El usuario no existe.</p>
        <Link to="/usuarios" className="font-medium text-slate-800 underline">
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
        <h1 className="text-2xl font-bold text-slate-800">
          {consulta.data ? consulta.data.nombre : 'Editar usuario'}
        </h1>
        <Link to="/usuarios" className="text-sm font-medium text-slate-700 underline">
          Volver
        </Link>
      </div>
      {contenido}
    </div>
  );
}
