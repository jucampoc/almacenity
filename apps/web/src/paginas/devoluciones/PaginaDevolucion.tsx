import type { DetalleDevolucion } from '@almacenity/tipos';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Undo2 } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Link, useLocation, useParams } from 'react-router';
import { ErrorApi } from '../../api/cliente';
import { clavesVentas, invalidarListasVentas, obtenerDevolucion } from '../../api/ventas';
import { AvisoExito } from '../../componentes/AvisoExito';
import { Etiqueta } from '../../componentes/Etiqueta';
import { CLASES_BOTON_PRINCIPAL } from '../../componentes/formulario/estilos';
import { TAMANO_ICONO } from '../../componentes/iconos';
import { MensajeError } from '../../componentes/MensajeError';
import { useTienePermiso } from '../../sesion/useTienePermiso';
import { formatearFecha, formatearFechaHora } from '../../utilidades/fechas';
import { formatearPesos } from '../../utilidades/formato';
import { useTituloDocumento } from '../../utilidades/useTituloDocumento';
import { rutaPedido } from '../pedidos/navegacion';
import { describirProducto, describirUnidades, ESTADOS_DEVOLUCION_ETIQUETA } from './formato';
import { AdjuntarFotoDevolucion } from './AdjuntarFotoDevolucion';
import { rutaListadoDevoluciones } from './navegacion';
import { ResolucionDevolucion } from './ResolucionDevolucion';

const ESTADO_NO_ENCONTRADO = 404;
const PATRON_ID = /^[1-9]\d*$/;
const MAXIMO_ID = 2147483647;
const CLASES_ENLACE_VOLVER =
  'inline-flex min-h-12 items-center gap-2 self-start rounded-sm px-2 -ml-2 text-boton text-texto-primario hover:underline';
const CLASES_SECCION = 'flex flex-col gap-3 rounded-lg border border-borde bg-superficie p-4';

function leerId(valor: string | undefined): number | null {
  if (!valor || !PATRON_ID.test(valor)) {
    return null;
  }
  const id = Number(valor);
  return id <= MAXIMO_ID ? id : null;
}

function Dato({ etiqueta, children }: { etiqueta: string; children: ReactNode }) {
  return (
    <>
      <dt className="text-texto-suave">{etiqueta}</dt>
      <dd className="text-right break-words text-texto">{children}</dd>
    </>
  );
}

function DevolucionInexistente({ rutaVolver }: { rutaVolver: string }) {
  return (
    <div className="flex flex-col items-center gap-3 px-4 py-8 text-center">
      <Undo2 size={TAMANO_ICONO.vacio} className="text-texto-suave" aria-hidden="true" />
      <h1 className="text-subtitulo font-semibold text-texto">No encontramos esta devolución</h1>
      <Link to={rutaVolver} className={CLASES_BOTON_PRINCIPAL}>
        Ir a devoluciones
      </Link>
    </div>
  );
}

function FotosDevolucion({ devolucion }: { devolucion: DetalleDevolucion }) {
  if (devolucion.fotos.length === 0) {
    return <p className="text-cuerpo-pequeno text-texto-suave">Sin fotos</p>;
  }
  return (
    <ul aria-label="Fotos de la devolución" className="grid grid-cols-2 gap-3 md:grid-cols-3">
      {devolucion.fotos.map(function (foto, indice) {
        const descripcion = `Foto ${indice + 1} de la devolución #${devolucion.id}`;
        return (
          <li key={foto.id}>
            <a
              href={foto.url}
              target="_blank"
              rel="noreferrer"
              aria-label={`Abrir ${descripcion.charAt(0).toLowerCase()}${descripcion.slice(1)}`}
              className="block overflow-hidden rounded-md border border-borde bg-fondo"
            >
              <img
                src={foto.url}
                alt={descripcion}
                loading="lazy"
                className="aspect-square w-full object-cover"
              />
            </a>
          </li>
        );
      })}
    </ul>
  );
}

function FichaDevolucion({ devolucion }: { devolucion: DetalleDevolucion }) {
  const estado = ESTADOS_DEVOLUCION_ETIQUETA[devolucion.estado];
  const enlazarPedido = useTienePermiso('pedidos.ver_todos');
  const clienteConsultas = useQueryClient();
  const [aviso, asignarAviso] = useState('');
  const pedido = `Pedido #${devolucion.pedido.numero}`;

  function alResolver(detalle: DetalleDevolucion) {
    clienteConsultas.setQueryData(clavesVentas.devolucion(detalle.id), detalle);
    void invalidarListasVentas(clienteConsultas);
    void clienteConsultas.invalidateQueries({ queryKey: clavesVentas.facturas });
    asignarAviso(detalle.estado === 'aprobada' ? 'Devolución aprobada' : 'Devolución rechazada');
  }

  function alSubirFoto(detalle: DetalleDevolucion) {
    clienteConsultas.setQueryData(clavesVentas.devolucion(detalle.id), detalle);
    void invalidarListasVentas(clienteConsultas);
    asignarAviso('Foto agregada a la devolución');
  }
  return (
    <>
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-titulo font-bold text-texto">Devolución #{devolucion.id}</h1>
        <Etiqueta variante={estado.variante}>{estado.etiqueta}</Etiqueta>
      </div>
      {aviso && <AvisoExito mensaje={aviso} />}
      {devolucion.estado === 'pendiente' && (
        <ResolucionDevolucion devolucion={devolucion} alResolver={alResolver} />
      )}
      <section aria-label="Datos de la devolución" className={CLASES_SECCION}>
        <p className="break-words text-cuerpo-destacado font-semibold text-texto">
          {describirProducto(devolucion.linea)}
        </p>
        <dl className="grid grid-cols-2 gap-x-3 gap-y-2 text-cuerpo">
          <Dato etiqueta="Fecha">{formatearFecha(devolucion.fecha)}</Dato>
          <Dato etiqueta="Pedido">
            {enlazarPedido ? (
              <Link
                to={rutaPedido(devolucion.pedido.numero)}
                className="font-medium text-primario underline"
              >
                {pedido}
              </Link>
            ) : (
              pedido
            )}
          </Dato>
          <Dato etiqueta="Cliente">{devolucion.cliente.nombre}</Dato>
          <Dato etiqueta="Devuelve">
            {`${describirUnidades(devolucion.cantidad)} de ${devolucion.linea.cantidadPedida}`}
          </Dato>
          <Dato etiqueta="Precio unitario">{formatearPesos(devolucion.linea.precioUnitario)}</Dato>
          <Dato etiqueta="Crédito">{formatearPesos(devolucion.montoCredito)}</Dato>
        </dl>
        <div className="flex flex-col gap-1">
          <span className="text-cuerpo-pequeno text-texto-suave">Motivo</span>
          <p className="break-words whitespace-pre-line text-texto">{devolucion.motivo}</p>
        </div>
        {devolucion.resolucion && (
          <p className="text-cuerpo-pequeno text-texto-suave">
            {`${estado.etiqueta} por ${devolucion.resolucion.usuario.nombre} el ${formatearFechaHora(
              devolucion.resolucion.fecha,
            )}`}
          </p>
        )}
      </section>
      <section aria-labelledby="titulo-fotos-devolucion" className={CLASES_SECCION}>
        <h2 id="titulo-fotos-devolucion" className="text-cuerpo-destacado font-semibold text-texto">
          Fotos
        </h2>
        <FotosDevolucion devolucion={devolucion} />
        {devolucion.estado === 'pendiente' && (
          <AdjuntarFotoDevolucion devolucion={devolucion} alSubir={alSubirFoto} />
        )}
      </section>
    </>
  );
}

export function PaginaDevolucion() {
  const { id } = useParams();
  const ubicacion = useLocation();
  const idDevolucion = leerId(id);
  useTituloDocumento(`Devolución #${id ?? ''}`);
  const rutaVolver = rutaListadoDevoluciones(ubicacion.search);

  const consulta = useQuery({
    queryKey: clavesVentas.devolucion(idDevolucion ?? 0),
    queryFn: function () {
      return obtenerDevolucion(idDevolucion as number);
    },
    enabled: idDevolucion !== null,
  });

  let contenido;
  if (idDevolucion === null) {
    contenido = <DevolucionInexistente rutaVolver={rutaVolver} />;
  } else if (consulta.isPending) {
    contenido = (
      <p role="status" className="py-8 text-center text-cuerpo text-texto-suave">
        Cargando la devolución…
      </p>
    );
  } else if (
    consulta.isError &&
    consulta.error instanceof ErrorApi &&
    consulta.error.estado === ESTADO_NO_ENCONTRADO
  ) {
    contenido = <DevolucionInexistente rutaVolver={rutaVolver} />;
  } else if (consulta.isError) {
    contenido = (
      <MensajeError
        error={consulta.error}
        alReintentar={function () {
          void consulta.refetch();
        }}
      />
    );
  } else {
    contenido = <FichaDevolucion devolucion={consulta.data} />;
  }

  return (
    <div className="flex max-w-3xl flex-col gap-4">
      <Link to={rutaVolver} className={CLASES_ENLACE_VOLVER}>
        <ArrowLeft size={TAMANO_ICONO.control} aria-hidden="true" />
        Volver a devoluciones
      </Link>
      {contenido}
    </div>
  );
}
