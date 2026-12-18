import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ChevronRight, Plus } from 'lucide-react';
import { Link } from 'react-router';
import {
  ESTADOS_OPERATIVOS_EMPRESA,
  LONGITUD_NOMBRE_EMPRESA,
  SITUACIONES_SUSCRIPCION,
  type EmpresaPlataforma,
  type EstadoOperativoEmpresa,
  type SituacionSuscripcion,
} from '@almacenity/tipos';
import { clavesEmpresas, listarEmpresas } from '../../api/empresasPlataforma';
import { ControlesPaginacion } from '../../componentes/ControlesPaginacion';
import { EstadoVacio } from '../../componentes/EstadoVacio';
import { MensajeError } from '../../componentes/MensajeError';
import { CampoTexto } from '../../componentes/formulario/CampoTexto';
import {
  CLASES_BOTON_PRINCIPAL,
  CLASES_CONTROL,
  CLASES_ETIQUETA,
} from '../../componentes/formulario/estilos';
import { TAMANO_ICONO } from '../../componentes/iconos';
import { formatearFechaHora } from '../../utilidades/fechas';
import { useFiltrosUrl } from '../../utilidades/useFiltrosUrl';
import { useTituloDocumento } from '../../utilidades/useTituloDocumento';
import { CargandoSoporte } from './CargandoSoporte';
import { Dato } from './Dato';
import { EtiquetasEmpresa } from './EtiquetasEmpresa';
import { SinPermisoEmpresas } from './SinPermisoEmpresas';
import {
  PERMISO_EMPRESAS_CREAR,
  PERMISO_EMPRESAS_VER,
  RUTA_EMPRESAS,
  RUTA_NUEVA_EMPRESA,
  TEXTO_ESTADO_EMPRESA,
  TEXTO_SUSCRIPCION,
} from './textos';
import { useOperador } from './useOperador';

const EMPRESAS_POR_PAGINA = 24;

function estadoValido(texto: string | null): EstadoOperativoEmpresa | '' {
  return (
    ESTADOS_OPERATIVOS_EMPRESA.find(function (estado) {
      return estado === texto;
    }) ?? ''
  );
}

function suscripcionValida(texto: string | null): SituacionSuscripcion | '' {
  return (
    SITUACIONES_SUSCRIPCION.find(function (situacion) {
      return situacion === texto;
    }) ?? ''
  );
}

function porNombre(empresas: EmpresaPlataforma[]): EmpresaPlataforma[] {
  return [...empresas].sort(function (a, b) {
    return a.nombre.localeCompare(b.nombre, 'es') || a.id - b.id;
  });
}

function TarjetaEmpresa({ empresa }: { empresa: EmpresaPlataforma }) {
  return (
    <li className="relative flex min-w-0 flex-col gap-3 rounded-lg border border-borde bg-superficie p-4 focus-within:border-primario hover:border-primario">
      <h2 className="break-words text-cuerpo-destacado font-semibold text-texto">
        {empresa.nombre}
      </h2>
      <EtiquetasEmpresa empresa={empresa} />
      <dl className="flex flex-col gap-2">
        <Dato etiqueta="Suscripción">
          {empresa.suscripcion?.plan ?? TEXTO_SUSCRIPCION[empresa.situacionSuscripcion]}
        </Dato>
        <Dato etiqueta="Código de empresa">{empresa.codigoEmpresa ?? 'Pendiente de asignar'}</Dato>
        <Dato etiqueta="Subdominio">{empresa.subdominio}</Dato>
        <Dato etiqueta="Creada">{formatearFechaHora(empresa.creadoEn)}</Dato>
      </dl>
      <Link
        to={`${RUTA_EMPRESAS}/${empresa.id}`}
        aria-label={`Gestionar ${empresa.nombre}`}
        className="mt-auto flex min-h-12 items-center gap-1 text-boton text-texto-primario after:absolute after:inset-0 hover:underline"
      >
        Gestionar empresa
        <ChevronRight size={TAMANO_ICONO.control} aria-hidden="true" />
      </Link>
    </li>
  );
}

function ListaEmpresas() {
  const { parametros, busqueda, textoBusqueda, asignarTextoBusqueda, actualizarParametro } =
    useFiltrosUrl();
  const { permisos } = useOperador();
  const nombre = busqueda.slice(0, LONGITUD_NOMBRE_EMPRESA);
  const estado = estadoValido(parametros.get('estado'));
  const suscripcion = suscripcionValida(parametros.get('suscripcion'));
  const filtro = `${estado}:${suscripcion}:${nombre}`;
  const [seleccion, asignarSeleccion] = useState({ filtro, pagina: 1 });
  const consulta = useQuery({
    queryKey: clavesEmpresas.lista(nombre, estado, suscripcion),
    queryFn: function () {
      return listarEmpresas(nombre, estado, suscripcion);
    },
  });

  let contenido;
  if (consulta.isPending) {
    contenido = <CargandoSoporte />;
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
    contenido = (
      <EstadoVacio
        mensaje={
          nombre || estado || suscripcion
            ? 'Ninguna empresa coincide con los filtros.'
            : 'Todavía no hay empresas.'
        }
      />
    );
  } else {
    const total = consulta.data.length;
    const paginas = Math.ceil(total / EMPRESAS_POR_PAGINA);
    const pagina = seleccion.filtro === filtro ? Math.min(seleccion.pagina, paginas) : 1;
    const visibles = porNombre(consulta.data).slice(
      (pagina - 1) * EMPRESAS_POR_PAGINA,
      pagina * EMPRESAS_POR_PAGINA,
    );
    contenido = (
      <>
        <p role="status" className="text-cuerpo-pequeno text-texto-suave">
          {total === 1 ? '1 empresa' : `${total} empresas`}
        </p>
        <ul className="grid grid-cols-1 items-stretch gap-4 @2xl:grid-cols-2 @5xl:grid-cols-3">
          {visibles.map(function (empresa) {
            return <TarjetaEmpresa key={empresa.id} empresa={empresa} />;
          })}
        </ul>
        {paginas > 1 && (
          <ControlesPaginacion
            etiqueta="Páginas de empresas"
            pagina={pagina}
            total={paginas}
            alCambiar={function (numero) {
              asignarSeleccion({ filtro, pagina: numero });
            }}
          />
        )}
      </>
    );
  }

  return (
    <>
      <header className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-col gap-1">
          <h1 className="text-titulo font-bold text-texto">Empresas</h1>
          <p className="text-cuerpo text-texto-suave">Empresas registradas en Almacenity.</p>
        </div>
        {permisos.includes(PERMISO_EMPRESAS_CREAR) && (
          <Link to={RUTA_NUEVA_EMPRESA} className={CLASES_BOTON_PRINCIPAL}>
            <Plus size={TAMANO_ICONO.control} aria-hidden="true" />
            Nueva empresa
          </Link>
        )}
      </header>
      <div
        role="search"
        className="grid grid-cols-1 gap-3 sm:grid-cols-2 @4xl:grid-cols-[minmax(0,1fr)_14rem_14rem]"
      >
        <CampoTexto
          id="buscar-empresa"
          type="search"
          etiqueta="Buscar por nombre"
          maxLength={LONGITUD_NOMBRE_EMPRESA}
          value={textoBusqueda}
          onChange={function (evento) {
            asignarTextoBusqueda(evento.target.value);
          }}
        />
        <div className="flex flex-col gap-1">
          <label htmlFor="estado-empresa" className={CLASES_ETIQUETA}>
            Estado operativo
          </label>
          <select
            id="estado-empresa"
            value={estado}
            onChange={function (evento) {
              actualizarParametro('estado', evento.target.value);
            }}
            className={CLASES_CONTROL}
          >
            <option value="">Todos</option>
            {ESTADOS_OPERATIVOS_EMPRESA.map(function (opcion) {
              return (
                <option key={opcion} value={opcion}>
                  {TEXTO_ESTADO_EMPRESA[opcion]}
                </option>
              );
            })}
          </select>
        </div>
        <div className="flex flex-col gap-1">
          <label htmlFor="suscripcion-empresa" className={CLASES_ETIQUETA}>
            Suscripción
          </label>
          <select
            id="suscripcion-empresa"
            value={suscripcion}
            onChange={function (evento) {
              actualizarParametro('suscripcion', evento.target.value);
            }}
            className={CLASES_CONTROL}
          >
            <option value="">Todas</option>
            {SITUACIONES_SUSCRIPCION.map(function (opcion) {
              return (
                <option key={opcion} value={opcion}>
                  {TEXTO_SUSCRIPCION[opcion]}
                </option>
              );
            })}
          </select>
        </div>
      </div>
      {contenido}
    </>
  );
}

export function PaginaEmpresas() {
  useTituloDocumento('Empresas');
  const { permisos } = useOperador();
  return permisos.includes(PERMISO_EMPRESAS_VER) ? <ListaEmpresas /> : <SinPermisoEmpresas />;
}
