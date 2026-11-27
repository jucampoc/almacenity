import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { ROLES, type FiltroUsuarios, type Rol } from '@almacenity/tipos';
import { clavesUsuarios, listarUsuarios } from '../../api/usuarios';
import { AvisoExito } from '../../componentes/AvisoExito';
import { EstadoVacio } from '../../componentes/EstadoVacio';
import { EtiquetaEstado } from '../../componentes/EtiquetaEstado';
import { MensajeError } from '../../componentes/MensajeError';
import {
  CLASES_BOTON_PRINCIPAL,
  CLASES_BOTON_SECUNDARIO,
  CLASES_CONTROL,
  CLASES_ETIQUETA,
} from '../../componentes/formulario/estilos';
import { ETIQUETAS_ROL } from '../../sesion/etiquetasRol';
import { esDueno } from '../../sesion/permisos';
import { useSesion } from '../../sesion/useSesion';
import { formatearFecha } from '../../utilidades/fechas';
import { useAvisoNavegacion } from '../../utilidades/useAvisoNavegacion';
import { useFiltrosUrl } from '../../utilidades/useFiltrosUrl';

function leerRol(valor: string | null): Rol | undefined {
  return ROLES.find(function (rol) {
    return rol === valor;
  });
}

export function PaginaUsuarios() {
  const { parametros, busqueda, textoBusqueda, asignarTextoBusqueda, actualizarParametro } =
    useFiltrosUrl();
  const rol = leerRol(parametros.get('rol'));
  const aviso = useAvisoNavegacion();
  const dueno = esDueno(useSesion().usuario);

  const filtro: FiltroUsuarios = {};
  if (busqueda) {
    filtro.busqueda = busqueda;
  }
  if (rol) {
    filtro.rol = rol;
  }

  const consulta = useQuery({
    queryKey: clavesUsuarios.lista(filtro),
    queryFn: function () {
      return listarUsuarios(filtro);
    },
    placeholderData: keepPreviousData,
  });

  let contenido;
  if (consulta.isPending) {
    contenido = (
      <p role="status" className="text-texto-suave">
        Cargando usuarios…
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
    contenido = <EstadoVacio mensaje="No hay usuarios que coincidan" />;
  } else {
    contenido = (
      <>
        <ul className="flex flex-col gap-3 md:hidden">
          {consulta.data.map(function (usuario) {
            return (
              <li key={usuario.id}>
                <Link
                  to={`/usuarios/${usuario.id}`}
                  className="flex flex-col gap-1 rounded-lg border border-borde bg-superficie p-4"
                >
                  <span className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-texto">{usuario.nombre}</span>
                    <EtiquetaEstado activo={usuario.activo} />
                  </span>
                  <span className="text-cuerpo-pequeno text-texto-suave">{usuario.telefono}</span>
                  <span className="text-cuerpo-pequeno text-texto-suave">
                    {usuario.rolAsignado?.nombre ?? ETIQUETAS_ROL[usuario.rol]}
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
        <table className="hidden w-full overflow-hidden rounded-lg bg-superficie text-left text-cuerpo-pequeno border border-borde md:table">
          <thead className="bg-fondo text-texto-suave">
            <tr>
              <th className="px-4 py-3 font-medium">Nombre</th>
              <th className="px-4 py-3 font-medium">Teléfono</th>
              <th className="px-4 py-3 font-medium">Correo</th>
              <th className="px-4 py-3 font-medium">Rol</th>
              <th className="px-4 py-3 font-medium">Estado</th>
              <th className="px-4 py-3 font-medium">Creado</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-borde">
            {consulta.data.map(function (usuario) {
              return (
                <tr key={usuario.id} className="hover:bg-fondo">
                  <td className="px-4 py-3">
                    <Link
                      to={`/usuarios/${usuario.id}`}
                      className="font-medium text-texto underline-offset-2 hover:underline"
                    >
                      {usuario.nombre}
                    </Link>
                  </td>
                  <td className="px-4 py-3 text-texto-suave">{usuario.telefono}</td>
                  <td className="px-4 py-3 text-texto-suave">{usuario.correo ?? '—'}</td>
                  <td className="px-4 py-3 text-texto-suave">
                    {usuario.rolAsignado?.nombre ?? ETIQUETAS_ROL[usuario.rol]}
                  </td>
                  <td className="px-4 py-3">
                    <EtiquetaEstado activo={usuario.activo} />
                  </td>
                  <td className="px-4 py-3 text-texto-suave">{formatearFecha(usuario.creadoEn)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-titulo font-bold text-texto">Usuarios</h1>
        {dueno && (
          <div className="flex flex-wrap gap-3">
            <Link to="/usuarios/roles" className={CLASES_BOTON_SECUNDARIO}>
              Administrar roles
            </Link>
            <Link to="/usuarios/nuevo" className={CLASES_BOTON_PRINCIPAL}>
              Nuevo usuario
            </Link>
          </div>
        )}
      </div>
      {aviso && <AvisoExito mensaje={aviso} />}
      <div className="flex flex-col gap-3 sm:flex-row">
        <div className="flex flex-1 flex-col gap-1">
          <label htmlFor="busqueda-usuarios" className={CLASES_ETIQUETA}>
            Buscar
          </label>
          <input
            id="busqueda-usuarios"
            type="search"
            placeholder="Nombre o teléfono"
            value={textoBusqueda}
            onChange={function (evento) {
              asignarTextoBusqueda(evento.target.value);
            }}
            className={CLASES_CONTROL}
          />
        </div>
        <div className="flex flex-col gap-1 sm:w-48">
          <label htmlFor="rol-usuarios" className={CLASES_ETIQUETA}>
            Rol
          </label>
          <select
            id="rol-usuarios"
            value={rol ?? ''}
            onChange={function (evento) {
              actualizarParametro('rol', evento.target.value);
            }}
            className={CLASES_CONTROL}
          >
            <option value="">Todos</option>
            {ROLES.map(function (opcion) {
              return (
                <option key={opcion} value={opcion}>
                  {ETIQUETAS_ROL[opcion]}
                </option>
              );
            })}
          </select>
        </div>
      </div>
      {contenido}
    </div>
  );
}
