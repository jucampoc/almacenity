import { useQuery } from '@tanstack/react-query';
import type { ClaseRolEmpresa, RolEmpresa } from '@almacenity/tipos';
import { clavesRoles, listarRoles } from '../../api/roles';
import { MensajeError } from '../../componentes/MensajeError';
import { CampoSelector } from '../../componentes/formulario/CampoSelector';
import { nombreVisibleDelRol } from '../../sesion/etiquetasRol';

const GRUPOS: { clase: ClaseRolEmpresa; etiqueta: string }[] = [
  { clase: 'dueno', etiqueta: 'Administrador de la empresa' },
  { clase: 'empleado', etiqueta: 'Empleados' },
  { clase: 'cliente', etiqueta: 'Cliente' },
];

interface PropiedadesSelectorRol {
  valor: number | null;
  clases: readonly ClaseRolEmpresa[];
  deshabilitado?: boolean;
  ayuda?: string;
  alCambiar: (rol: RolEmpresa | null) => void;
}

export function SelectorRol({
  valor,
  clases,
  deshabilitado,
  ayuda,
  alCambiar,
}: PropiedadesSelectorRol) {
  const consulta = useQuery({ queryKey: clavesRoles.lista, queryFn: listarRoles });

  if (consulta.isError) {
    return (
      <MensajeError
        error={consulta.error}
        alReintentar={function () {
          void consulta.refetch();
        }}
      />
    );
  }

  const roles = consulta.data ?? [];
  return (
    <CampoSelector
      id="rol"
      etiqueta="Rol"
      required
      ayuda={ayuda}
      disabled={deshabilitado || consulta.isPending}
      value={valor ?? ''}
      onChange={function (evento) {
        const id = Number(evento.target.value);
        alCambiar(
          roles.find(function (rol) {
            return rol.id === id;
          }) ?? null,
        );
      }}
    >
      <option value="">{consulta.isPending ? 'Cargando roles…' : 'Selecciona un rol'}</option>
      {GRUPOS.filter(function (grupo) {
        return clases.includes(grupo.clase);
      }).map(function (grupo) {
        const opciones = roles.filter(function (rol) {
          return rol.clase === grupo.clase;
        });
        if (opciones.length === 0) {
          return null;
        }
        return (
          <optgroup key={grupo.clase} label={grupo.etiqueta}>
            {opciones.map(function (rol) {
              return (
                <option key={rol.id} value={rol.id}>
                  {nombreVisibleDelRol(rol)}
                </option>
              );
            })}
          </optgroup>
        );
      })}
    </CampoSelector>
  );
}
