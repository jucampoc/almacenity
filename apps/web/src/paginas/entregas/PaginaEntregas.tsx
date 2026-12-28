import { Heading } from '@astryxdesign/core/Heading';
import type { PedidoEntrega } from '@almacenity/tipos';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { MapPin, Phone } from 'lucide-react';
import { Aviso } from '../../componentes/Aviso';
import { AnclaBoton } from '../../componentes/formulario/AnclaBoton';
import { ErrorApi, mensajesDeError } from '../../api/cliente';
import { clavesVentas, invalidarListasVentas, obtenerTableroEntregas } from '../../api/ventas';
import { AvisoExito } from '../../componentes/AvisoExito';
import { EstadoVacio } from '../../componentes/EstadoVacio';
import { EtiquetaEstadoPedido } from '../../componentes/EtiquetaEstadoPedido';
import { MensajeError } from '../../componentes/MensajeError';
import { useTienePermiso } from '../../sesion/useTienePermiso';
import { useTituloDocumento } from '../../utilidades/useTituloDocumento';
import { AccionesEntrega, type AccionEntrega } from './AccionesEntrega';
import { PanelDespacho } from './PanelDespacho';
import { ProductosEntrega } from './ProductosEntrega';

const URL_MAPAS = 'https://www.google.com/maps/search/?api=1&query=';

function enlaceTelefono(telefono: string): string {
  return `tel:${telefono.replace(/[^\d+]/g, '')}`;
}

function enlaceMapas(direccion: string): string {
  return `${URL_MAPAS}${encodeURIComponent(direccion)}`;
}

const ESTADO_CONFLICTO = 409;

const EXITOS: Record<AccionEntrega, (numero: number) => string> = {
  iniciar: function (numero) {
    return `Iniciaste el reparto del pedido #${numero}`;
  },
  entregar: function (numero) {
    return `Pedido #${numero} entregado`;
  },
};

const FALLOS: Record<AccionEntrega, (numero: number) => string> = {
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
}

function TarjetaEntrega({ pedido, alCompletar, alFallar }: PropiedadesTarjeta) {
  const cliente = pedido.cliente;
  return (
    <li
      aria-label={`Pedido #${pedido.numero}`}
      className="flex flex-col gap-3 rounded-lg border border-borde bg-superficie p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Heading level={3} className="text-subtitulo font-semibold">
          Pedido #{pedido.numero}
        </Heading>
        <EtiquetaEstadoPedido estado={pedido.estado} interna />
      </div>
      <div className="flex flex-col gap-1">
        <p className="break-words text-cuerpo-destacado font-medium text-texto">{cliente.nombre}</p>
        <p className="break-words text-cuerpo text-texto">{cliente.direccion}</p>
        {cliente.telefono && (
          <p className="text-cuerpo-pequeno text-texto-suave">{cliente.telefono}</p>
        )}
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
      <ProductosEntrega numero={pedido.numero} lineas={pedido.lineas} />
      <div className={cliente.telefono ? 'grid grid-cols-2 gap-2' : 'grid grid-cols-1 gap-2'}>
        {cliente.telefono && (
          <AnclaBoton
            href={enlaceTelefono(cliente.telefono)}
            aria-label={`Llamar a ${cliente.nombre}`}
            variante="secundario"
            icono={Phone}
          >
            Llamar
          </AnclaBoton>
        )}
        <AnclaBoton
          href={enlaceMapas(cliente.direccion)}
          target="_blank"
          rel="noreferrer"
          aria-label={`Ver en mapas la dirección de ${cliente.nombre}`}
          variante="secundario"
          icono={MapPin}
        >
          Ver en mapas
        </AnclaBoton>
      </div>
      <AccionesEntrega pedido={pedido} alCompletar={alCompletar} alFallar={alFallar} />
    </li>
  );
}

interface PropiedadesGrupo extends Manejadores {
  id: string;
  titulo: string;
  vacio: string;
  pedidos: PedidoEntrega[];
}

function GrupoEntregas({ id, titulo, vacio, pedidos, alCompletar, alFallar }: PropiedadesGrupo) {
  return (
    <section aria-labelledby={id} className="flex flex-col gap-3">
      <Heading level={2} id={id} className="text-subtitulo font-semibold">
        {titulo} <span className="text-texto-suave">({pedidos.length})</span>
      </Heading>
      {pedidos.length === 0 ? (
        <EstadoVacio mensaje={vacio} />
      ) : (
        <ul aria-label={titulo} className="flex flex-col gap-3">
          {pedidos.map(function (pedido) {
            return (
              <TarjetaEntrega
                key={pedido.numero}
                pedido={pedido}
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
  const asignaEntregas = useTienePermiso('entregas.asignar');
  const modoRepartidor = gestionaEntregas && !asignaEntregas;
  const [exito, asignarExito] = useState('');
  const [fallo, asignarFallo] = useState('');
  const consulta = useQuery({
    queryKey: clavesVentas.tableroEntregas,
    queryFn: obtenerTableroEntregas,
    enabled: modoRepartidor,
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
  if (asignaEntregas) {
    contenido = <PanelDespacho />;
  } else if (!gestionaEntregas) {
    contenido = null;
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
          alCompletar={alCompletar}
          alFallar={alFallar}
        />
      </>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <Heading level={1}>Entregas</Heading>
      {exito && <AvisoExito mensaje={exito} />}
      {fallo && (
        <Aviso role="alert" variante="error">
          {fallo}
        </Aviso>
      )}
      {contenido}
    </div>
  );
}
