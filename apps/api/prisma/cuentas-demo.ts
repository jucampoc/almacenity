import type { RolPredeterminado } from '@almacenity/tipos';
import type { Prisma } from '../src/generated/prisma/client';
import { hashearContrasenaCuenta } from '../src/seguridad/contrasenas/contrasena-cuenta';
import { asignacionPredeterminada } from './roles-predeterminados';

type Entorno = Record<string, string | undefined>;

export interface CuentaDemo {
  rol: RolPredeterminado;
  nombre: string;
  nombreUsuario: string;
  correo: string;
  variable: string;
}

export interface CuentaDemoConHash extends CuentaDemo {
  contrasenaHash: string;
}

export interface CuentaDemoSembrada {
  id: number;
  rol: RolPredeterminado;
  correo: string;
  nombreUsuario: string;
  creada: boolean;
}

const LONGITUD_MINIMA = 8;
const LONGITUD_MAXIMA = 72;
const SUFIJO_E2E = '_e2e';
const VARIABLES_DE_ORIGEN = ['CENTRAL_ORIGEN', 'PLATAFORMA_ORIGEN'];
const DIRECCION_CLIENTE = 'Calle Ficticia 1 # 2-3';

export const CUENTAS_DEMO: CuentaDemo[] = [
  {
    rol: 'dueno',
    nombre: 'Demo Administrador de la empresa',
    nombreUsuario: 'administrador',
    correo: 'administrador@demo.almacenity.test',
    variable: 'SEMILLA_DEMO_CONTRASENA_ADMINISTRADOR',
  },
  {
    rol: 'administrador_tienda',
    nombre: 'Demo Administrador de tienda',
    nombreUsuario: 'tienda',
    correo: 'tienda@demo.almacenity.test',
    variable: 'SEMILLA_DEMO_CONTRASENA_ADMINISTRADOR_TIENDA',
  },
  {
    rol: 'encargada',
    nombre: 'Demo Encargada',
    nombreUsuario: 'encargada',
    correo: 'encargada@demo.almacenity.test',
    variable: 'SEMILLA_DEMO_CONTRASENA_ENCARGADA',
  },
  {
    rol: 'empacador',
    nombre: 'Demo Empacador',
    nombreUsuario: 'empacador',
    correo: 'empacador@demo.almacenity.test',
    variable: 'SEMILLA_DEMO_CONTRASENA_EMPACADOR',
  },
  {
    rol: 'distribuidor',
    nombre: 'Demo Distribuidor',
    nombreUsuario: 'distribuidor',
    correo: 'distribuidor@demo.almacenity.test',
    variable: 'SEMILLA_DEMO_CONTRASENA_DISTRIBUIDOR',
  },
  {
    rol: 'empleado',
    nombre: 'Demo Empleado',
    nombreUsuario: 'empleado',
    correo: 'empleado@demo.almacenity.test',
    variable: 'SEMILLA_DEMO_CONTRASENA_EMPLEADO',
  },
  {
    rol: 'cliente',
    nombre: 'Demo Cliente con cuenta',
    nombreUsuario: 'cliente',
    correo: 'cliente@demo.almacenity.test',
    variable: 'SEMILLA_DEMO_CONTRASENA_CLIENTE',
  },
];

function esServidorLocal(servidor: string): boolean {
  return ['localhost', '127.0.0.1', '[::1]'].includes(servidor) || servidor.endsWith('.localhost');
}

function leerUrl(variable: string, valor: string): URL {
  try {
    return new URL(valor);
  } catch {
    throw new Error(`${variable} no es una URL válida.`);
  }
}

export function exigirEntornoDeDesarrollo(entorno: Entorno): string {
  if (entorno.NODE_ENV !== 'development') {
    throw new Error(
      'La semilla de demostración solo se ejecuta con NODE_ENV=development. No se cambió nada.',
    );
  }
  const variable = entorno.DATABASE_URL_MIGRACIONES ? 'DATABASE_URL_MIGRACIONES' : 'DATABASE_URL';
  const conexion = entorno[variable];
  if (!conexion) {
    throw new Error('Falta DATABASE_URL_MIGRACIONES o DATABASE_URL en apps/api/.env.');
  }
  const base = leerUrl(variable, conexion);
  if (!esServidorLocal(base.hostname) || base.searchParams.has('host')) {
    throw new Error(
      `${variable} no apunta a un PostgreSQL de este equipo. La semilla de demostración no se ejecuta fuera del entorno local.`,
    );
  }
  if (base.pathname.endsWith(SUFIJO_E2E)) {
    throw new Error(
      `${variable} apunta a la base de las pruebas e2e, que usa su propia semilla. No se cambió nada.`,
    );
  }
  for (const nombre of VARIABLES_DE_ORIGEN) {
    const origen = entorno[nombre];
    if (origen && !esServidorLocal(leerUrl(nombre, origen).hostname)) {
      throw new Error(`${nombre} no es un origen local. No se cambió nada.`);
    }
  }
  if (entorno.DOMINIO_PUBLICO && !esServidorLocal(entorno.DOMINIO_PUBLICO)) {
    throw new Error('DOMINIO_PUBLICO no es un dominio local. No se cambió nada.');
  }
  return conexion;
}

export function leerContrasenasDemo(entorno: Entorno): Map<string, string> {
  const contrasenas = new Map<string, string>();
  const faltantes = CUENTAS_DEMO.filter(function ({ variable }) {
    return !entorno[variable];
  });
  if (faltantes.length > 0) {
    const nombres = faltantes.map(function ({ variable }) {
      return variable;
    });
    throw new Error(
      `Faltan en apps/api/.env: ${nombres.join(', ')} (ver apps/api/.env.demo.example).`,
    );
  }
  for (const { variable } of CUENTAS_DEMO) {
    const contrasena = entorno[variable] as string;
    if (contrasena.length < LONGITUD_MINIMA || contrasena.length > LONGITUD_MAXIMA) {
      throw new Error(
        `${variable} debe tener entre ${LONGITUD_MINIMA} y ${LONGITUD_MAXIMA} caracteres.`,
      );
    }
    for (const [otra, valor] of contrasenas) {
      if (valor === contrasena) {
        throw new Error(`${variable} repite la contraseña de ${otra}: usa una por cuenta.`);
      }
    }
    contrasenas.set(variable, contrasena);
  }
  return contrasenas;
}

export function hashearCuentasDemo(contrasenas: Map<string, string>): Promise<CuentaDemoConHash[]> {
  return Promise.all(
    CUENTAS_DEMO.map(async function (cuenta) {
      return {
        ...cuenta,
        contrasenaHash: await hashearContrasenaCuenta(contrasenas.get(cuenta.variable) as string),
      };
    }),
  );
}

async function sembrarCuenta(
  tx: Prisma.TransactionClient,
  empresaId: number,
  cuenta: CuentaDemoConHash,
): Promise<CuentaDemoSembrada> {
  const { rol, nombre, nombreUsuario, correo, contrasenaHash } = cuenta;
  const existente = await tx.usuario.findUnique({
    where: { empresaId_nombreUsuario: { empresaId, nombreUsuario } },
    select: { id: true },
  });
  if (existente) {
    return { id: existente.id, rol, correo, nombreUsuario, creada: false };
  }
  const { id } = await tx.usuario.create({
    data: {
      empresaId,
      nombre,
      nombreUsuario,
      correo,
      contrasenaHash,
      ...(await asignacionPredeterminada(tx, empresaId, rol)),
    },
    select: { id: true },
  });
  await tx.usuario.update({ where: { id }, data: { correoVerificadoEn: new Date() } });
  if (rol === 'cliente') {
    await tx.cliente.create({
      data: { empresaId, usuarioId: id, nombre, direccion: DIRECCION_CLIENTE },
    });
  }
  return { id, rol, correo, nombreUsuario, creada: true };
}

export async function sembrarCuentasDemo(
  tx: Prisma.TransactionClient,
  empresaId: number,
  cuentas: CuentaDemoConHash[],
): Promise<CuentaDemoSembrada[]> {
  const sembradas: CuentaDemoSembrada[] = [];
  for (const cuenta of cuentas) {
    sembradas.push(await sembrarCuenta(tx, empresaId, cuenta));
  }
  return sembradas;
}
