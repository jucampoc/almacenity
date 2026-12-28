import {
  Table,
  TableBody,
  TableCell,
  TableHeader,
  TableHeaderCell,
  TableRow,
} from '@astryxdesign/core/Table';
import { Heading } from '@astryxdesign/core/Heading';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import type { FiltroUsuarios } from '@almacenity/tipos';
import { EnlaceTexto } from '../../componentes/formulario/EnlaceTexto';
import { EnlaceBoton } from '../../componentes/formulario/EnlaceBoton';
import { clavesRoles, listarRoles } from '../../api/roles';
import { clavesUsuarios, listarUsuarios } from '../../api/usuarios';
import { AvisoExito } from '../../componentes/AvisoExito';
import { EstadoVacio } from '../../componentes/EstadoVacio';
import { EtiquetaEstado } from '../../componentes/EtiquetaEstado';
import { MensajeError } from '../../componentes/MensajeError';
import { CLASES_CONTROL, CLASES_ETIQUETA } from '../../componentes/formulario/estilos';
import { ETIQUETAS_CLASE, nombreDelRol, nombreVisibleDelRol } from '../../sesion/etiquetasRol';
import { esDueno } from '../../sesion/permisos';
import { useSesion } from '../../sesion/useSesion';
import { formatearFecha } from '../../utilidades/fechas';
import { useAvisoNavegacion } from '../../utilidades/useAvisoNavegacion';
import { useFiltrosUrl } from '../../utilidades/useFiltrosUrl';

const CLASES_FILTRO = ['dueno', 'empleado', 'cliente'] as const;

function leerRolId(valor: string | null): number | undefined {
  const id = Number(valor);
  return valor !== null && Number.isInteger(id) && id > 0 ? id : undefined;
}

export function PaginaUsuarios() {
  const { parametros, busqueda, textoBusqueda, asignarTextoBusqueda, actualizarParametro } =
    useFiltrosUrl();
  const rolId = leerRolId(parametros.get('rolId'));
  const aviso = useAvisoNavegacion();
  const dueno = esDueno(useSesion().usuario);

  const filtro: FiltroUsuarios = {};
  if (busqueda) {
    filtro.busqueda = busqueda;
  }
  if (rolId) {
    filtro.rolId = rolId;
  }

  const consulta = useQuery({
    queryKey: clavesUsuarios.lista(filtro),
    queryFn: function () {
      return listarUsuarios(filtro);
    },
    placeholderData: keepPreviousData,
  });
  const consultaRoles = useQuery({ queryKey: clavesRoles.lista, queryFn: listarRoles });
  const roles = consultaRoles.data ?? [];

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
                  <span className="text-cuerpo-pequeno text-texto-suave">
                    {usuario.nombreUsuario
                      ? `@${usuario.nombreUsuario}`
                      : (usuario.telefono ?? usuario.correo ?? '')}
                  </span>
                  <span className="text-cuerpo-pequeno text-texto-suave">
                    {nombreDelRol(usuario)}
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
        <div className="hidden overflow-hidden rounded-lg border border-borde bg-superficie md:block">
          <Table hasHover>
            <TableHeader>
              <TableRow isHeaderRow>
                <TableHeaderCell>Nombre</TableHeaderCell>
                <TableHeaderCell>Teléfono</TableHeaderCell>
                <TableHeaderCell>Correo</TableHeaderCell>
                <TableHeaderCell>Rol</TableHeaderCell>
                <TableHeaderCell>Estado</TableHeaderCell>
                <TableHeaderCell>Creado</TableHeaderCell>
              </TableRow>
            </TableHeader>
            <TableBody>
              {consulta.data.map(function (usuario) {
                return (
                  <TableRow key={usuario.id}>
                    <TableCell>
                      <EnlaceTexto to={`/usuarios/${usuario.id}`} className="font-medium">
                        {usuario.nombre}
                      </EnlaceTexto>
                    </TableCell>
                    <TableCell className="text-texto-suave">{usuario.telefono ?? '—'}</TableCell>
                    <TableCell className="text-texto-suave">{usuario.correo ?? '—'}</TableCell>
                    <TableCell className="text-texto-suave">{nombreDelRol(usuario)}</TableCell>
                    <TableCell>
                      <EtiquetaEstado activo={usuario.activo} />
                    </TableCell>
                    <TableCell className="text-texto-suave">
                      {formatearFecha(usuario.creadoEn)}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      </>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Heading level={1}>Usuarios</Heading>
        {dueno && (
          <div className="flex flex-wrap gap-3">
            <EnlaceBoton to="/usuarios/roles" variante="secundario">
              Administrar roles
            </EnlaceBoton>
            <EnlaceBoton to="/usuarios/nuevo" variante="principal">
              Invitar usuario
            </EnlaceBoton>
          </div>
        )}
      </div>
      {aviso && <AvisoExito mensaje={aviso} />}
      {dueno && (
        <p className="max-w-3xl text-cuerpo-pequeno text-texto-suave">
          Las invitaciones no aparecen aquí: la cuenta se muestra cuando la persona la activa.
          Sigue, reintenta o corrige tus solicitudes en «Solicitudes de invitación», en la página de
          invitar.
        </p>
      )}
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
            value={rolId ?? ''}
            disabled={consultaRoles.isPending && rolId === undefined}
            onChange={function (evento) {
              actualizarParametro('rolId', evento.target.value);
            }}
            className={CLASES_CONTROL}
          >
            <option value="">Todos</option>
            {rolId !== undefined &&
              !roles.some(function (opcion) {
                return opcion.id === rolId;
              }) && <option value={rolId}>Rol seleccionado</option>}
            {CLASES_FILTRO.map(function (clase) {
              const opciones = roles.filter(function (opcion) {
                return opcion.clase === clase;
              });
              if (opciones.length === 0) {
                return null;
              }
              return (
                <optgroup key={clase} label={ETIQUETAS_CLASE[clase]}>
                  {opciones.map(function (opcion) {
                    return (
                      <option key={opcion.id} value={opcion.id}>
                        {nombreVisibleDelRol(opcion)}
                      </option>
                    );
                  })}
                </optgroup>
              );
            })}
          </select>
        </div>
      </div>
      {contenido}
    </div>
  );
}
