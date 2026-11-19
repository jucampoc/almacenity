import type {
  CategoriaConConteo,
  ProductoDetalleConCostos,
  ProductoResumen,
  VarianteConCosto,
} from '@almacenity/tipos';

export function crearVarianteDePrueba(
  id: number,
  cambios: Partial<VarianteConCosto> = {},
): VarianteConCosto {
  return {
    id,
    nombre: 'Única',
    codigo: null,
    stockActual: 10,
    stockReservado: 0,
    stockDisponible: 10,
    stockMinimo: 0,
    costoPromedio: 1000,
    activo: true,
    ...cambios,
  };
}

export const ESCOBA: ProductoDetalleConCostos = {
  id: 1,
  codigo: 'P-001',
  nombre: 'Escoba plástica',
  descripcion: null,
  precioProgramado: null,
  categoria: { id: 1, nombre: 'Aseo' },
  ubicacion: null,
  precioVigente: 9900,
  descuentoPorcentaje: null,
  precioFinal: 9900,
  manejaVariantes: false,
  activo: true,
  stockDisponibleTotal: 40,
  bajoMinimo: false,
  fotoPrincipal: null,
  variantes: [
    crearVarianteDePrueba(1, { stockActual: 40, stockDisponible: 40, costoPromedio: 6500 }),
  ],
  fotos: [],
  creadoEn: '2026-10-06T12:00:00.000Z',
};

export const TOALLA: ProductoDetalleConCostos = {
  ...ESCOBA,
  id: 7,
  codigo: 'P-007',
  nombre: 'Toalla de baño',
  manejaVariantes: true,
  stockDisponibleTotal: 45,
  variantes: [
    crearVarianteDePrueba(7, {
      nombre: 'Blanca',
      stockActual: 25,
      stockReservado: 5,
      stockDisponible: 20,
      costoPromedio: 14000,
    }),
    crearVarianteDePrueba(8, {
      nombre: 'Azul',
      stockActual: 2,
      stockDisponible: 2,
      costoPromedio: 14000,
    }),
    crearVarianteDePrueba(9, {
      nombre: 'Gris',
      stockActual: 18,
      costoPromedio: 14000,
      activo: false,
    }),
  ],
};

export const CANASTA: ProductoDetalleConCostos = {
  ...ESCOBA,
  id: 5,
  codigo: 'P-005',
  nombre: 'Canasta organizadora',
  activo: false,
  stockDisponibleTotal: 4,
  variantes: [
    crearVarianteDePrueba(5, { stockActual: 4, stockDisponible: 4, costoPromedio: 8000 }),
  ],
};

export function aResumen(producto: ProductoDetalleConCostos): ProductoResumen {
  return {
    id: producto.id,
    codigo: producto.codigo,
    nombre: producto.nombre,
    categoria: producto.categoria,
    ubicacion: producto.ubicacion,
    precioVigente: producto.precioVigente,
    descuentoPorcentaje: null,
    precioFinal: producto.precioVigente,
    manejaVariantes: producto.manejaVariantes,
    activo: producto.activo,
    stockDisponibleTotal: producto.stockDisponibleTotal,
    bajoMinimo: producto.bajoMinimo,
    fotoPrincipal: producto.fotoPrincipal,
  };
}

export function crearCategoriaDePrueba(
  id: number,
  nombre: string,
  productos = 0,
  productosActivos = productos,
): CategoriaConConteo {
  return { id, nombre, productos, productosActivos };
}
