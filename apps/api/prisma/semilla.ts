import 'dotenv/config';
import { hash } from 'bcryptjs';
import { PrismaPg } from '@prisma/adapter-pg';
import { NOMBRE_VARIANTE_UNICA } from '@almacenity/tipos';
import { inicioDeHoy } from '../src/comun/fechas/zona-horaria';
import { Prisma, PrismaClient, TipoMovimiento } from '../src/generated/prisma/client';
import { sembrarDemo } from './semilla-demo';
import { sembrarCobrosDemo } from './semilla-demo-cobros';
import { sembrarDevolucionesDemo } from './semilla-demo-devoluciones';
import { sembrarInventarioDemo } from './semilla-demo-inventario';
import { asignacionPredeterminada, type RolDeSemilla } from './roles-predeterminados';
import { EMPRESA_INICIAL_ID } from '../src/comun/contexto/contexto-peticion';

const COSTO_HASH = 10;

interface DatosUsuario {
  nombre: string;
  telefono: string;
  rol: RolDeSemilla;
}

interface DatosVariante {
  nombre: string;
  stock: number;
  stockMinimo: number;
  costo: number;
}

interface DatosProducto {
  codigo: string;
  nombre: string;
  categoria: string;
  ubicacion: { cuarto: string; caja: string } | null;
  precio: number;
  manejaVariantes: boolean;
  variantes: DatosVariante[];
}

const USUARIOS_PRUEBA: DatosUsuario[] = [
  { nombre: 'Encargada de prueba', telefono: '3000000001', rol: 'encargada' },
  { nombre: 'Empacador de prueba', telefono: '3000000002', rol: 'empacador' },
  { nombre: 'Distribuidor de prueba', telefono: '3000000003', rol: 'distribuidor' },
  { nombre: 'Cliente de prueba', telefono: '3000000004', rol: 'cliente' },
];

const CLIENTES_SIN_USUARIO = [
  { nombre: 'Tienda La Esquina', telefono: '3000000101', direccion: 'Calle 10 # 5-20' },
  { nombre: 'Miscelánea El Centro', telefono: '3000000102', direccion: 'Carrera 7 # 12-45' },
];

const CATEGORIAS = ['Aseo', 'Cocina', 'Hogar'];

const UBICACIONES = [
  { cuarto: 'Cuarto 1', caja: 'Caja 1' },
  { cuarto: 'Cuarto 1', caja: 'Caja 2' },
  { cuarto: 'Cuarto 2', caja: 'Caja 1' },
  { cuarto: 'Cuarto 2', caja: 'Caja 2' },
];

const PRODUCTOS: DatosProducto[] = [
  {
    codigo: 'P-001',
    nombre: 'Escoba plástica',
    categoria: 'Aseo',
    ubicacion: { cuarto: 'Cuarto 1', caja: 'Caja 1' },
    precio: 9900,
    manejaVariantes: false,
    variantes: [{ nombre: NOMBRE_VARIANTE_UNICA, stock: 40, stockMinimo: 10, costo: 6500 }],
  },
  {
    codigo: 'P-002',
    nombre: 'Trapero de algodón',
    categoria: 'Aseo',
    ubicacion: { cuarto: 'Cuarto 1', caja: 'Caja 1' },
    precio: 11000,
    manejaVariantes: false,
    variantes: [{ nombre: NOMBRE_VARIANTE_UNICA, stock: 3, stockMinimo: 8, costo: 7000 }],
  },
  {
    codigo: 'P-003',
    nombre: 'Olla de aluminio 20 cm',
    categoria: 'Cocina',
    ubicacion: { cuarto: 'Cuarto 1', caja: 'Caja 2' },
    precio: 42000,
    manejaVariantes: false,
    variantes: [{ nombre: NOMBRE_VARIANTE_UNICA, stock: 15, stockMinimo: 5, costo: 28000 }],
  },
  {
    codigo: 'P-004',
    nombre: 'Juego de cubiertos x24',
    categoria: 'Cocina',
    ubicacion: { cuarto: 'Cuarto 2', caja: 'Caja 1' },
    precio: 55000,
    manejaVariantes: false,
    variantes: [{ nombre: NOMBRE_VARIANTE_UNICA, stock: 12, stockMinimo: 4, costo: 35000 }],
  },
  {
    codigo: 'P-005',
    nombre: 'Canasta organizadora',
    categoria: 'Hogar',
    ubicacion: { cuarto: 'Cuarto 2', caja: 'Caja 2' },
    precio: 15000,
    manejaVariantes: false,
    variantes: [{ nombre: NOMBRE_VARIANTE_UNICA, stock: 20, stockMinimo: 6, costo: 9000 }],
  },
  {
    codigo: 'P-006',
    nombre: 'Cortina de baño',
    categoria: 'Hogar',
    ubicacion: null,
    precio: 19900,
    manejaVariantes: false,
    variantes: [{ nombre: NOMBRE_VARIANTE_UNICA, stock: 10, stockMinimo: 3, costo: 12000 }],
  },
  {
    codigo: 'P-007',
    nombre: 'Toalla de baño',
    categoria: 'Hogar',
    ubicacion: { cuarto: 'Cuarto 2', caja: 'Caja 1' },
    precio: 22000,
    manejaVariantes: true,
    variantes: [
      { nombre: 'Blanca', stock: 25, stockMinimo: 5, costo: 14000 },
      { nombre: 'Azul', stock: 2, stockMinimo: 5, costo: 14000 },
      { nombre: 'Gris', stock: 18, stockMinimo: 5, costo: 14000 },
    ],
  },
  {
    codigo: 'P-008',
    nombre: 'Juego de vasos x6',
    categoria: 'Cocina',
    ubicacion: { cuarto: 'Cuarto 1', caja: 'Caja 2' },
    precio: 18000,
    manejaVariantes: true,
    variantes: [
      { nombre: 'Liso', stock: 30, stockMinimo: 4, costo: 11000 },
      { nombre: 'Labrado', stock: 12, stockMinimo: 4, costo: 12500 },
      { nombre: 'Color', stock: 9, stockMinimo: 4, costo: 12000 },
    ],
  },
];

function leerVariable(nombre: string): string {
  const valor = process.env[nombre];
  if (!valor) {
    throw new Error(
      `Falta la variable de entorno ${nombre}. Defínela en apps/api/.env (ver apps/api/.env.example).`,
    );
  }
  return valor;
}

interface DatosDesarrollador extends DatosUsuario {
  contrasena: string;
}

const VARIABLES_DESARROLLADOR = [
  'SEMILLA_DESARROLLADOR_NOMBRE',
  'SEMILLA_DESARROLLADOR_TELEFONO',
  'SEMILLA_DESARROLLADOR_CONTRASENA',
];

function leerDesarrollador(): DatosDesarrollador | null {
  const faltantes = VARIABLES_DESARROLLADOR.filter(function (nombre) {
    return !process.env[nombre];
  });
  if (faltantes.length > 0) {
    console.warn(
      `No se crea el usuario desarrollador: faltan ${faltantes.join(', ')} en apps/api/.env (ver apps/api/.env.example).`,
    );
    return null;
  }
  return {
    nombre: process.env.SEMILLA_DESARROLLADOR_NOMBRE as string,
    telefono: process.env.SEMILLA_DESARROLLADOR_TELEFONO as string,
    contrasena: process.env.SEMILLA_DESARROLLADOR_CONTRASENA as string,
    rol: 'desarrollador',
  };
}

async function sembrarUsuarios(
  tx: Prisma.TransactionClient,
  usuarios: DatosUsuario[],
  hashes: string[],
): Promise<Map<RolDeSemilla, number>> {
  const idsPorRol = new Map<RolDeSemilla, number>();
  for (let indice = 0; indice < usuarios.length; indice++) {
    const datos = usuarios[indice];
    const usuario = await tx.usuario.upsert({
      where: { empresaId_telefono: { empresaId: EMPRESA_INICIAL_ID, telefono: datos.telefono } },
      update: {},
      create: {
        empresaId: EMPRESA_INICIAL_ID,
        nombre: datos.nombre,
        telefono: datos.telefono,
        ...(await asignacionPredeterminada(tx, EMPRESA_INICIAL_ID, datos.rol)),
        contrasenaHash: hashes[indice],
      },
    });
    idsPorRol.set(datos.rol, usuario.id);
  }
  return idsPorRol;
}

async function sembrarClientes(tx: Prisma.TransactionClient, usuarioClienteId: number) {
  await tx.cliente.upsert({
    where: { usuarioId: usuarioClienteId },
    update: {},
    create: {
      empresaId: EMPRESA_INICIAL_ID,
      usuarioId: usuarioClienteId,
      nombre: 'Cliente de prueba',
      telefono: '3000000004',
      direccion: 'Calle 1 # 1-01',
    },
  });
  for (const datos of CLIENTES_SIN_USUARIO) {
    const existente = await tx.cliente.findFirst({
      where: { telefono: datos.telefono, usuarioId: null },
    });
    if (!existente) {
      await tx.cliente.create({ data: { ...datos, empresaId: EMPRESA_INICIAL_ID } });
    }
  }
}

async function sembrarCatalogo(tx: Prisma.TransactionClient, encargadaId: number) {
  const idsCategoria = new Map<string, number>();
  for (const nombre of CATEGORIAS) {
    const categoria = await tx.categoria.upsert({
      where: { empresaId_nombre: { empresaId: EMPRESA_INICIAL_ID, nombre: nombre } },
      update: {},
      create: { empresaId: EMPRESA_INICIAL_ID, nombre },
    });
    idsCategoria.set(nombre, categoria.id);
  }

  const idsUbicacion = new Map<string, number>();
  for (const datos of UBICACIONES) {
    await tx.cuarto.upsert({
      where: { empresaId_nombre: { empresaId: EMPRESA_INICIAL_ID, nombre: datos.cuarto } },
      update: {},
      create: { empresaId: EMPRESA_INICIAL_ID, nombre: datos.cuarto },
    });
    const ubicacion = await tx.ubicacion.upsert({
      where: { empresaId_cuarto_caja: { empresaId: EMPRESA_INICIAL_ID, ...datos } },
      update: {},
      create: { ...datos, empresaId: EMPRESA_INICIAL_ID },
    });
    idsUbicacion.set(`${datos.cuarto}|${datos.caja}`, ubicacion.id);
  }

  const vigenteDesde = inicioDeHoy(new Date());

  for (const datos of PRODUCTOS) {
    const ubicacionId = datos.ubicacion
      ? idsUbicacion.get(`${datos.ubicacion.cuarto}|${datos.ubicacion.caja}`)
      : null;
    const producto = await tx.producto.upsert({
      where: { empresaId_codigo: { empresaId: EMPRESA_INICIAL_ID, codigo: datos.codigo } },
      update: {},
      create: {
        empresaId: EMPRESA_INICIAL_ID,
        codigo: datos.codigo,
        nombre: datos.nombre,
        categoriaId: idsCategoria.get(datos.categoria) as number,
        ubicacionId,
        manejaVariantes: datos.manejaVariantes,
      },
    });

    const totalPrecios = await tx.precio.count({ where: { productoId: producto.id } });
    if (totalPrecios === 0) {
      await tx.precio.create({
        data: {
          empresaId: EMPRESA_INICIAL_ID,
          productoId: producto.id,
          precio: datos.precio,
          vigenteDesde,
          usuarioId: encargadaId,
        },
      });
    }

    for (const datosVariante of datos.variantes) {
      const variante = await tx.variante.upsert({
        where: { productoId_nombre: { productoId: producto.id, nombre: datosVariante.nombre } },
        update: {},
        create: {
          empresaId: EMPRESA_INICIAL_ID,
          productoId: producto.id,
          nombre: datosVariante.nombre,
          stockMinimo: datosVariante.stockMinimo,
        },
      });

      const totalMovimientos = await tx.movimientoInventario.count({
        where: { varianteId: variante.id },
      });
      if (totalMovimientos === 0) {
        const stockResultante = variante.stockActual + datosVariante.stock;
        await tx.movimientoInventario.create({
          data: {
            empresaId: EMPRESA_INICIAL_ID,
            varianteId: variante.id,
            usuarioId: encargadaId,
            tipo: TipoMovimiento.entrada,
            cantidad: datosVariante.stock,
            costoUnitario: datosVariante.costo,
            stockResultante,
            motivo: 'Inventario inicial',
          },
        });
        await tx.variante.update({
          where: { id: variante.id },
          data: { stockActual: stockResultante, costoPromedio: datosVariante.costo },
        });
      }
    }
  }
}

async function imprimirResumen(prisma: Prisma.TransactionClient) {
  const conteos = {
    usuarios: await prisma.usuario.count(),
    clientes: await prisma.cliente.count(),
    categorias: await prisma.categoria.count(),
    ubicaciones: await prisma.ubicacion.count(),
    productos: await prisma.producto.count(),
    variantes: await prisma.variante.count(),
    precios: await prisma.precio.count(),
    movimientos_inventario: await prisma.movimientoInventario.count(),
  };
  console.log('Semilla aplicada. Registros por tabla:');
  console.table(conteos);
}

async function sembrar() {
  const dueno: DatosUsuario = {
    nombre: leerVariable('SEMILLA_DUENO_NOMBRE'),
    telefono: leerVariable('SEMILLA_DUENO_TELEFONO'),
    rol: 'dueno',
  };
  const contrasena = leerVariable('SEMILLA_DUENO_CONTRASENA');
  const desarrollador = leerDesarrollador();
  const conDemo = process.env.SEMILLA_DEMO === 'true';
  const usuarios = [dueno, ...USUARIOS_PRUEBA];
  const hashes = await Promise.all(
    usuarios.map(function () {
      return hash(contrasena, COSTO_HASH);
    }),
  );
  if (desarrollador) {
    usuarios.push(desarrollador);
    hashes.push(await hash(desarrollador.contrasena, COSTO_HASH));
  }

  const prisma = new PrismaClient({
    adapter: new PrismaPg({
      connectionString: process.env.DATABASE_URL_MIGRACIONES || leerVariable('DATABASE_URL'),
    }),
  });

  try {
    await prisma.$transaction(
      async function (tx) {
        await tx.$executeRaw`SELECT set_config('app.empresa_id', ${String(EMPRESA_INICIAL_ID)}, true)`;
        const idsPorRol = await sembrarUsuarios(tx, usuarios, hashes);
        await sembrarClientes(tx, idsPorRol.get('cliente') as number);
        await sembrarCatalogo(tx, idsPorRol.get('encargada') as number);
        if (conDemo) {
          await sembrarInventarioDemo(tx, idsPorRol.get('encargada') as number);
          const usuariosDemo = {
            encargadaId: idsPorRol.get('encargada') as number,
            empacadorId: idsPorRol.get('empacador') as number,
            distribuidorId: idsPorRol.get('distribuidor') as number,
            duenoId: idsPorRol.get('dueno') as number,
          };
          await sembrarDemo(tx, usuariosDemo, new Date());
          await sembrarDevolucionesDemo(tx, usuariosDemo);
          await sembrarCobrosDemo(tx, usuariosDemo);
        }
        await imprimirResumen(tx);
      },
      { timeout: conDemo ? 120000 : 30000 },
    );
  } finally {
    await prisma.$disconnect();
  }
}

sembrar().catch(function (error: unknown) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
