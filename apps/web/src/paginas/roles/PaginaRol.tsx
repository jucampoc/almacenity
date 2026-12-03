import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Trash2 } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import type { RolEmpresa } from '@almacenity/tipos';
import { ErrorApi } from '../../api/cliente';
import { clavesRoles, eliminarRol, obtenerCatalogoPermisos, obtenerRol } from '../../api/roles';
import { MensajeError } from '../../componentes/MensajeError';
import { TAMANO_ICONO } from '../../componentes/iconos';
import { ErroresApi } from '../../componentes/formulario/ErroresApi';
import {
  CLASES_AYUDA,
  CLASES_BOTON_PELIGRO,
  CLASES_BOTON_SECUNDARIO,
} from '../../componentes/formulario/estilos';
import type { EstadoConAviso } from '../../utilidades/navegacion';
import { nombreVisibleDelRol } from '../../sesion/etiquetasRol';
import { FormularioRol } from './FormularioRol';
import { AYUDA_ROL_PROTEGIDO, ETIQUETAS_CLASE, ayudaEliminacion, textoUsuarios } from './textos';

interface PropiedadesEliminarRol {
  rol: RolEmpresa;
}

function EliminarRol({ rol }: PropiedadesEliminarRol) {
  const clienteConsultas = useQueryClient();
  const navegar = useNavigate();
  const [confirmando, asignarConfirmando] = useState(false);
  const asignados = rol.usuariosActivos + rol.usuariosInactivos;

  const mutacion = useMutation({
    mutationFn: function () {
      return eliminarRol(rol.id);
    },
    onSuccess: async function () {
      clienteConsultas.removeQueries({ queryKey: clavesRoles.detalle(rol.id) });
      await clienteConsultas.invalidateQueries({ queryKey: clavesRoles.lista });
      const estado: EstadoConAviso = { aviso: `Rol «${rol.nombre}» eliminado` };
      navegar('/usuarios/roles', { state: estado });
    },
    onError: async function () {
      asignarConfirmando(false);
      await clienteConsultas.invalidateQueries({ queryKey: clavesRoles.detalle(rol.id) });
    },
  });

  let cuerpo;
  if (rol.protegido) {
    cuerpo = <p className={CLASES_AYUDA}>{AYUDA_ROL_PROTEGIDO}</p>;
  } else if (asignados > 0) {
    cuerpo = (
      <p className={CLASES_AYUDA}>{ayudaEliminacion(rol.usuariosActivos, rol.usuariosInactivos)}</p>
    );
  } else if (confirmando) {
    cuerpo = (
      <div
        role="alertdialog"
        aria-labelledby="confirmar-eliminar-rol"
        className="flex flex-col gap-3 rounded-lg border border-borde bg-superficie-elevada p-4 shadow-dialogo"
      >
        <p id="confirmar-eliminar-rol" className="text-cuerpo text-texto">
          ¿Eliminar el rol «{rol.nombre}»? Esta acción no se puede deshacer.
        </p>
        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            disabled={mutacion.isPending}
            onClick={function () {
              mutacion.mutate();
            }}
            className={CLASES_BOTON_PELIGRO}
          >
            <Trash2 size={TAMANO_ICONO.control} aria-hidden="true" />
            {mutacion.isPending ? 'Eliminando…' : 'Eliminar rol'}
          </button>
          <button
            type="button"
            onClick={function () {
              asignarConfirmando(false);
            }}
            className={CLASES_BOTON_SECUNDARIO}
          >
            Conservar el rol
          </button>
        </div>
      </div>
    );
  } else {
    cuerpo = (
      <div>
        <button
          type="button"
          onClick={function () {
            mutacion.reset();
            asignarConfirmando(true);
          }}
          className={CLASES_BOTON_SECUNDARIO}
        >
          <Trash2 size={TAMANO_ICONO.control} aria-hidden="true" />
          Eliminar rol
        </button>
      </div>
    );
  }

  return (
    <section className="flex flex-col gap-3 rounded-lg border border-borde bg-superficie p-4 md:p-6">
      <h2 className="text-cuerpo-destacado font-semibold text-texto">Eliminar rol</h2>
      {cuerpo}
      <ErroresApi error={mutacion.error} />
    </section>
  );
}

export function PaginaRol() {
  const parametro = useParams().id;
  const id = parametro === undefined ? null : Number(parametro);
  const consultaCatalogo = useQuery({
    queryKey: clavesRoles.catalogo,
    queryFn: obtenerCatalogoPermisos,
    staleTime: Infinity,
  });
  const consultaRol = useQuery({
    queryKey: clavesRoles.detalle(id ?? 0),
    queryFn: function () {
      return obtenerRol(id as number);
    },
    enabled: id !== null,
  });

  const rol = id === null ? null : consultaRol.data;
  const titulo = id === null ? 'Crear rol' : rol ? nombreVisibleDelRol(rol) : 'Editar rol';

  let contenido;
  if (consultaCatalogo.isPending || (id !== null && consultaRol.isPending)) {
    contenido = (
      <p role="status" className="text-texto-suave">
        Cargando rol…
      </p>
    );
  } else if (
    id !== null &&
    consultaRol.isError &&
    consultaRol.error instanceof ErrorApi &&
    (consultaRol.error.estado === 404 || consultaRol.error.estado === 400)
  ) {
    contenido = (
      <div className="flex flex-col gap-3">
        <p className="text-texto">Este rol no existe en tu empresa.</p>
        <Link to="/usuarios/roles" className="font-semibold text-texto underline">
          Volver a los roles
        </Link>
      </div>
    );
  } else if (consultaCatalogo.isError || consultaRol.isError) {
    contenido = (
      <MensajeError
        error={consultaCatalogo.error ?? consultaRol.error}
        alReintentar={function () {
          void consultaCatalogo.refetch();
          if (id !== null) {
            void consultaRol.refetch();
          }
        }}
      />
    );
  } else {
    contenido = (
      <>
        {rol && (
          <p className="text-cuerpo text-texto-suave">
            {ETIQUETAS_CLASE[rol.clase]} ·{' '}
            {textoUsuarios(rol.usuariosActivos, rol.usuariosInactivos)}
          </p>
        )}
        <FormularioRol
          key={rol?.id ?? 'nuevo'}
          rol={rol ?? null}
          catalogo={consultaCatalogo.data}
          alRecargar={async function () {
            const resultado = await consultaRol.refetch();
            return resultado.data;
          }}
        />
        {rol && <EliminarRol rol={rol} />}
      </>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-titulo font-bold text-texto">{titulo}</h1>
        <Link to="/usuarios/roles" className="text-cuerpo-pequeno font-medium text-texto underline">
          Volver a los roles
        </Link>
      </div>
      {id === null && (
        <p className="max-w-prose text-cuerpo text-texto-suave">
          Los roles nuevos son de empleado: elige qué puede hacer quien lo tenga.
        </p>
      )}
      {contenido}
    </div>
  );
}
