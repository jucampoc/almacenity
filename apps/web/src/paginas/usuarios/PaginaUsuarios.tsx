import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useCallback, useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router';
import { ROLES, type FiltroUsuarios, type Rol } from '@almacenity/tipos';
import { clavesUsuarios, listarUsuarios } from '../../api/usuarios';
import { AvisoExito } from '../../componentes/AvisoExito';
import { EstadoVacio } from '../../componentes/EstadoVacio';
import { EtiquetaEstado } from '../../componentes/EtiquetaEstado';
import { MensajeError } from '../../componentes/MensajeError';
import { ETIQUETAS_ROL } from '../../sesion/etiquetasRol';
import type { EstadoListaUsuarios } from './navegacionUsuarios';

const ESPERA_BUSQUEDA_MS = 300;
const FORMATO_FECHA = new Intl.DateTimeFormat('es-CO', { dateStyle: 'medium' });

function leerRol(valor: string | null): Rol | undefined {
  return ROLES.find(function (rol) {
    return rol === valor;
  });
}

export function PaginaUsuarios() {
  const [parametros, asignarParametros] = useSearchParams();
  const busquedaUrl = parametros.get('busqueda') ?? '';
  const rol = leerRol(parametros.get('rol'));
  const [textoBusqueda, asignarTextoBusqueda] = useState(busquedaUrl);
  const ubicacion = useLocation();
  const navegar = useNavigate();
  const avisoRecibido = (ubicacion.state as EstadoListaUsuarios | null)?.aviso ?? null;
  const [aviso] = useState(avisoRecibido);

  useEffect(
    function () {
      if (avisoRecibido) {
        navegar(
          { pathname: ubicacion.pathname, search: ubicacion.search },
          { replace: true, state: null },
        );
      }
    },
    [avisoRecibido, navegar, ubicacion.pathname, ubicacion.search],
  );

  const filtro: FiltroUsuarios = {};
  if (busquedaUrl) {
    filtro.busqueda = busquedaUrl;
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

  const actualizarParametro = useCallback(
    function (nombre: string, valor: string) {
      asignarParametros(
        function (anteriores) {
          const siguientes = new URLSearchParams(anteriores);
          if (valor) {
            siguientes.set(nombre, valor);
          } else {
            siguientes.delete(nombre);
          }
          return siguientes;
        },
        { replace: true },
      );
    },
    [asignarParametros],
  );

  useEffect(
    function () {
      const texto = textoBusqueda.trim();
      if (texto === busquedaUrl) {
        return;
      }
      const temporizador = setTimeout(function () {
        actualizarParametro('busqueda', texto);
      }, ESPERA_BUSQUEDA_MS);
      return function () {
        clearTimeout(temporizador);
      };
    },
    [textoBusqueda, busquedaUrl, actualizarParametro],
  );

  let contenido;
  if (consulta.isPending) {
    contenido = (
      <p role="status" className="text-slate-500">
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
                  className="flex flex-col gap-1 rounded-xl border border-slate-200 bg-white p-4 shadow-sm"
                >
                  <span className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-slate-800">{usuario.nombre}</span>
                    <EtiquetaEstado activo={usuario.activo} />
                  </span>
                  <span className="text-sm text-slate-600">{usuario.telefono}</span>
                  <span className="text-sm text-slate-500">{ETIQUETAS_ROL[usuario.rol]}</span>
                </Link>
              </li>
            );
          })}
        </ul>
        <table className="hidden w-full overflow-hidden rounded-xl bg-white text-left text-sm shadow-sm md:table">
          <thead className="bg-slate-100 text-slate-600">
            <tr>
              <th className="px-4 py-3 font-medium">Nombre</th>
              <th className="px-4 py-3 font-medium">Teléfono</th>
              <th className="px-4 py-3 font-medium">Correo</th>
              <th className="px-4 py-3 font-medium">Rol</th>
              <th className="px-4 py-3 font-medium">Estado</th>
              <th className="px-4 py-3 font-medium">Creado</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {consulta.data.map(function (usuario) {
              return (
                <tr key={usuario.id} className="hover:bg-slate-50">
                  <td className="px-4 py-3">
                    <Link
                      to={`/usuarios/${usuario.id}`}
                      className="font-medium text-slate-800 underline-offset-2 hover:underline"
                    >
                      {usuario.nombre}
                    </Link>
                  </td>
                  <td className="px-4 py-3 text-slate-600">{usuario.telefono}</td>
                  <td className="px-4 py-3 text-slate-600">{usuario.correo ?? '—'}</td>
                  <td className="px-4 py-3 text-slate-600">{ETIQUETAS_ROL[usuario.rol]}</td>
                  <td className="px-4 py-3">
                    <EtiquetaEstado activo={usuario.activo} />
                  </td>
                  <td className="px-4 py-3 text-slate-600">
                    {FORMATO_FECHA.format(new Date(usuario.creadoEn))}
                  </td>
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
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-2xl font-bold text-slate-800">Usuarios</h1>
        <Link
          to="/usuarios/nuevo"
          className="rounded-lg bg-slate-800 px-4 py-2 text-sm font-semibold text-white"
        >
          Nuevo usuario
        </Link>
      </div>
      {aviso && <AvisoExito mensaje={aviso} />}
      <div className="flex flex-col gap-3 sm:flex-row">
        <div className="flex flex-1 flex-col gap-1">
          <label htmlFor="busqueda-usuarios" className="text-sm font-medium text-slate-700">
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
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-base"
          />
        </div>
        <div className="flex flex-col gap-1 sm:w-48">
          <label htmlFor="rol-usuarios" className="text-sm font-medium text-slate-700">
            Rol
          </label>
          <select
            id="rol-usuarios"
            value={rol ?? ''}
            onChange={function (evento) {
              actualizarParametro('rol', evento.target.value);
            }}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-base"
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
