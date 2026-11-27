import { useMutation, useQueryClient } from '@tanstack/react-query';
import { TriangleAlert } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router';
import {
  PERMISOS_OBLIGATORIOS_DUENO,
  type CatalogoPermisos,
  type RolEmpresa,
  type SolicitudActualizarRol,
} from '@almacenity/tipos';
import { ErrorApi } from '../../api/cliente';
import { actualizarRol, clavesRoles, crearRol } from '../../api/roles';
import { clavesUsuarios } from '../../api/usuarios';
import { AvisoExito } from '../../componentes/AvisoExito';
import { TAMANO_ICONO } from '../../componentes/iconos';
import { CampoTexto } from '../../componentes/formulario/CampoTexto';
import { ErroresApi } from '../../componentes/formulario/ErroresApi';
import {
  CLASES_BOTON_PRINCIPAL,
  CLASES_BOTON_SECUNDARIO,
} from '../../componentes/formulario/estilos';
import type { EstadoConAviso } from '../../utilidades/navegacion';
import { SelectorPermisos } from './SelectorPermisos';

const LONGITUD_MAXIMA_NOMBRE = 40;

interface PropiedadesFormularioRol {
  rol: RolEmpresa | null;
  catalogo: CatalogoPermisos;
  alRecargar: () => Promise<RolEmpresa | undefined>;
}

function versionDelConflicto(error: unknown): string | null {
  if (!(error instanceof ErrorApi) || error.estado !== 409) {
    return null;
  }
  const version = (error.datos as { version?: unknown } | null)?.version;
  return typeof version === 'string' ? version : null;
}

function mismosPermisos(a: readonly string[], b: readonly string[]): boolean {
  return (
    a.length === b.length &&
    a.every(function (permiso) {
      return b.includes(permiso);
    })
  );
}

export function FormularioRol({ rol, catalogo, alRecargar }: PropiedadesFormularioRol) {
  const clienteConsultas = useQueryClient();
  const navegar = useNavigate();
  const [base, asignarBase] = useState(rol);
  const [nombre, asignarNombre] = useState(rol?.nombre ?? '');
  const [permisos, asignarPermisos] = useState<string[]>(rol ? [...rol.permisos] : []);
  const [conflicto, asignarConflicto] = useState<string | null>(null);
  const [guardado, asignarGuardado] = useState(false);
  const clase = base?.clase ?? 'empleado';
  const esCliente = clase === 'cliente';

  const elegidos: string[] =
    clase === 'dueno' ? [...permisos, ...PERMISOS_OBLIGATORIOS_DUENO] : permisos;
  const permisosAEnviar = catalogo
    .map(function (permiso) {
      return permiso.codigo as string;
    })
    .filter(function (codigo) {
      return elegidos.includes(codigo);
    });
  const cambiaNombre = base !== null && nombre.trim() !== base.nombre;
  const cambianPermisos =
    base !== null && !esCliente && !mismosPermisos(permisosAEnviar, base.permisos);
  const hayCambios = base === null ? nombre.trim() !== '' : cambiaNombre || cambianPermisos;

  const mutacion = useMutation({
    mutationFn: function () {
      if (base === null) {
        return crearRol({ nombre, permisos: permisosAEnviar });
      }
      const solicitud: SolicitudActualizarRol = { versionEsperada: conflicto ?? base.version };
      if (cambiaNombre) {
        solicitud.nombre = nombre;
      }
      if (cambianPermisos) {
        solicitud.permisos = permisosAEnviar;
      }
      return actualizarRol(base.id, solicitud);
    },
    onMutate: function () {
      asignarGuardado(false);
    },
    onSuccess: async function (resultado) {
      await clienteConsultas.invalidateQueries({ queryKey: clavesRoles.todas });
      await clienteConsultas.invalidateQueries({ queryKey: clavesUsuarios.todas });
      if (base === null) {
        const estado: EstadoConAviso = { aviso: `Rol «${resultado.nombre}» creado` };
        navegar('/usuarios/roles', { state: estado });
        return;
      }
      clienteConsultas.setQueryData(clavesRoles.detalle(resultado.id), resultado);
      asignarBase(resultado);
      asignarNombre(resultado.nombre);
      asignarPermisos([...resultado.permisos]);
      asignarConflicto(null);
      asignarGuardado(true);
    },
    onError: function (error) {
      const version = versionDelConflicto(error);
      if (version) {
        asignarConflicto(version);
      }
    },
  });

  async function descartar() {
    const actual = await alRecargar();
    if (!actual) {
      return;
    }
    asignarBase(actual);
    asignarNombre(actual.nombre);
    asignarPermisos([...actual.permisos]);
    asignarConflicto(null);
    mutacion.reset();
  }

  function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    mutacion.mutate();
  }

  const noExiste = mutacion.error instanceof ErrorApi && mutacion.error.estado === 404;

  return (
    <form
      onSubmit={enviar}
      className="flex flex-col gap-4 rounded-lg border border-borde bg-superficie p-4 md:p-6"
    >
      <div className="max-w-md">
        <CampoTexto
          id="nombre-rol"
          etiqueta="Nombre del rol"
          required
          maxLength={LONGITUD_MAXIMA_NOMBRE}
          ayuda="Hasta 40 caracteres. No puede repetir el nombre de otro rol."
          value={nombre}
          onChange={function (evento) {
            asignarNombre(evento.target.value);
          }}
        />
      </div>
      <h2 className="text-cuerpo-destacado font-semibold text-texto">Permisos</h2>
      <SelectorPermisos
        catalogo={catalogo}
        clase={clase}
        seleccionados={permisos}
        deshabilitado={mutacion.isPending}
        alCambiar={asignarPermisos}
      />
      {conflicto ? (
        <div
          role="alert"
          className="flex flex-col gap-3 rounded-md bg-advertencia-suave px-4 py-3 text-advertencia-texto"
        >
          <p className="flex gap-2 text-cuerpo">
            <TriangleAlert
              size={TAMANO_ICONO.control}
              className="mt-0.5 shrink-0"
              aria-hidden="true"
            />
            Alguien cambió este rol mientras lo editabas. Tus cambios siguen aquí: puedes guardarlos
            sobre la versión nueva o descartarlos y ver la versión actual.
          </p>
          <div className="flex flex-wrap gap-3">
            <button type="submit" disabled={mutacion.isPending} className={CLASES_BOTON_PRINCIPAL}>
              Guardar mis cambios
            </button>
            <button
              type="button"
              onClick={function () {
                void descartar();
              }}
              className={CLASES_BOTON_SECUNDARIO}
            >
              Descartar y ver la versión actual
            </button>
          </div>
        </div>
      ) : noExiste ? (
        <div role="alert" className="flex flex-col gap-2 rounded-md bg-error-suave px-4 py-3">
          <p className="text-cuerpo text-error-texto">
            Este rol ya no existe en tu empresa. Puede que alguien lo haya eliminado.
          </p>
          <Link to="/usuarios/roles" className="font-semibold text-texto underline">
            Volver a los roles
          </Link>
        </div>
      ) : (
        <ErroresApi error={mutacion.error} />
      )}
      {guardado && !hayCambios && <AvisoExito mensaje="Cambios guardados" />}
      {!conflicto && (
        <div className="flex flex-wrap gap-3">
          <button
            type="submit"
            disabled={!hayCambios || mutacion.isPending}
            className={CLASES_BOTON_PRINCIPAL}
          >
            {mutacion.isPending ? 'Guardando…' : base === null ? 'Crear rol' : 'Guardar cambios'}
          </button>
          <Link to="/usuarios/roles" className={CLASES_BOTON_SECUNDARIO}>
            Volver a los roles
          </Link>
        </div>
      )}
    </form>
  );
}
