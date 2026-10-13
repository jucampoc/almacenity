import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { useCarrito } from '../../carrito/useCarrito';
import {
  describirCambio,
  nombreLineaCarrito,
  subtotalCentavos,
  type CambioCarrito,
  type LineaCarrito,
} from '../../carrito/lineas';
import { SelectorCantidad } from '../../componentes/catalogo/SelectorCantidad';
import { ErroresApi } from '../../componentes/formulario/ErroresApi';
import {
  CLASES_BOTON_PRINCIPAL,
  CLASES_BOTON_SECUNDARIO,
} from '../../componentes/formulario/estilos';
import type { EstadoInicioSesion } from '../../rutas/navegacion';
import { useSesion } from '../../sesion/useSesion';
import { formatearPesos } from '../../utilidades/formato';
import { useTituloDocumento } from '../../utilidades/useTituloDocumento';
import { BotonWhatsApp } from './PanelWhatsApp';

const ORIGEN_CARRITO: EstadoInicioSesion = { origen: '/catalogo/carrito' };

function AccionProxima({ texto }: { texto: string }) {
  return (
    <button
      type="button"
      disabled
      aria-label={`${texto}, próximamente`}
      className={`${CLASES_BOTON_SECUNDARIO} flex flex-col`}
    >
      <span>{texto}</span>
      <span className="text-xs font-normal">Próximamente</span>
    </button>
  );
}

function AccionesFinales() {
  const { usuario } = useSesion();
  if (usuario?.rol === 'cliente') {
    return (
      <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
        <AccionProxima texto="Generar pedido" />
        <BotonWhatsApp />
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
      {!usuario && (
        <Link
          to="/iniciar-sesion"
          state={ORIGEN_CARRITO}
          className={`${CLASES_BOTON_PRINCIPAL} text-center`}
        >
          Iniciar sesión
        </Link>
      )}
      {!usuario && (
        <Link
          to="/registro"
          state={ORIGEN_CARRITO}
          className={`${CLASES_BOTON_SECUNDARIO} text-center`}
        >
          Crear cuenta
        </Link>
      )}
      <BotonWhatsApp />
    </div>
  );
}

interface PropiedadesLinea {
  linea: LineaCarrito;
}

function LineaDelCarrito({ linea }: PropiedadesLinea) {
  const { cambiarCantidad, quitar } = useCarrito();
  const nombre = nombreLineaCarrito(linea);
  return (
    <li
      aria-label={nombre}
      className={`flex gap-3 rounded-xl bg-white p-3 shadow-sm ${linea.noDisponible ? 'opacity-60' : ''}`}
    >
      {linea.fotoMiniatura ? (
        <img
          src={linea.fotoMiniatura}
          alt={linea.nombre}
          loading="lazy"
          className="h-20 w-20 shrink-0 rounded-lg bg-slate-100 object-cover"
        />
      ) : (
        <div
          role="img"
          aria-label={`${linea.nombre} sin foto`}
          className="flex h-20 w-20 shrink-0 items-center justify-center rounded-lg bg-slate-200 p-1 text-center text-xs text-slate-500"
        >
          {linea.nombre}
        </div>
      )}
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <span className="font-medium text-slate-800">{linea.nombre}</span>
        {linea.variante && <span className="text-sm text-slate-700">{linea.variante}</span>}
        <span className="text-xs text-slate-500">
          {linea.codigo}
          {linea.codigoVariante ? ` · ${linea.codigoVariante}` : ''}
        </span>
        {linea.noDisponible ? (
          <span className="text-sm font-medium text-red-700">Ya no está disponible</span>
        ) : (
          <>
            <span className="text-sm text-slate-600">{formatearPesos(linea.precio)} c/u</span>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <SelectorCantidad
                etiqueta={`Cantidad de ${nombre}`}
                valor={linea.cantidad}
                maximo={linea.disponible}
                alCambiar={function (cantidad) {
                  cambiarCantidad(linea.varianteId, cantidad);
                }}
              />
              <span className="font-semibold text-slate-900">
                {formatearPesos(subtotalCentavos(linea) / 100)}
              </span>
            </div>
          </>
        )}
        <button
          type="button"
          aria-label={`Quitar ${nombre}`}
          onClick={function () {
            quitar(linea.varianteId);
          }}
          className="self-start text-sm font-medium text-slate-700 underline"
        >
          Quitar
        </button>
      </div>
    </li>
  );
}

export function PaginaCarrito() {
  useTituloDocumento('Carrito');
  const { lineas, unidades, total, revalidar, vaciar } = useCarrito();
  const [cambios, asignarCambios] = useState<CambioCarrito[]>([]);
  const [error, asignarError] = useState<unknown>(null);
  const [revalidando, asignarRevalidando] = useState(lineas.length > 0);
  const [confirmandoVaciar, asignarConfirmandoVaciar] = useState(false);
  const revalidado = useRef(false);

  useEffect(
    function () {
      if (revalidado.current) {
        return;
      }
      revalidado.current = true;
      revalidar()
        .then(function (resultado) {
          if (resultado.length > 0) {
            asignarCambios(resultado);
          }
        })
        .catch(function (motivo: unknown) {
          asignarError(motivo);
        })
        .finally(function () {
          asignarRevalidando(false);
        });
    },
    [revalidar],
  );

  if (lineas.length === 0) {
    return (
      <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed border-slate-300 p-8 text-center">
        <h1 className="text-2xl font-bold text-slate-800">Carrito</h1>
        <p className="text-slate-600">Tu carrito está vacío</p>
        <Link to="/catalogo" className={CLASES_BOTON_PRINCIPAL}>
          Ver el catálogo
        </Link>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-2xl font-bold text-slate-800">Carrito</h1>
        <Link to="/catalogo" className="text-sm font-medium text-slate-700 underline">
          Seguir comprando
        </Link>
      </div>
      {revalidando && (
        <p role="status" className="text-sm text-slate-500">
          Actualizando tu carrito…
        </p>
      )}
      {cambios.length > 0 && (
        <div role="status" className="rounded-lg bg-amber-50 px-4 py-3 text-sm text-amber-900">
          <p className="font-medium">Actualizamos tu carrito:</p>
          <ul className="list-disc pl-5">
            {cambios.map(function (cambio) {
              const texto = describirCambio(cambio);
              return <li key={texto}>{texto}</li>;
            })}
          </ul>
        </div>
      )}
      <ErroresApi error={error} />
      <ul aria-label="Productos del carrito" className="flex flex-col gap-3">
        {lineas.map(function (linea) {
          return <LineaDelCarrito key={linea.varianteId} linea={linea} />;
        })}
      </ul>
      <section
        aria-label="Resumen del carrito"
        className="flex flex-col gap-3 rounded-xl bg-white p-4 shadow-sm"
      >
        <div className="flex items-center justify-between text-slate-700">
          <span>{unidades === 1 ? '1 unidad' : `${unidades} unidades`}</span>
          <span className="text-xl font-bold text-slate-900">Total {formatearPesos(total)}</span>
        </div>
        {confirmandoVaciar ? (
          <div
            role="alertdialog"
            aria-labelledby="mensaje-vaciar"
            className="flex flex-col gap-3 rounded-lg bg-amber-50 p-3"
          >
            <p id="mensaje-vaciar" className="text-sm text-amber-900">
              Se quitarán todos los productos del carrito.
            </p>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={function () {
                  vaciar();
                  asignarConfirmandoVaciar(false);
                }}
                className="rounded-lg bg-amber-700 px-4 py-2 text-sm font-semibold text-white"
              >
                Confirmar
              </button>
              <button
                type="button"
                onClick={function () {
                  asignarConfirmandoVaciar(false);
                }}
                className={CLASES_BOTON_SECUNDARIO}
              >
                Cancelar
              </button>
            </div>
          </div>
        ) : (
          <button
            type="button"
            onClick={function () {
              asignarConfirmandoVaciar(true);
            }}
            className="self-start text-sm font-medium text-red-700 underline"
          >
            Vaciar carrito
          </button>
        )}
        <AccionesFinales />
      </section>
    </div>
  );
}
