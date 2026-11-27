import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import type {
  PaginaCatalogo,
  ProductoCatalogo,
  PerfilUsuario,
  ProductoCatalogoDetalle,
} from '@almacenity/tipos';
import { CLAVE_CARRITO, serializarCarrito } from '../carrito/almacenamiento';
import type { LineaCarrito } from '../carrito/lineas';
import { ProveedorCarrito } from '../carrito/ProveedorCarrito';
import { rutas } from '../rutas/enrutador';
import { ContextoSesion, type ValorSesion } from '../sesion/contexto';
import { ProveedorSesion } from '../sesion/ProveedorSesion';
import { crearSesion, type UsuarioDePrueba } from './sesion';

export function crearProductoCatalogo(cambios: Partial<ProductoCatalogo> = {}): ProductoCatalogo {
  return {
    id: 7,
    codigo: 'P-007',
    nombre: 'Toalla de baño',
    categoria: { id: 3, nombre: 'Hogar' },
    precio: 22000,
    precioNormal: 22000,
    descuentoPorcentaje: null,
    fotoPrincipal: {
      url: '/api/archivos/productos/7/a.webp',
      urlMiniatura: '/api/archivos/productos/7/a-miniatura.webp',
    },
    disponible: 45,
    agotado: false,
    varianteId: null,
    ...cambios,
  };
}

export const TOALLA_CATALOGO = crearProductoCatalogo();
export const ESCOBA_CATALOGO = crearProductoCatalogo({
  id: 1,
  codigo: 'P-001',
  nombre: 'Escoba plástica',
  categoria: { id: 1, nombre: 'Aseo' },
  precio: 9900,
  precioNormal: 9900,
  fotoPrincipal: null,
  disponible: 40,
  varianteId: 1,
});
export const OLLA_AGOTADA = crearProductoCatalogo({
  id: 3,
  codigo: 'P-003',
  nombre: 'Olla de aluminio 20 cm',
  categoria: { id: 2, nombre: 'Cocina' },
  precio: 42000,
  precioNormal: 42000,
  disponible: 0,
  agotado: true,
  varianteId: 3,
});

export function crearPagina(
  productos: ProductoCatalogo[],
  cambios: Partial<PaginaCatalogo> = {},
): PaginaCatalogo {
  return {
    productos,
    total: productos.length,
    pagina: 1,
    porPagina: 24,
    totalPaginas: productos.length > 0 ? 1 : 0,
    ...cambios,
  };
}

export const DETALLE_TOALLA: ProductoCatalogoDetalle = {
  ...TOALLA_CATALOGO,
  descripcion: 'Algodón 100 %\nLavable a máquina',
  fotos: [
    { url: '/general.webp', urlMiniatura: '/general-m.webp', varianteId: null },
    { url: '/azul.webp', urlMiniatura: '/azul-m.webp', varianteId: 8 },
    { url: '/azul-2.webp', urlMiniatura: '/azul-2-m.webp', varianteId: 8 },
  ],
  variantes: [
    { id: 7, nombre: 'Blanca', codigo: null, disponible: 0 },
    { id: 8, nombre: 'Azul', codigo: 'TOA-AZ', disponible: 2 },
    { id: 9, nombre: 'Gris', codigo: null, disponible: 18 },
  ],
};

export const DETALLE_ESCOBA: ProductoCatalogoDetalle = {
  ...ESCOBA_CATALOGO,
  descripcion: null,
  fotos: [],
  variantes: [{ id: 1, nombre: null, codigo: null, disponible: 40 }],
};

function crearClienteConsultas() {
  return new QueryClient({ defaultOptions: { queries: { retry: false } } });
}

export function renderizarConProveedor(ruta: string) {
  const enrutador = createMemoryRouter(rutas, { initialEntries: [ruta] });
  render(
    <QueryClientProvider client={crearClienteConsultas()}>
      <ProveedorSesion>
        <ProveedorCarrito>
          <RouterProvider router={enrutador} />
        </ProveedorCarrito>
      </ProveedorSesion>
    </QueryClientProvider>,
  );
  return enrutador;
}

export function renderizarComo(
  usuario: UsuarioDePrueba | PerfilUsuario | null,
  ruta: string,
  sesion: Partial<Omit<ValorSesion, 'usuario'>> = {},
) {
  const enrutador = createMemoryRouter(rutas, { initialEntries: [ruta] });
  render(
    <QueryClientProvider client={crearClienteConsultas()}>
      <ContextoSesion value={crearSesion({ ...sesion, usuario })}>
        <ProveedorCarrito>
          <RouterProvider router={enrutador} />
        </ProveedorCarrito>
      </ContextoSesion>
    </QueryClientProvider>,
  );
  return enrutador;
}

export function crearLineaCarrito(cambios: Partial<LineaCarrito> = {}): LineaCarrito {
  return {
    varianteId: 1,
    productoId: 1,
    codigo: 'P-001',
    nombre: 'Escoba plástica',
    variante: null,
    codigoVariante: null,
    precio: 9900,
    disponible: 40,
    fotoMiniatura: null,
    cantidad: 1,
    noDisponible: false,
    ...cambios,
  };
}

export function cargarCarrito(lineas: LineaCarrito[]): void {
  localStorage.setItem(CLAVE_CARRITO, serializarCarrito(lineas));
}
