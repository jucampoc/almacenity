import { ClipboardList } from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, Navigate, useNavigate } from 'react-router';
import { useQueryClient } from '@tanstack/react-query';
import { clavesVentas, crearPedidoCliente } from '../../api/ventas';
import {
  describirCambio,
  nombreLineaCarrito,
  subtotalCentavos,
  type CambioCarrito,
  type LineaCarrito,
} from '../../carrito/lineas';
import { useCompraCentral } from '../../carrito/useCompraCentral';
import { useComprasDisponibles } from '../../carrito/useComprasDisponibles';
import { useCarrito } from '../../carrito/useCarrito';
import { ErroresApi } from '../../componentes/formulario/ErroresApi';
import {
  CLASES_BOTON_PRINCIPAL,
  CLASES_BOTON_SECUNDARIO,
} from '../../componentes/formulario/estilos';
import { TAMANO_ICONO } from '../../componentes/iconos';
import { IndicadorCarga } from '../../componentes/IndicadorCarga';
import { MiniaturaProducto } from '../../componentes/MiniaturaProducto';
import { AvisoConflicto } from '../../componentes/pedidos/AvisoConflicto';
import { CampoNota } from '../../componentes/pedidos/CampoNota';
import { leerConflicto, type Conflicto } from '../../pedidos/conflictos';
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

const RUTA_CARRITO = '/catalogo/carrito';
const ORIGEN_CONFIRMAR: EstadoInicioSesion = { origen: RUTA_CONFIRMAR_PEDIDO };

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

function indicacionConflicto(conflicto: Conflicto): string {
  return conflicto.tipo === 'stock'
    ? 'Ajustamos el resumen a lo disponible. Revísalo y confirma de nuevo, o vuelve al carrito para cambiarlo.'
    : 'El resumen ya tiene los precios nuevos. Revísalo y confirma de nuevo.';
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
        {conflicto && (
          <AvisoConflicto conflicto={conflicto} indicacion={indicacionConflicto(conflicto)} />
        )}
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
      {conflicto && (
        <AvisoConflicto conflicto={conflicto} indicacion={indicacionConflicto(conflicto)} />
      )}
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
      <CampoNota valor={nota} alCambiar={asignarNota} />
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
  const comprasDisponibles = useComprasDisponibles();
  const compraCentral = useCompraCentral();
  if (cargando || compraCentral === 'cargando') {
    return <IndicadorCarga />;
  }
  if (!comprasDisponibles || compraCentral !== 'no_configurada') {
    return <Navigate to={RUTA_CARRITO} replace />;
  }
  if (!usuario) {
    return <Navigate to="/iniciar-sesion" replace state={ORIGEN_CONFIRMAR} />;
  }
  if (usuario.clase !== 'cliente') {
    return <Navigate to={RUTA_CARRITO} replace />;
  }
  return <FormularioConfirmacion />;
}
