import { Heading } from '@astryxdesign/core/Heading';
import type { ClienteResumen, PedidoConCliente } from '@almacenity/tipos';
import { useQueryClient } from '@tanstack/react-query';
import { CircleCheck, ClipboardList } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { Boton } from '../../componentes/formulario/Boton';
import { EnlaceBoton } from '../../componentes/formulario/EnlaceBoton';
import { clavesVentas, crearPedidoPorCliente } from '../../api/ventas';
import { nombreLineaCarrito } from '../../carrito/lineas';
import { DescarteBorrador } from '../../componentes/formulario/DescarteBorrador';
import { ErroresApi } from '../../componentes/formulario/ErroresApi';
import { TAMANO_ICONO } from '../../componentes/iconos';
import { AvisoConflicto } from '../../componentes/pedidos/AvisoConflicto';
import { CampoNota } from '../../componentes/pedidos/CampoNota';
import {
  claveIdempotenciaEmpleado,
  descartarClaveIdempotencia,
  firmaPedidoPorCliente,
  obtenerClaveIdempotencia,
} from '../../pedidos/claveIdempotencia';
import { leerConflicto, type Conflicto } from '../../pedidos/conflictos';
import { useSesion } from '../../sesion/useSesion';
import { formatearPesos } from '../../utilidades/formato';
import { useTituloDocumento } from '../../utilidades/useTituloDocumento';
import {
  BORRADOR_VACIO,
  claveBorradorPedido,
  guardarBorradorPedido,
  leerBorradorPedido,
} from './nuevo/borrador';
import { PasoCliente } from './nuevo/PasoCliente';
import { EditorLineasPedido } from '../../componentes/pedidos/EditorLineasPedido';
import { aplicarConflicto } from '../../pedidos/lineasPedido';
import { useLineasPedido } from '../../pedidos/useLineasPedido';
import { RUTA_PEDIDOS, rutaPedido } from './navegacion';

const INDICACIONES: Record<Conflicto['tipo'], string> = {
  stock: 'Ajustamos las cantidades a lo disponible. Revisa el pedido y vuelve a confirmarlo.',
  precio: 'Actualizamos los precios del pedido. Revísalo y vuelve a confirmarlo.',
};

function ResumenCreado({
  pedido,
  alCrearOtro,
}: {
  pedido: PedidoConCliente;
  alCrearOtro: () => void;
}) {
  return (
    <div className="flex flex-col gap-4">
      <div
        role="status"
        className="flex flex-col items-center gap-2 rounded-lg border border-borde bg-superficie p-6 text-center"
      >
        <CircleCheck size={TAMANO_ICONO.vacio} className="text-exito" aria-hidden="true" />
        <Heading level={1}>
          Pedido #{pedido.numero} creado para {pedido.cliente.nombre}
        </Heading>
      </div>
      <section
        aria-label="Detalle del pedido creado"
        className="flex flex-col rounded-lg border border-borde bg-superficie px-4 py-1"
      >
        <ul className="divide-y divide-borde">
          {pedido.lineas.map(function (linea) {
            const nombre = nombreLineaCarrito(linea);
            return (
              <li key={linea.varianteId} aria-label={nombre} className="flex gap-3 py-3">
                <div className="flex min-w-0 flex-1 flex-col gap-1">
                  <span className="font-medium text-texto">{linea.nombre}</span>
                  {linea.variante && (
                    <span className="text-cuerpo-pequeno text-texto">{linea.variante}</span>
                  )}
                  <span className="text-cuerpo-pequeno text-texto-suave">
                    {linea.cantidad} × {formatearPesos(linea.precioUnitario)}
                  </span>
                </div>
                <span className="font-semibold text-texto tabular-nums">
                  {formatearPesos(linea.subtotal)}
                </span>
              </li>
            );
          })}
        </ul>
        <div className="flex items-center justify-between border-t border-borde py-3">
          <span className="text-texto">Total</span>
          <span className="text-precio font-bold text-texto tabular-nums">
            {formatearPesos(pedido.total)}
          </span>
        </div>
      </section>
      <div className="flex flex-col gap-2 sm:flex-row">
        <EnlaceBoton to={rutaPedido(pedido.numero)} variante="principal">
          Ver pedido
        </EnlaceBoton>
        <Boton onClick={alCrearOtro} variante="secundario">
          Crear otro pedido
        </Boton>
        <EnlaceBoton to={RUTA_PEDIDOS} variante="secundario">
          Volver a pedidos
        </EnlaceBoton>
      </div>
    </div>
  );
}

function FormularioNuevoPedido({ usuarioId }: { usuarioId: number }) {
  const clienteConsultas = useQueryClient();
  const claveBorrador = claveBorradorPedido(usuarioId);
  const almacenClave = claveIdempotenciaEmpleado(usuarioId);
  const [inicial] = useState(function () {
    return leerBorradorPedido(claveBorrador);
  });
  const [cliente, asignarCliente] = useState<ClienteResumen | null>(inicial.cliente);
  const { lineas, asignarLineas, agregar, cambiarCantidad, quitar } = useLineasPedido(
    inicial.lineas,
  );
  const [nota, asignarNota] = useState(inicial.nota);
  const [conflicto, asignarConflicto] = useState<Conflicto | null>(null);
  const [error, asignarError] = useState<unknown>(null);
  const [enviando, asignarEnviando] = useState(false);
  const [creado, asignarCreado] = useState<PedidoConCliente | null>(null);

  useEffect(
    function () {
      if (creado === null) {
        guardarBorradorPedido(claveBorrador, { cliente, lineas, nota });
      }
    },
    [claveBorrador, cliente, lineas, nota, creado],
  );

  const disponibles = lineas.filter(function (linea) {
    return !linea.noDisponible;
  });

  function reiniciar() {
    asignarCliente(BORRADOR_VACIO.cliente);
    asignarLineas(BORRADOR_VACIO.lineas);
    asignarNota(BORRADOR_VACIO.nota);
    asignarConflicto(null);
    asignarError(null);
  }

  async function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    if (!cliente || disponibles.length === 0 || enviando) {
      return;
    }
    asignarEnviando(true);
    asignarError(null);
    asignarConflicto(null);
    const textoNota = nota.trim();
    const claveIdempotencia = obtenerClaveIdempotencia(
      firmaPedidoPorCliente(cliente.id, disponibles),
      almacenClave,
    );
    try {
      const pedido = await crearPedidoPorCliente({
        clienteId: cliente.id,
        lineas: disponibles.map(function (linea) {
          return {
            varianteId: linea.varianteId,
            cantidad: linea.cantidad,
            precioEsperado: linea.precio,
          };
        }),
        ...(textoNota ? { nota: textoNota } : {}),
        claveIdempotencia,
      });
      descartarClaveIdempotencia(almacenClave);
      guardarBorradorPedido(claveBorrador, BORRADOR_VACIO);
      void clienteConsultas.invalidateQueries({ queryKey: clavesVentas.todas });
      asignarCreado(pedido);
      reiniciar();
    } catch (motivo) {
      const nuevo = leerConflicto(motivo);
      if (nuevo) {
        asignarConflicto(nuevo);
        asignarLineas(aplicarConflicto(lineas, nuevo));
      } else {
        asignarError(motivo);
      }
    } finally {
      asignarEnviando(false);
    }
  }

  function descartar() {
    reiniciar();
    guardarBorradorPedido(claveBorrador, BORRADOR_VACIO);
    descartarClaveIdempotencia(almacenClave);
  }

  if (creado) {
    return (
      <ResumenCreado
        pedido={creado}
        alCrearOtro={function () {
          asignarCreado(null);
        }}
      />
    );
  }

  const hayAlgo = cliente !== null || lineas.length > 0 || nota.trim() !== '';

  return (
    <form onSubmit={enviar} className="flex flex-col gap-6">
      <Heading level={1}>Nuevo pedido</Heading>
      <PasoCliente
        cliente={cliente}
        alElegir={function (elegido) {
          asignarCliente(elegido);
          asignarConflicto(null);
          asignarError(null);
        }}
      />
      <EditorLineasPedido
        titulo="2. Productos"
        habilitado={cliente !== null}
        avisoDeshabilitado="Elige primero un cliente."
        lineas={lineas}
        alAgregar={agregar}
        alCambiarCantidad={cambiarCantidad}
        alQuitar={quitar}
      />
      <section aria-labelledby="paso-confirmar" className="flex flex-col gap-3">
        <Heading level={2} id="paso-confirmar" className="text-subtitulo font-semibold">
          3. Confirmar
        </Heading>
        <CampoNota valor={nota} alCambiar={asignarNota} />
        {conflicto && (
          <AvisoConflicto conflicto={conflicto} indicacion={INDICACIONES[conflicto.tipo]} />
        )}
        <ErroresApi error={error} />
        <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-start">
          <Boton
            type="submit"
            disabled={enviando || cliente === null || disponibles.length === 0}
            variante="principal"
            icono={ClipboardList}
          >
            {enviando ? 'Creando…' : 'Crear pedido'}
          </Boton>
          {hayAlgo && (
            <DescarteBorrador
              mensaje="Se borrarán el cliente elegido, los productos y la nota de este pedido."
              textoBoton="Descartar pedido"
              alDescartar={descartar}
            />
          )}
        </div>
      </section>
    </form>
  );
}

export function PaginaNuevoPedido() {
  useTituloDocumento('Nuevo pedido');
  const { usuario } = useSesion();
  if (!usuario) {
    return null;
  }
  return <FormularioNuevoPedido key={usuario.id} usuarioId={usuario.id} />;
}
