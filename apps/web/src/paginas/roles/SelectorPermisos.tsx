import { Lock } from 'lucide-react';
import {
  PERMISOS_OBLIGATORIOS_DUENO,
  permisoAsignableAClase,
  type CatalogoPermisos,
  type ClaseRolEmpresa,
  type PermisoCatalogo,
} from '@almacenity/tipos';
import { TAMANO_ICONO } from '../../componentes/iconos';
import { CLASES_AYUDA } from '../../componentes/formulario/estilos';
import {
  AYUDA_OBLIGATORIOS_DUENO,
  AYUDA_PERMISOS_CLIENTE,
  AYUDA_RESERVADOS_EMPLEADO,
} from './textos';

interface PropiedadesSelectorPermisos {
  catalogo: CatalogoPermisos;
  clase: ClaseRolEmpresa;
  seleccionados: readonly string[];
  deshabilitado: boolean;
  alCambiar: (permisos: string[]) => void;
}

interface Grupo {
  nombre: string;
  permisos: PermisoCatalogo[];
}

function agrupar(permisos: PermisoCatalogo[]): Grupo[] {
  const grupos: Grupo[] = [];
  for (const permiso of permisos) {
    const grupo = grupos.find(function (existente) {
      return existente.nombre === permiso.grupo;
    });
    if (grupo) {
      grupo.permisos.push(permiso);
    } else {
      grupos.push({ nombre: permiso.grupo, permisos: [permiso] });
    }
  }
  return grupos;
}

function esObligatorio(clase: ClaseRolEmpresa, codigo: string): boolean {
  return clase === 'dueno' && (PERMISOS_OBLIGATORIOS_DUENO as readonly string[]).includes(codigo);
}

export function SelectorPermisos({
  catalogo,
  clase,
  seleccionados,
  deshabilitado,
  alCambiar,
}: PropiedadesSelectorPermisos) {
  const asignables = catalogo.filter(function (permiso) {
    return permisoAsignableAClase(permiso.codigo, clase);
  });
  const fijos = clase === 'cliente';

  function alternar(codigo: string, marcado: boolean) {
    alCambiar(
      marcado
        ? [...seleccionados, codigo]
        : seleccionados.filter(function (actual) {
            return actual !== codigo;
          }),
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <p className={`flex gap-2 ${CLASES_AYUDA}`}>
        <Lock size={TAMANO_ICONO.etiqueta} className="mt-0.5 shrink-0" aria-hidden="true" />
        {clase === 'dueno'
          ? AYUDA_OBLIGATORIOS_DUENO
          : clase === 'cliente'
            ? AYUDA_PERMISOS_CLIENTE
            : AYUDA_RESERVADOS_EMPLEADO}
      </p>
      <div className="@container">
        <div className="grid gap-4 @2xl:grid-cols-2 @5xl:grid-cols-3">
          {agrupar(asignables).map(function (grupo) {
            return (
              <fieldset
                key={grupo.nombre}
                className="flex flex-col gap-1 rounded-md border border-borde p-3"
              >
                <legend className="px-1 text-cuerpo font-semibold text-texto">
                  {grupo.nombre}
                </legend>
                {grupo.permisos.map(function (permiso) {
                  const obligatorio = esObligatorio(clase, permiso.codigo);
                  const bloqueado = fijos || obligatorio;
                  const marcado = bloqueado
                    ? fijos
                      ? seleccionados.includes(permiso.codigo)
                      : true
                    : seleccionados.includes(permiso.codigo);
                  return (
                    <label
                      key={permiso.codigo}
                      className="flex min-h-control items-center gap-3 text-cuerpo text-texto"
                    >
                      <input
                        type="checkbox"
                        checked={marcado}
                        disabled={deshabilitado || bloqueado}
                        onChange={function (evento) {
                          alternar(permiso.codigo, evento.target.checked);
                        }}
                        className="h-5 w-5 shrink-0 rounded-sm border-borde-interactivo"
                      />
                      <span className="flex flex-col">
                        <span>{permiso.nombre}</span>
                        {obligatorio && (
                          <span className="text-cuerpo-pequeno text-texto-suave">
                            Siempre incluido
                          </span>
                        )}
                      </span>
                    </label>
                  );
                })}
              </fieldset>
            );
          })}
        </div>
      </div>
    </div>
  );
}
