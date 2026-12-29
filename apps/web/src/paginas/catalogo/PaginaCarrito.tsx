import { Heading } from '@astryxdesign/core/Heading';
import { ArrowLeft, ClipboardList, ImageOff, Info, LogOut } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { EnlaceTexto } from '../../componentes/formulario/EnlaceTexto';
import { Aviso } from '../../componentes/Aviso';
import { Boton } from '../../componentes/formulario/Boton';
import { EnlaceBoton } from '../../componentes/formulario/EnlaceBoton';
import { useCarrito } from '../../carrito/useCarrito';
import { useComprasDisponibles } from '../../carrito/useComprasDisponibles';
import { useCompraCentral } from '../../carrito/useCompraCentral';
import { useCatalogo } from '../../catalogo/contexto';
import { AvisoCompraMinima } from '../../componentes/catalogo/AvisoCompraMinima';
import { AvisoCompraNoDisponible } from '../../componentes/catalogo/AvisoCompraNoDisponible';
import { BotonContinuarCompra } from '../../componentes/catalogo/BotonContinuarCompra';
import {
  MAXIMO_LINEAS_CARRITO,
  describirCambio,
  nombreLineaCarrito,
  subtotalCentavos,
  type CambioCarrito,
  type LineaCarrito,
} from '../../carrito/lineas';
import { SelectorCantidad } from '../../componentes/catalogo/SelectorCantidad';
import { ErroresApi } from '../../componentes/formulario/ErroresApi';
import { TAMANO_ICONO } from '../../componentes/iconos';
import type { EstadoInicioSesion } from '../../rutas/navegacion';
import { useSesion } from '../../sesion/useSesion';
import { useTienePermiso } from '../../sesion/useTienePermiso';
import { formatearPesos } from '../../utilidades/formato';
import { leerVolverAPedir, type ResumenVolverAPedir } from '../../pedidos/volverAPedir';
import { useEstadoNavegacion } from '../../utilidades/useEstadoNavegacion';
import { useTituloDocumento } from '../../utilidades/useTituloDocumento';

const ORIGEN_CARRITO: EstadoInicioSesion = { origen: '/catalogo/carrito' };

export const RUTA_CONFIRMAR_PEDIDO = '/catalogo/carrito/confirmar';

function BotonGenerarPedido() {
  const { lineas } = useCarrito();
  const navegar = useNavigate();
  const hayDisponibles = lineas.some(function (linea) {
    return !linea.noDisponible;
  });
  return (
    <Boton
      disabled={!hayDisponibles}
      onClick={function () {
        navegar(RUTA_CONFIRMAR_PEDIDO);
      }}
      variante="principal"
      icono={ClipboardList}
    >
      Generar pedido
    </Boton>
  );
}

function AccionesVisitante() {
  return (
    <div className="flex flex-col gap-2">
      <p className="text-cuerpo-pequeno text-texto-suave">
        Para hacer el pedido, inicia sesión o crea tu cuenta de cliente. Tu carrito se conserva.
      </p>
      <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
        <EnlaceBoton to="/iniciar-sesion" state={ORIGEN_CARRITO} variante="principal">
          Iniciar sesión
        </EnlaceBoton>
        <EnlaceBoton to="/registro" state={ORIGEN_CARRITO} variante="secundario">
          Crear cuenta
        </EnlaceBoton>
      </div>
    </div>
  );
}

function AvisoCuentaPersonal() {
  const { cerrarSesion } = useSesion();
  const creaPorCliente = useTienePermiso('pedidos.crear_por_cliente');
  return (
    <Aviso role="note" aria-labelledby="titulo-cuenta-personal" variante="informacion">
      <div className="flex flex-col gap-3">
        <div className="flex gap-2">
          <Info size={TAMANO_ICONO.control} className="mt-0.5 shrink-0" aria-hidden="true" />
          <div className="flex flex-col gap-1">
            <p id="titulo-cuenta-personal" className="font-semibold">
              Necesitas una cuenta de cliente para hacer este pedido
            </p>
            <p>
              Iniciaste sesión con una cuenta del personal. Cierra sesión y luego inicia sesión o
              crea una cuenta de cliente. Tu carrito se conserva.
            </p>
            {creaPorCliente && (
              <p>
                Para registrar un pedido a nombre de un cliente, usa{' '}
                <EnlaceTexto to="/pedidos/nuevo" subrayado className="font-semibold">
                  Nuevo pedido
                </EnlaceTexto>
                .
              </p>
            )}
          </div>
        </div>
        <Boton onClick={cerrarSesion} variante="secundario" icono={LogOut} className="self-start">
          Cerrar sesión
        </Boton>
      </div>
    </Aviso>
  );
}

function AccionesFinales() {
  const { usuario } = useSesion();
  const { codigoMayorista } = useCatalogo();
  const comprasDisponibles = useComprasDisponibles();
  const compraCentral = useCompraCentral();
  if (!comprasDisponibles) {
    return null;
  }
  if (usuario && usuario.clase !== 'cliente') {
    return <AvisoCuentaPersonal />;
  }
  if (compraCentral === 'cargando') {
    return null;
  }
  if (
    compraCentral === 'no_disponible' ||
    (codigoMayorista && compraCentral === 'no_configurada')
  ) {
    return <AvisoCompraNoDisponible />;
  }
  if (compraCentral === 'disponible') {
    return <BotonContinuarCompra />;
  }
  if (usuario) {
    return (
      <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
        <BotonGenerarPedido />
      </div>
    );
  }
  return <AccionesVisitante />;
}

function textoProductos(cantidad: number): string {
  return cantidad === 1 ? '1 producto' : `${cantidad} productos`;
}

function AvisoVolverAPedir({ resumen }: { resumen: ResumenVolverAPedir }) {
  return (
    <Aviso role="status" variante="exito">
      <div className="flex flex-col gap-1">
        <p className="font-semibold">
          {`Agregamos ${textoProductos(resumen.agregados)} de tu pedido #${resumen.numero} al carrito.`}
        </p>
        {resumen.sinEspacio > 0 && (
          <p>{`${textoProductos(resumen.sinEspacio)} no ${resumen.sinEspacio === 1 ? 'cupo' : 'cupieron'}: el carrito admite hasta ${MAXIMO_LINEAS_CARRITO} productos.`}</p>
        )}
        {resumen.cambios.length > 0 && (
          <>
            <p>Cambios frente a tu pedido:</p>
            <ul className="list-disc pl-5">
              {resumen.cambios.map(function (cambio) {
                const texto = describirCambio(cambio);
                return <li key={texto}>{texto}</li>;
              })}
            </ul>
          </>
        )}
      </div>
    </Aviso>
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
      className={`flex gap-3 rounded-lg bg-superficie p-3 border border-borde ${linea.noDisponible ? 'opacity-60' : ''}`}
    >
      {linea.fotoMiniatura ? (
        <img
          src={linea.fotoMiniatura}
          alt={linea.nombre}
          loading="lazy"
          className="h-20 w-20 shrink-0 rounded-md bg-fondo object-cover"
        />
      ) : (
        <div
          role="img"
          aria-label={`${linea.nombre} sin foto`}
          className="flex h-20 w-20 shrink-0 items-center justify-center rounded-sm border border-borde bg-fondo text-texto-suave"
        >
          <ImageOff size={TAMANO_ICONO.nav} aria-hidden="true" />
        </div>
      )}
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <span className="font-medium text-texto">{linea.nombre}</span>
        {linea.variante && <span className="text-cuerpo-pequeno text-texto">{linea.variante}</span>}
        <span className="text-cuerpo-pequeno text-texto-suave">
          {linea.codigo}
          {linea.codigoVariante ? ` · ${linea.codigoVariante}` : ''}
        </span>
        {linea.noDisponible ? (
          <span className="text-cuerpo-pequeno font-medium text-error-texto">
            Ya no está disponible
          </span>
        ) : (
          <>
            <span className="text-cuerpo-pequeno text-texto-suave">
              {formatearPesos(linea.precio)} c/u
            </span>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <SelectorCantidad
                etiqueta={`Cantidad de ${nombre}`}
                valor={linea.cantidad}
                maximo={linea.disponible}
                alCambiar={function (cantidad) {
                  cambiarCantidad(linea.varianteId, cantidad);
                }}
              />
              <span className="font-semibold text-texto">
                {formatearPesos(subtotalCentavos(linea) / 100)}
              </span>
            </div>
          </>
        )}
        <Boton
          aria-label={`Quitar ${nombre}`}
          onClick={function () {
            quitar(linea.varianteId);
          }}
          variante="texto"
          className="-ml-3 self-start"
        >
          Quitar
        </Boton>
      </div>
    </li>
  );
}

export function PaginaCarrito() {
  useTituloDocumento('Carrito');
  const { lineas, unidades, total, revalidar, vaciar } = useCarrito();
  const { base, compraMinima } = useCatalogo();
  const [cambios, asignarCambios] = useState<CambioCarrito[]>([]);
  const [error, asignarError] = useState<unknown>(null);
  const [revalidando, asignarRevalidando] = useState(lineas.length > 0);
  const [confirmandoVaciar, asignarConfirmandoVaciar] = useState(false);
  const revalidado = useRef(false);
  const volverAPedir = useEstadoNavegacion(leerVolverAPedir);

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
      <div className="flex flex-col items-center gap-3 rounded-lg border border-dashed border-borde-interactivo p-8 text-center">
        <Heading level={1}>Carrito</Heading>
        <p className="text-texto-suave">Tu carrito está vacío</p>
        <EnlaceBoton to={base} variante="principal">
          Ver el catálogo
        </EnlaceBoton>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-3">
        <Heading level={1}>Carrito</Heading>
        <EnlaceBoton to={base} variante="texto" icono={ArrowLeft}>
          Seguir comprando
        </EnlaceBoton>
      </div>
      {volverAPedir && <AvisoVolverAPedir resumen={volverAPedir} />}
      {revalidando && (
        <p role="status" className="text-cuerpo-pequeno text-texto-suave">
          Actualizando tu carrito…
        </p>
      )}
      {cambios.length > 0 && (
        <Aviso role="status" variante="advertencia">
          <p className="font-medium">Actualizamos tu carrito:</p>
          <ul className="list-disc pl-5">
            {cambios.map(function (cambio) {
              const texto = describirCambio(cambio);
              return <li key={texto}>{texto}</li>;
            })}
          </ul>
        </Aviso>
      )}
      <ErroresApi error={error} />
      <ul aria-label="Productos del carrito" className="flex flex-col gap-3">
        {lineas.map(function (linea) {
          return <LineaDelCarrito key={linea.varianteId} linea={linea} />;
        })}
      </ul>
      <section
        aria-label="Resumen del carrito"
        className="flex flex-col gap-3 rounded-lg bg-superficie p-4 border border-borde"
      >
        <div className="flex items-center justify-between text-texto">
          <span>{unidades === 1 ? '1 unidad' : `${unidades} unidades`}</span>
          <span className="text-subtitulo font-bold text-texto">Total {formatearPesos(total)}</span>
        </div>
        {confirmandoVaciar ? (
          <div
            role="alertdialog"
            aria-labelledby="mensaje-vaciar"
            className="flex flex-col gap-3 rounded-lg border border-borde bg-superficie-elevada p-4 shadow-dialogo"
          >
            <p id="mensaje-vaciar" className="text-cuerpo text-texto">
              Se quitarán todos los productos del carrito.
            </p>
            <div className="flex gap-2">
              <Boton
                onClick={function () {
                  vaciar();
                  asignarConfirmandoVaciar(false);
                }}
                variante="peligro"
              >
                Confirmar
              </Boton>
              <Boton
                onClick={function () {
                  asignarConfirmandoVaciar(false);
                }}
                variante="secundario"
              >
                Cancelar
              </Boton>
            </div>
          </div>
        ) : (
          <Boton
            variante="texto"
            onClick={function () {
              asignarConfirmandoVaciar(true);
            }}
            className="-ml-3 self-start text-error-texto"
          >
            Vaciar carrito
          </Boton>
        )}
        {compraMinima !== null && <AvisoCompraMinima minimo={compraMinima} total={total} />}
        <AccionesFinales />
      </section>
    </div>
  );
}
