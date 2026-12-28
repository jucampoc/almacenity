import { Heading } from '@astryxdesign/core/Heading';
import { useQuery } from '@tanstack/react-query';
import { Lock, Pencil, Plus } from 'lucide-react';
import type { RolEmpresa } from '@almacenity/tipos';
import { EnlaceBoton } from '../../componentes/formulario/EnlaceBoton';
import { clavesRoles, listarRoles } from '../../api/roles';
import { AvisoExito } from '../../componentes/AvisoExito';
import { EstadoVacio } from '../../componentes/EstadoVacio';
import { MensajeError } from '../../componentes/MensajeError';
import { TAMANO_ICONO } from '../../componentes/iconos';
import { useAvisoNavegacion } from '../../utilidades/useAvisoNavegacion';
import { nombreVisibleDelRol } from '../../sesion/etiquetasRol';
import { ETIQUETAS_CLASE, textoUsuarios } from './textos';

interface PropiedadesTarjetaRol {
  rol: RolEmpresa;
}

function TarjetaRol({ rol }: PropiedadesTarjetaRol) {
  const cantidad = rol.permisos.length === 1 ? '1 permiso' : `${rol.permisos.length} permisos`;
  return (
    <li className="flex flex-col gap-3 rounded-lg border border-borde bg-superficie p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Heading level={2} className="text-cuerpo-destacado font-semibold">
          {nombreVisibleDelRol(rol)}
        </Heading>
        <span className="rounded-full bg-fondo px-3 py-1 text-etiqueta text-texto-suave">
          {ETIQUETAS_CLASE[rol.clase]}
        </span>
      </div>
      <p className="text-cuerpo text-texto-suave">
        {cantidad} · {textoUsuarios(rol.usuariosActivos, rol.usuariosInactivos)}
      </p>
      {rol.protegido && (
        <p className="flex items-center gap-2 text-cuerpo-pequeno text-texto-suave">
          <Lock size={TAMANO_ICONO.etiqueta} aria-hidden="true" />
          Rol protegido: no se puede eliminar
        </p>
      )}
      <EnlaceBoton
        to={`/usuarios/roles/${rol.id}`}
        aria-label={`Editar el rol ${nombreVisibleDelRol(rol)}`}
        variante="secundario"
        icono={Pencil}
        className="mt-auto"
      >
        Editar rol
      </EnlaceBoton>
    </li>
  );
}

export function PaginaRoles() {
  const aviso = useAvisoNavegacion();
  const consulta = useQuery({ queryKey: clavesRoles.lista, queryFn: listarRoles });

  let contenido;
  if (consulta.isPending) {
    contenido = (
      <p role="status" className="text-texto-suave">
        Cargando roles…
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
    contenido = <EstadoVacio mensaje="Aún no hay roles. Crea el primero." />;
  } else {
    contenido = (
      <div className="@container">
        <ul className="grid gap-4 @2xl:grid-cols-2 @5xl:grid-cols-3">
          {consulta.data.map(function (rol) {
            return <TarjetaRol key={rol.id} rol={rol} />;
          })}
        </ul>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-col gap-1">
          <Heading level={1}>Roles</Heading>
          <p className="max-w-prose text-cuerpo text-texto-suave">
            Cada rol define qué puede hacer quien lo tiene. Los cambios se aplican en la siguiente
            acción de cada usuario.
          </p>
        </div>
        <div className="flex flex-wrap gap-3">
          <EnlaceBoton to="/usuarios" variante="secundario">
            Ver usuarios
          </EnlaceBoton>
          <EnlaceBoton to="/usuarios/roles/nuevo" variante="principal" icono={Plus}>
            Crear rol
          </EnlaceBoton>
        </div>
      </div>
      {aviso && <AvisoExito mensaje={aviso} />}
      {contenido}
    </div>
  );
}
