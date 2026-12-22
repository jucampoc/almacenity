export const PLANES_APROBADOS: boolean = false;
export const ALMACENAMIENTO_EXIGIDO: boolean = false;

export const MESES_DEL_ANIO = 12;
export const MESES_DE_DESCUENTO_ANUAL = 2;
export const TRATAMIENTO_IMPUESTOS = 'Impuestos incluidos';

export type ClavePlan = 'inicial' | 'equipo';

export interface PlanComercial {
  clave: ClavePlan;
  nombre: string;
  paraQuien: string;
  precioMensual: number;
  cuentasPersonal: number;
  productosActivos: number;
  almacenamientoGb: number;
}

export const PLANES: PlanComercial[] = [
  {
    clave: 'inicial',
    nombre: 'Inicial',
    paraQuien: 'Para una bodega pequeña, con una persona en cada función.',
    precioMensual: 119_000,
    cuentasPersonal: 5,
    productosActivos: 500,
    almacenamientoGb: 1,
  },
  {
    clave: 'equipo',
    nombre: 'Equipo',
    paraQuien: 'Para una operación con más personal, más productos y más fotos.',
    precioMensual: 238_000,
    cuentasPersonal: 15,
    productosActivos: 2_000,
    almacenamientoGb: 5,
  },
];
