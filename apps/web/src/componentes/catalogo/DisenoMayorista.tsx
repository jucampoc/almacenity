import { Heading } from '@astryxdesign/core/Heading';
import type { FiltroCatalogo } from '@almacenity/tipos';
import { useQuery } from '@tanstack/react-query';
import { Link2Off } from 'lucide-react';
import { useCallback, useEffect, useMemo, type ReactNode } from 'react';
import { Outlet, useMatch, useParams } from 'react-router';
import { ErrorApi } from '../../api/cliente';
import {
  clavesMayorista,
  listarCategoriasMayorista,
  listarProductosMayorista,
  listarVariantesMayorista,
  obtenerCatalogoMayorista,
  obtenerProductoMayorista,
} from '../../api/mayorista';
import { CLAVE_CARRITO_MAYORISTA } from '../../carrito/almacenamiento';
import { ProveedorCarrito } from '../../carrito/ProveedorCarrito';
import { ContextoCatalogo, type ValorCatalogo } from '../../catalogo/contexto';
import { recordarEnlaceMayorista, rutaMayorista } from '../../catalogo/enlaceMayorista';
import { BotonTema } from '../BotonTema';
import { TAMANO_ICONO } from '../iconos';
import { IndicadorCarga } from '../IndicadorCarga';
import { MensajeError } from '../MensajeError';
import { MarcaAplicacion } from '../navegacion/MarcaAplicacion';
import { AvisoComprasSuspendidas } from './AvisoComprasSuspendidas';
import { BotonCarrito } from './BotonCarrito';

const ESTADO_NO_ENCONTRADO = 404;

function MarcoMensaje({ children }: { children: ReactNode }) {
  return (
    <main className="flex min-h-dvh items-center justify-center bg-fondo p-4">
      <div className="w-full max-w-md">{children}</div>
    </main>
  );
}

function EnlaceNoDisponible() {
  return (
    <div className="flex flex-col items-center gap-3 rounded-lg border border-borde bg-superficie p-6 text-center">
      <Link2Off size={TAMANO_ICONO.vacio} className="text-texto-suave" aria-hidden="true" />
      <Heading level={1}>Este enlace no está disponible</Heading>
      <p className="text-texto-suave">Pide un enlace nuevo a la bodega.</p>
    </div>
  );
}

interface PropiedadesTienda {
  codigo: string;
  compraMinima: number | null;
}

function TiendaMayorista({ codigo, compraMinima }: PropiedadesTienda) {
  const base = rutaMayorista(codigo);
  const enListado = useMatch({ path: base, end: true }) !== null;

  useEffect(
    function () {
      recordarEnlaceMayorista(codigo);
    },
    [codigo],
  );

  const listarVariantes = useCallback(
    function (ids: number[]) {
      return listarVariantesMayorista(codigo, ids);
    },
    [codigo],
  );

  const valor = useMemo<ValorCatalogo>(
    function () {
      return {
        base,
        codigoMayorista: codigo,
        compraMinima,
        listarCategorias: function () {
          return listarCategoriasMayorista(codigo);
        },
        listarProductos: function (filtro: FiltroCatalogo) {
          return listarProductosMayorista(codigo, filtro);
        },
        obtenerProducto: function (id: number) {
          return obtenerProductoMayorista(codigo, id);
        },
      };
    },
    [base, codigo, compraMinima],
  );

  return (
    <ContextoCatalogo value={valor}>
      <ProveedorCarrito clave={CLAVE_CARRITO_MAYORISTA} listarVariantes={listarVariantes}>
        <div className="min-h-dvh bg-fondo">
          <header className="sticky top-0 z-30 flex min-h-16 items-center gap-2 border-b border-borde bg-superficie px-4 py-2">
            <MarcaAplicacion compacta className="shrink-0" />
            <div className="ml-auto flex items-center gap-2">
              <BotonTema />
              <BotonCarrito />
            </div>
          </header>
          <main className={`${enListado ? 'w-full' : 'mx-auto max-w-6xl'} p-4 md:p-6`}>
            <AvisoComprasSuspendidas />
            <Outlet />
          </main>
        </div>
      </ProveedorCarrito>
    </ContextoCatalogo>
  );
}

export function DisenoMayorista() {
  const codigo = useParams().codigo ?? '';
  const consulta = useQuery({
    queryKey: clavesMayorista.publico(codigo),
    queryFn: function () {
      return obtenerCatalogoMayorista(codigo);
    },
  });

  let contenido: ReactNode;
  if (consulta.data) {
    contenido = (
      <TiendaMayorista key={codigo} codigo={codigo} compraMinima={consulta.data.compraMinima} />
    );
  } else if (consulta.isPending) {
    contenido = <IndicadorCarga />;
  } else {
    contenido = (
      <MarcoMensaje>
        {consulta.error instanceof ErrorApi && consulta.error.estado === ESTADO_NO_ENCONTRADO ? (
          <EnlaceNoDisponible />
        ) : (
          <MensajeError
            error={consulta.error}
            alReintentar={function () {
              void consulta.refetch();
            }}
          />
        )}
      </MarcoMensaje>
    );
  }
  return (
    <>
      <meta name="robots" content="noindex" />
      {contenido}
    </>
  );
}
