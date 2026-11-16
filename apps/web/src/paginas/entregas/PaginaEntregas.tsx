import type { PedidoEntrega } from '@almacenity/tipos';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { MapPin, Phone } from 'lucide-react';
import { ErrorApi, mensajesDeError } from '../../api/cliente';
import { clavesVentas, invalidarListasVentas, obtenerTableroEntregas } from '../../api/ventas';
import { AvisoExito } from '../../componentes/AvisoExito';
import { nombreLineaCarrito } from '../../carrito/lineas';
import { EstadoVacio } from '../../componentes/EstadoVacio';
import { EtiquetaEstadoPedido } from '../../componentes/EtiquetaEstadoPedido';
import { CLASES_BOTON_SECUNDARIO } from '../../componentes/formulario/estilos';
import { TAMANO_ICONO } from '../../componentes/iconos';
import { MensajeError } from '../../componentes/MensajeError';
import { useTienePermiso } from '../../sesion/useTienePermiso';
import { useTituloDocumento } from '../../utilidades/useTituloDocumento';
import { AccionesEntrega, type AccionEntrega } from './AccionesEntrega';

const URL_MAPAS = 'https://www.google.com/maps/search/?api=1&query=';

function enlaceTelefono(telefono: string): string {
  return `tel:${telefono.replace(/[^\d+]/g, '')}`;
}

function enlaceMapas(direccion: string): string {
  return `${URL_MAPAS}${encodeURIComponent(direccion)}`;
}

const ESTADO_CONFLICTO = 409;

const EXITOS: Record<AccionEntrega, (numero: number) => string> = {
  aceptar: function (numero) {
    return `Aceptaste el pedido #${numero}`;
  },
  iniciar: function (numero) {
    return `Iniciaste el reparto del pedido #${numero}`;
  },
  entregar: function (numero) {
    return `Pedido #${numero} entregado`;
  },
};

const FALLOS: Record<AccionEntrega, (numero: number) => string> = {
  aceptar: function (numero) {
    return `No se pudo aceptar el pedido #${numero}`;
  },
  iniciar: function (numero) {
    return `No se pudo iniciar el reparto del pedido #${numero}`;
  },
  entregar: function (numero) {
    return `No se pudo marcar como entregado el pedido #${numero}`;
  },
};

interface Manejadores {
  alCompletar: (accion: AccionEntrega, pedido: PedidoEntrega) => void;
  alFallar: (accion: AccionEntrega, numero: number, error: unknown) => void;
}

interface PropiedadesTarjeta extends Manejadores {
  pedido: PedidoEntrega;
  propio: boolean;
}

function TarjetaEntrega({ pedido, propio, alCompletar, alFallar }: PropiedadesTarjeta) {
  const cliente = pedido.cliente;
  return (
    <li
      aria-label={`Pedido #${pedido.numero}`}
      className="flex flex-col gap-3 rounded-lg border border-borde bg-superficie p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-subtitulo font-semibold text-texto">Pedido #{pedido.numero}</h3>
        <EtiquetaEstadoPedido estado={pedido.estado} interna />
      </div>
      <div className="flex flex-col gap-1">
        <p className="break-words text-cuerpo-destacado font-medium text-texto">{cliente.nombre}</p>
        <p className="break-words text-cuerpo text-texto">{cliente.direccion}</p>
        <p className="text-cuerpo-pequeno text-texto-suave">{cliente.telefono}</p>
      </div>
      {pedido.nota && (
        <div className="flex flex-col gap-0.5 rounded-md bg-advertencia-suave px-3 py-2">
          <span className="text-cuerpo-pequeno font-semibold text-advertencia-texto">
            Indicaciones
          </span>
          <p className="break-words whitespace-pre-line text-cuerpo text-advertencia-texto">
            {pedido.nota}
          </p>
        </div>
      )}
      <div className="flex flex-col gap-1">
        <span className="text-cuerpo-pequeno text-texto-suave">Productos</span>
        <ul aria-label={`Productos del pedido #${pedido.numero}`} className="flex flex-col gap-1">
          {pedido.lineas.map(function (linea) {
            return (
              <li key={linea.varianteId} className="flex gap-2 text-cuerpo text-texto">
                <span className="w-10 shrink-0 text-right font-semibold tabular-nums">
                  {linea.cantidad} ×
                </span>
                <span className="min-w-0 break-words">{nombreLineaCarrito(linea)}</span>
              </li>
            );
          })}
        </ul>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <a
          href={enlaceTelefono(cliente.telefono)}
          aria-label={`Llamar a ${cliente.nombre}`}
          className={CLASES_BOTON_SECUNDARIO}
        >
          <Phone size={TAMANO_ICONO.control} aria-hidden="true" />
          Llamar
        </a>
        <a
          href={enlaceMapas(cliente.direccion)}
          target="_blank"
          rel="noreferrer"
          aria-label={`Ver en mapas la dirección de ${cliente.nombre}`}
          className={CLASES_BOTON_SECUNDARIO}
        >
          <MapPin size={TAMANO_ICONO.control} aria-hidden="true" />
          Ver en mapas
        </a>
      </div>
      <AccionesEntrega
        pedido={pedido}
        propio={propio}
        alCompletar={alCompletar}
        alFallar={alFallar}
      />
    </li>
  );
}

interface PropiedadesGrupo extends Manejadores {
  propio: boolean;
  id: string;
  titulo: string;
  vacio: string;
  pedidos: PedidoEntrega[];
}

function GrupoEntregas({
  id,
  titulo,
  vacio,
  pedidos,
  propio,
  alCompletar,
  alFallar,
}: PropiedadesGrupo) {
  return (
    <section aria-labelledby={id} className="flex flex-col gap-3">
      <h2 id={id} className="text-subtitulo font-semibold text-texto">
        {titulo} <span className="text-texto-suave">({pedidos.length})</span>
      </h2>
      {pedidos.length === 0 ? (
        <EstadoVacio mensaje={vacio} />
      ) : (
        <ul aria-label={titulo} className="flex flex-col gap-3">
          {pedidos.map(function (pedido) {
            return (
              <TarjetaEntrega
                key={pedido.numero}
                pedido={pedido}
                propio={propio}
                alCompletar={alCompletar}
                alFallar={alFallar}
              />
            );
          })}
        </ul>
      )}
    </section>
  );
}

export function PaginaEntregas() {
  useTituloDocumento('Entregas');
  const clienteConsultas = useQueryClient();
  const gestionaEntregas = useTienePermiso('entregas.gestionar');
  const [exito, asignarExito] = useState('');
  const [fallo, asignarFallo] = useState('');
  const consulta = useQuery({
    queryKey: clavesVentas.tableroEntregas,
    queryFn: obtenerTableroEntregas,
    enabled: gestionaEntregas,
  });

  function alCompletar(accion: AccionEntrega, pedido: PedidoEntrega) {
    asignarFallo('');
    asignarExito(EXITOS[accion](pedido.numero));
    void invalidarListasVentas(clienteConsultas);
  }

  function alFallar(accion: AccionEntrega, numero: number, error: unknown) {
    asignarExito('');
    asignarFallo(`${FALLOS[accion](numero)}: ${mensajesDeError(error).join(' ')}`);
    if (error instanceof ErrorApi && error.estado === ESTADO_CONFLICTO) {
      void clienteConsultas.invalidateQueries({ queryKey: clavesVentas.tableroEntregas });
    }
  }

  let contenido;
  if (!gestionaEntregas) {
    contenido = (
      <p className="rounded-md bg-informacion-suave px-4 py-3 text-cuerpo text-informacion-texto">
        Tu acceso a esta sección es para asignar pedidos a repartidores. Esa función estará
        disponible próximamente.
      </p>
    );
  } else if (consulta.isPending) {
    contenido = (
      <p role="status" className="py-8 text-center text-cuerpo text-texto-suave">
        Cargando entregas…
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
  } else {
    contenido = (
      <>
        <GrupoEntregas
          id="titulo-mis-entregas"
          titulo="Mis entregas"
          vacio="No tienes entregas asignadas"
          pedidos={consulta.data.asignadas}
          propio
          alCompletar={alCompletar}
          alFallar={alFallar}
        />
        <GrupoEntregas
          id="titulo-disponibles"
          titulo="Disponibles"
          vacio="No hay pedidos disponibles para repartir"
          pedidos={consulta.data.disponibles}
          propio={false}
          alCompletar={alCompletar}
          alFallar={alFallar}
        />
      </>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-titulo font-bold text-texto">Entregas</h1>
      {exito && <AvisoExito mensaje={exito} />}
      {fallo && (
        <p
          role="alert"
          className="rounded-md bg-error-suave px-4 py-3 text-cuerpo text-error-texto"
        >
          {fallo}
        </p>
      )}
      {contenido}
    </div>
  );
}
