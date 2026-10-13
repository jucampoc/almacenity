import type { LineaPrecioCambiado, LineaSinStock } from '@almacenity/tipos';
import { ClipboardList, TriangleAlert } from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, Navigate, useNavigate } from 'react-router';
import { useQueryClient } from '@tanstack/react-query';
import {
  clavesVentas,
  crearPedidoCliente,
  lineasPrecioCambiado,
  lineasSinStock,
} from '../../api/ventas';
import {
  describirCambio,
  nombreLineaCarrito,
  subtotalCentavos,
  type CambioCarrito,
  type LineaCarrito,
} from '../../carrito/lineas';
import { useCarrito } from '../../carrito/useCarrito';
import { ErroresApi } from '../../componentes/formulario/ErroresApi';
import {
  CLASES_AYUDA,
  CLASES_BOTON_PRINCIPAL,
  CLASES_BOTON_SECUNDARIO,
  CLASES_CONTROL,
  CLASES_ETIQUETA,
} from '../../componentes/formulario/estilos';
import { TAMANO_ICONO } from '../../componentes/iconos';
import { IndicadorCarga } from '../../componentes/IndicadorCarga';
import { MiniaturaProducto } from '../../componentes/MiniaturaProducto';
import {
  descartarClaveIdempotencia,
  firmaCarrito,
  obtenerClaveIdempotencia,
} from '../../pedidos/claveIdempotencia';
import { rutaPedidoRecibido, type EstadoPedidoRecibido } from '../../pedidos/pedidoRecibido';
import type { EstadoInicioSesion } from '../../rutas/navegacion';
import { useSesion } from '../../sesion/useSesion';
import { formatearPesos } from '../../utilidades/formato';
import { useTituloDocumento } from '../../utilidades/useTituloDocumento';
import { RUTA_CONFIRMAR_PEDIDO } from './PaginaCarrito';

export const MAXIMO_NOTA = 500;
const RUTA_CARRITO = '/catalogo/carrito';
const ORIGEN_CONFIRMAR: EstadoInicioSesion = { origen: RUTA_CONFIRMAR_PEDIDO };

type Conflicto =
  { tipo: 'stock'; lineas: LineaSinStock[] } | { tipo: 'precio'; lineas: LineaPrecioCambiado[] };

function describirSinStock(linea: LineaSinStock): string {
  if (linea.motivo === 'no_disponible') {
    return `${linea.nombre}: ya no está disponible`;
  }
  return `${linea.nombre}: pediste ${linea.solicitado}, hay ${linea.disponible}`;
}

function describirPrecio(linea: LineaPrecioCambiado): string {
  const nuevo =
    linea.precioActual === null ? 'sin precio vigente' : formatearPesos(linea.precioActual);
  return `${linea.nombre}: antes ${formatearPesos(linea.precioEsperado)}, ahora ${nuevo}`;
}

function AvisoConflicto({ conflicto }: { conflicto: Conflicto }) {
  const titulo =
    conflicto.tipo === 'stock'
      ? 'Algunos productos no tienen stock suficiente'
      : 'El precio de algunos productos cambió';
  const detalle =
    conflicto.tipo === 'stock'
      ? conflicto.lineas.map(describirSinStock)
      : conflicto.lineas.map(describirPrecio);
  const indicacion =
    conflicto.tipo === 'stock'
      ? 'Ajustamos el resumen a lo disponible. Revísalo y confirma de nuevo, o vuelve al carrito para cambiarlo.'
      : 'El resumen ya tiene los precios nuevos. Revísalo y confirma de nuevo.';
  return (
    <div
      role="alert"
      className="flex gap-2 rounded-md bg-advertencia-suave px-4 py-3 text-cuerpo text-advertencia-texto"
    >
      <TriangleAlert size={TAMANO_ICONO.control} className="mt-0.5 shrink-0" aria-hidden="true" />
      <div className="flex flex-col gap-1">
        <p className="font-semibold">{titulo}</p>
        <ul className="list-disc pl-5">
          {detalle.map(function (texto) {
            return <li key={texto}>{texto}</li>;
          })}
        </ul>
        <p className="text-cuerpo-pequeno">{indicacion}</p>
      </div>
    </div>
  );
}

function LineaResumen({ linea }: { linea: LineaCarrito }) {
  const nombre = nombreLineaCarrito(linea);
  return (
    <li aria-label={nombre} className="flex gap-3 py-3">
      <MiniaturaProducto
        foto={
          linea.fotoMiniatura
            ? { url: linea.fotoMiniatura, urlMiniatura: linea.fotoMiniatura }
            : null
        }
        nombre={linea.nombre}
        tamano="mediana"
      />
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <span className="font-medium text-texto">{linea.nombre}</span>
        {linea.variante && <span className="text-cuerpo-pequeno text-texto">{linea.variante}</span>}
        <span className="text-cuerpo-pequeno text-texto-suave">
          {linea.cantidad} × {formatearPesos(linea.precio)}
        </span>
      </div>
      <span className="font-semibold text-texto">
        {formatearPesos(subtotalCentavos(linea) / 100)}
      </span>
    </li>
  );
}

function filtrarCambios(cambios: CambioCarrito[], conflicto: Conflicto): CambioCarrito[] {
  const nombres = new Set<string>(
    conflicto.lineas.map(function (linea) {
      return linea.nombre;
    }),
  );
  return cambios.filter(function (cambio) {
    return !nombres.has(cambio.nombre);
  });
}

function leerConflicto(error: unknown): Conflicto | null {
  const sinStock = lineasSinStock(error);
  if (sinStock.length > 0) {
    return { tipo: 'stock', lineas: sinStock };
  }
  const precios = lineasPrecioCambiado(error);
  if (precios.length > 0) {
    return { tipo: 'precio', lineas: precios };
  }
  return null;
}

function FormularioConfirmacion() {
  const { lineas, total, revalidar, vaciar } = useCarrito();
  const navegar = useNavigate();
  const clienteConsultas = useQueryClient();
  const [nota, asignarNota] = useState('');
  const [cambios, asignarCambios] = useState<CambioCarrito[]>([]);
  const [conflicto, asignarConflicto] = useState<Conflicto | null>(null);
  const [error, asignarError] = useState<unknown>(null);
  const [revalidando, asignarRevalidando] = useState(lineas.length > 0);
  const [enviando, asignarEnviando] = useState(false);
  const revalidado = useRef(false);

  const disponibles = lineas.filter(function (linea) {
    return !linea.noDisponible;
  });
  const excluidas = lineas.filter(function (linea) {
    return linea.noDisponible;
  });

  useEffect(
    function () {
      if (revalidado.current) {
        return;
      }
      revalidado.current = true;
      revalidar()
        .then(asignarCambios)
        .catch(function (motivo: unknown) {
          asignarError(motivo);
        })
        .finally(function () {
          asignarRevalidando(false);
        });
    },
    [revalidar],
  );

  async function revalidarTrasConflicto(nuevo: Conflicto) {
    asignarRevalidando(true);
    try {
      asignarCambios(filtrarCambios(await revalidar(), nuevo));
    } catch (motivo) {
      asignarError(motivo);
    } finally {
      asignarRevalidando(false);
    }
  }

  async function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    if (enviando || disponibles.length === 0) {
      return;
    }
    asignarEnviando(true);
    asignarError(null);
    asignarConflicto(null);
    asignarCambios([]);
    const claveIdempotencia = obtenerClaveIdempotencia(firmaCarrito(disponibles));
    const textoNota = nota.trim();
    try {
      const pedido = await crearPedidoCliente({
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
      descartarClaveIdempotencia();
      void clienteConsultas.invalidateQueries({ queryKey: clavesVentas.misPedidos });
      const estado: EstadoPedidoRecibido = { pedido };
      navegar(rutaPedidoRecibido(pedido.numero), { replace: true, state: estado });
      vaciar();
    } catch (motivo) {
      const nuevo = leerConflicto(motivo);
      asignarEnviando(false);
      if (nuevo) {
        asignarConflicto(nuevo);
        await revalidarTrasConflicto(nuevo);
      } else {
        asignarError(motivo);
      }
    }
  }

  if (disponibles.length === 0 && !revalidando) {
    return (
      <div className="flex flex-col items-center gap-3 rounded-lg border border-dashed border-borde-interactivo p-8 text-center">
        <h1 className="text-titulo font-bold text-texto">Confirmar pedido</h1>
        {conflicto && <AvisoConflicto conflicto={conflicto} />}
        <ErroresApi error={error} />
        <p className="text-texto-suave">No hay productos disponibles para pedir</p>
        <Link to={RUTA_CARRITO} className={CLASES_BOTON_PRINCIPAL}>
          Volver al carrito
        </Link>
      </div>
    );
  }

  return (
    <form onSubmit={enviar} className="flex flex-col gap-4">
      <h1 className="text-titulo font-bold text-texto">Confirmar pedido</h1>
      {revalidando && (
        <p role="status" className="text-cuerpo-pequeno text-texto-suave">
          Actualizando tu pedido…
        </p>
      )}
      {conflicto && <AvisoConflicto conflicto={conflicto} />}
      {cambios.length > 0 && (
        <div
          role="status"
          className="rounded-md bg-advertencia-suave px-4 py-3 text-cuerpo-pequeno text-advertencia-texto"
        >
          <p className="font-medium">Actualizamos tu pedido:</p>
          <ul className="list-disc pl-5">
            {cambios.map(function (cambio) {
              const texto = describirCambio(cambio);
              return <li key={texto}>{texto}</li>;
            })}
          </ul>
        </div>
      )}
      {excluidas.length > 0 && (
        <div
          role="status"
          className="rounded-md bg-informacion-suave px-4 py-3 text-cuerpo-pequeno text-informacion-texto"
        >
          <p className="font-medium">Estos productos no están disponibles y no se incluirán:</p>
          <ul className="list-disc pl-5">
            {excluidas.map(function (linea) {
              const nombre = nombreLineaCarrito(linea);
              return <li key={linea.varianteId}>{nombre}</li>;
            })}
          </ul>
        </div>
      )}
      <section
        aria-label="Resumen del pedido"
        className="flex flex-col rounded-lg border border-borde bg-superficie px-4 py-1"
      >
        <ul aria-label="Productos del pedido" className="divide-y divide-borde">
          {disponibles.map(function (linea) {
            return <LineaResumen key={linea.varianteId} linea={linea} />;
          })}
        </ul>
        <div className="flex items-center justify-between border-t border-borde py-3">
          <span className="text-texto">Total</span>
          <span className="text-subtitulo font-bold text-texto">{formatearPesos(total)}</span>
        </div>
      </section>
      <div className="flex flex-col gap-2">
        <label htmlFor="nota-pedido" className={CLASES_ETIQUETA}>
          Indicaciones para la bodega (opcional)
        </label>
        <textarea
          id="nota-pedido"
          rows={3}
          maxLength={MAXIMO_NOTA}
          aria-describedby="contador-nota"
          value={nota}
          onChange={function (evento) {
            asignarNota(evento.target.value);
          }}
          className={CLASES_CONTROL}
        />
        <p id="contador-nota" className={`${CLASES_AYUDA} self-end`}>
          {`${nota.length}/${MAXIMO_NOTA}`}
        </p>
      </div>
      <ErroresApi error={error} />
      <div className="flex flex-col gap-2 sm:flex-row">
        <button type="submit" disabled={enviando || revalidando} className={CLASES_BOTON_PRINCIPAL}>
          <ClipboardList size={TAMANO_ICONO.control} aria-hidden="true" />
          {enviando ? 'Enviando…' : 'Confirmar pedido'}
        </button>
        <Link to={RUTA_CARRITO} className={`${CLASES_BOTON_SECUNDARIO} text-center`}>
          Volver al carrito
        </Link>
      </div>
    </form>
  );
}

export function PaginaConfirmarPedido() {
  useTituloDocumento('Confirmar pedido');
  const { usuario, cargando } = useSesion();
  if (cargando) {
    return <IndicadorCarga />;
  }
  if (!usuario) {
    return <Navigate to="/iniciar-sesion" replace state={ORIGEN_CONFIRMAR} />;
  }
  if (usuario.rol !== 'cliente') {
    return <Navigate to={RUTA_CARRITO} replace />;
  }
  return <FormularioConfirmacion />;
}
