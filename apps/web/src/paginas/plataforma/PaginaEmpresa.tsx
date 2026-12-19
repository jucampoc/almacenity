import { useQuery } from '@tanstack/react-query';
import { ArrowLeft } from 'lucide-react';
import { Link, useParams } from 'react-router';
import type { EmpresaPlataforma } from '@almacenity/tipos';
import { ErrorApi } from '../../api/cliente';
import { clavesEmpresas, obtenerEmpresa } from '../../api/empresasPlataforma';
import { EstadoVacio } from '../../componentes/EstadoVacio';
import { MensajeError } from '../../componentes/MensajeError';
import { CLASES_BOTON_TEXTO } from '../../componentes/formulario/estilos';
import { TAMANO_ICONO } from '../../componentes/iconos';
import { formatearFechaHora } from '../../utilidades/fechas';
import { formatearPesos } from '../../utilidades/formato';
import { useTituloDocumento } from '../../utilidades/useTituloDocumento';
import { formatearDia } from '../reportes/formato';
import { CargandoSoporte } from './CargandoSoporte';
import { CobroEmpresa } from './CobroEmpresa';
import { CodigoEmpresa } from './CodigoEmpresa';
import { CorreoProbado } from './CorreoProbado';
import { Dato } from './Dato';
import { EstadoEmpresa } from './EstadoEmpresa';
import { EtiquetasEmpresa } from './EtiquetasEmpresa';
import { HistorialSuscripciones } from './HistorialSuscripciones';
import { InvitacionAdministrador } from './InvitacionAdministrador';
import { SinPermisoEmpresas } from './SinPermisoEmpresas';
import { SubdominioEmpresa } from './SubdominioEmpresa';
import { SuscripcionEmpresa } from './SuscripcionEmpresa';
import { TerminacionSuscripcion } from './TerminacionSuscripcion';
import {
  CLASES_TARJETA,
  PERMISO_EMPRESAS_CREAR,
  PERMISO_EMPRESAS_SUBDOMINIO,
  PERMISO_EMPRESAS_SUSCRIPCION,
  PERMISO_EMPRESAS_SUSPENDER,
  PERMISO_EMPRESAS_VER,
  RUTA_EMPRESAS,
  TEXTO_ESTADO_EMPRESA,
  TEXTO_SUSCRIPCION,
  formatearLimites,
  siONo,
} from './textos';
import { useOperador } from './useOperador';

function GestionEmpresa({ empresa }: { empresa: EmpresaPlataforma }) {
  const { permisos } = useOperador();
  const puedeCrear = permisos.includes(PERMISO_EMPRESAS_CREAR);
  const gestionaSuscripcion = permisos.includes(PERMISO_EMPRESAS_SUSCRIPCION);
  const sinCodigo = empresa.codigoEmpresa === null;
  return (
    <>
      <header className="flex flex-col gap-2">
        <h1 className="break-words text-titulo font-bold text-texto">{empresa.nombre}</h1>
        <EtiquetasEmpresa empresa={empresa} />
      </header>
      <section aria-labelledby="titulo-datos-empresa" className={CLASES_TARJETA}>
        <h2 id="titulo-datos-empresa" className="text-subtitulo font-semibold text-texto">
          Datos de la empresa
        </h2>
        <dl className="grid grid-cols-1 gap-3 @lg:grid-cols-2 @4xl:grid-cols-3">
          <Dato etiqueta="Código de empresa">
            {empresa.codigoEmpresa ?? 'Pendiente de asignar'}
          </Dato>
          <Dato etiqueta="Subdominio">{empresa.subdominio}</Dato>
          <Dato etiqueta="Identificador">{empresa.identificador}</Dato>
          <Dato etiqueta="Estado operativo">{TEXTO_ESTADO_EMPRESA[empresa.estadoOperativo]}</Dato>
          <Dato etiqueta="Suscripción">{TEXTO_SUSCRIPCION[empresa.situacionSuscripcion]}</Dato>
          {empresa.suscripcion && (
            <>
              <Dato etiqueta="Plan">{empresa.suscripcion.plan}</Dato>
              <Dato etiqueta="Precio pactado">
                {formatearPesos(empresa.suscripcion.precioPactadoCop)} al mes
              </Dato>
              <Dato etiqueta="Límites contratados">{formatearLimites(empresa.suscripcion)}</Dato>
              <Dato etiqueta="Contratada">{formatearDia(empresa.suscripcion.contratadaEl)}</Dato>
              <Dato etiqueta="Estado comercial">
                {TEXTO_SUSCRIPCION[empresa.suscripcion.estadoComercial]}
              </Dato>
              <Dato etiqueta="Próximo pago, a más tardar">
                {formatearDia(empresa.suscripcion.periodoPendienteDesde)}
              </Dato>
              <Dato etiqueta="Fin de la gracia">
                {formatearDia(empresa.suscripcion.graciaHasta)}
              </Dato>
              {empresa.suscripcion.terminaEl !== null && (
                <Dato etiqueta="Termina el">{formatearDia(empresa.suscripcion.terminaEl)}</Dato>
              )}
            </>
          )}
          <Dato etiqueta="Publicada">{siONo(empresa.activa)}</Dato>
          <Dato etiqueta="Creada">{formatearFechaHora(empresa.creadoEn)}</Dato>
        </dl>
        <p className="text-cuerpo-pequeno text-texto-suave">
          Los pedidos, clientes, productos y demás datos internos de la empresa no se pueden
          consultar desde la plataforma.
        </p>
      </section>
      <div className="grid grid-cols-1 items-start gap-4 @4xl:grid-cols-2">
        {puedeCrear && sinCodigo && <CodigoEmpresa empresaId={empresa.id} />}
        {puedeCrear && !sinCodigo && !empresa.interna && (
          <InvitacionAdministrador empresaId={empresa.id} />
        )}
        {gestionaSuscripcion && !empresa.interna && (
          <CorreoProbado>
            {empresa.suscripcion && (
              <CobroEmpresa empresaId={empresa.id} suscripcion={empresa.suscripcion} />
            )}
            <SuscripcionEmpresa
              key={`suscripcion:${empresa.suscripcion?.id ?? 0}`}
              empresa={empresa}
            />
          </CorreoProbado>
        )}
        {gestionaSuscripcion && empresa.suscripcion && (
          <TerminacionSuscripcion
            key={`terminacion:${empresa.suscripcion.id}`}
            empresaId={empresa.id}
            suscripcion={empresa.suscripcion}
          />
        )}
        {permisos.includes(PERMISO_EMPRESAS_SUBDOMINIO) && <SubdominioEmpresa empresa={empresa} />}
        {permisos.includes(PERMISO_EMPRESAS_SUSPENDER) && !empresa.interna && (
          <EstadoEmpresa empresa={empresa} />
        )}
      </div>
      {gestionaSuscripcion && !empresa.interna && <HistorialSuscripciones empresaId={empresa.id} />}
    </>
  );
}

function FichaEmpresa({ id }: { id: number }) {
  const consulta = useQuery({
    queryKey: clavesEmpresas.empresa(id),
    queryFn: function () {
      return obtenerEmpresa(id);
    },
    enabled: Number.isSafeInteger(id) && id > 0,
  });
  useTituloDocumento(consulta.data?.nombre ?? 'Empresa');

  if (
    !Number.isSafeInteger(id) ||
    id < 1 ||
    (consulta.error instanceof ErrorApi && consulta.error.estado === 404)
  ) {
    return <EstadoVacio mensaje="La empresa no existe." />;
  }
  if (consulta.isPending) {
    return <CargandoSoporte />;
  }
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
  return <GestionEmpresa empresa={consulta.data} />;
}

export function PaginaEmpresa() {
  const id = Number(useParams().id);
  const { permisos } = useOperador();
  if (!permisos.includes(PERMISO_EMPRESAS_VER)) {
    return <SinPermisoEmpresas />;
  }
  return (
    <>
      <Link to={RUTA_EMPRESAS} className={`${CLASES_BOTON_TEXTO} min-h-12 self-start`}>
        <ArrowLeft size={TAMANO_ICONO.control} aria-hidden="true" />
        Volver a las empresas
      </Link>
      <FichaEmpresa key={id} id={id} />
    </>
  );
}
