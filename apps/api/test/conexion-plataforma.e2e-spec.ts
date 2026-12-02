import 'dotenv/config';
import { ConfigModule } from '@nestjs/config';
import { Test, TestingModule } from '@nestjs/testing';
import pg from 'pg';
import { type Prisma, PrismaClient } from './../src/generated/prisma/client';
import { ConexionPlataformaModule } from './../src/plataforma/conexion/conexion-plataforma.module';
import {
  type ClientePlataforma,
  ConexionPlataformaService,
  MENSAJE_CONEXION_PLATAFORMA_CERRADA,
} from './../src/plataforma/conexion/conexion-plataforma.service';

const MENSAJE_SIN_PLATAFORMA =
  'Las pruebas e2e necesitan DATABASE_URL_PLATAFORMA con el rol de plataforma de la base de pruebas. En local ejecuta "npm run test:e2e" desde la raíz del repositorio.';

interface Destino {
  usuario: string;
  base: string;
}

function destinoDe(url: string | undefined): Destino {
  if (!url) {
    throw new Error(MENSAJE_SIN_PLATAFORMA);
  }
  const direccion = new URL(url);
  return {
    usuario: decodeURIComponent(direccion.username),
    base: `${direccion.hostname}:${direccion.port || '5432'}${direccion.pathname}`,
  };
}

async function fallaPorPrivilegio(operacion: () => Promise<unknown>): Promise<boolean> {
  try {
    await operacion();
  } catch (error) {
    const detalle = error as { message?: string; meta?: unknown; code?: unknown };
    const texto = JSON.stringify({
      mensaje: detalle.message,
      meta: detalle.meta,
      codigo: detalle.code,
    });
    return texto.includes('42501') || /permission denied/i.test(texto);
  }
  throw new Error('La operación debía fallar por falta de privilegios');
}

describe('Conexión de plataforma (e2e)', function () {
  const plataforma = destinoDe(process.env.DATABASE_URL_PLATAFORMA);
  const app = destinoDe(process.env.DATABASE_URL);
  const migraciones = destinoDe(process.env.DATABASE_URL_MIGRACIONES);
  let modulo: TestingModule;
  let conexion: ConexionPlataformaService;

  beforeAll(async function () {
    if (plataforma.base !== app.base) {
      throw new Error(MENSAJE_SIN_PLATAFORMA);
    }
    modulo = await Test.createTestingModule({
      imports: [ConfigModule.forRoot({ isGlobal: true }), ConexionPlataformaModule],
    }).compile();
    await modulo.init();
    conexion = modulo.get(ConexionPlataformaService);
  });

  afterAll(async function () {
    await modulo.close();
  });

  it('se conecta con el rol de plataforma, distinto del de la api y del de migraciones', async function () {
    const [fila] = await conexion.ejecutar(function (cliente) {
      return cliente.$queryRaw<{ rol: string }[]>`SELECT current_user::text AS rol`;
    });

    expect(fila.rol).toBe(plataforma.usuario);
    expect([app.usuario, migraciones.usuario]).not.toContain(fila.rol);
  });

  it('lee empresas', async function () {
    const empresas = await conexion.ejecutar(function (cliente) {
      return cliente.empresa.findMany({ select: { id: true }, orderBy: { id: 'asc' } });
    });

    expect(empresas).toContainEqual({ id: 1 });
  });

  it.each([
    [
      'usuarios',
      function (cliente: ClientePlataforma): Promise<unknown> {
        return cliente.usuario.findFirst({ select: { id: true } });
      },
    ],
    [
      'roles',
      function (cliente: ClientePlataforma): Promise<unknown> {
        return cliente.rolEmpresa.findFirst({ select: { id: true } });
      },
    ],
    [
      'clientes',
      function (cliente: ClientePlataforma): Promise<unknown> {
        return cliente.cliente.findFirst({ select: { id: true } });
      },
    ],
    [
      'productos',
      function (cliente: ClientePlataforma): Promise<unknown> {
        return cliente.producto.findFirst({ select: { id: true } });
      },
    ],
    [
      'pedidos',
      function (cliente: ClientePlataforma): Promise<unknown> {
        return cliente.pedido.findFirst({ select: { id: true } });
      },
    ],
    [
      'facturas',
      function (cliente: ClientePlataforma): Promise<unknown> {
        return cliente.factura.findFirst({ select: { id: true } });
      },
    ],
  ])('no lee %s', async function (_tabla, consulta) {
    const rechazada = await fallaPorPrivilegio(function () {
      return conexion.ejecutar(consulta);
    });

    expect(rechazada).toBe(true);
  });

  it('no lee usuarios ni productos aunque fije app.empresa_id', async function () {
    const resultados = await Promise.all(
      [
        function (tx: Prisma.TransactionClient) {
          return tx.usuario.findFirst({ select: { id: true } });
        },
        function (tx: Prisma.TransactionClient) {
          return tx.producto.findFirst({ select: { id: true } });
        },
      ].map(function (consulta) {
        return fallaPorPrivilegio(function () {
          return conexion.ejecutar(function (cliente) {
            return cliente.$transaction(async function (tx) {
              await tx.$executeRaw`SELECT set_config('app.empresa_id', '1', true)`;
              return consulta(tx);
            });
          });
        });
      }),
    );

    expect(resultados).toEqual([true, true]);
  });

  it.each([
    [
      'crear',
      function (cliente: ClientePlataforma): Promise<unknown> {
        return cliente.empresa.create({
          data: { nombre: 'Empresa de plataforma', identificador: 'empresa-plataforma' },
        });
      },
    ],
    [
      'actualizar',
      function (cliente: ClientePlataforma): Promise<unknown> {
        return cliente.empresa.update({ where: { id: 1 }, data: { nombre: 'Cambiada' } });
      },
    ],
    [
      'borrar',
      function (cliente: ClientePlataforma): Promise<unknown> {
        return cliente.empresa.deleteMany({ where: { id: -1 } });
      },
    ],
  ])('no puede %s empresas', async function (_accion, escritura) {
    const rechazada = await fallaPorPrivilegio(function () {
      return conexion.ejecutar(escritura);
    });

    expect(rechazada).toBe(true);
  });

  it('al cerrar el módulo desconecta el cliente, termina el pool y rechaza nuevos usos', async function () {
    const propio = await Test.createTestingModule({
      imports: [ConfigModule.forRoot({ isGlobal: true }), ConexionPlataformaModule],
    }).compile();
    await propio.init();
    const servicio = propio.get(ConexionPlataformaService);
    const desconectar = jest.spyOn(PrismaClient.prototype, '$disconnect');
    const terminar = jest.spyOn(pg.Pool.prototype, 'end');
    try {
      await servicio.ejecutar(function (cliente) {
        return cliente.empresa.count();
      });

      await propio.close();

      expect(desconectar).toHaveBeenCalledTimes(1);
      expect(terminar).toHaveBeenCalledTimes(1);
      const pool = terminar.mock.contexts[0] as pg.Pool;
      expect(pool.ended).toBe(true);
      expect(pool.totalCount).toBe(0);
      await expect(servicio.ejecutar(jest.fn())).rejects.toThrow(
        MENSAJE_CONEXION_PLATAFORMA_CERRADA,
      );
    } finally {
      desconectar.mockRestore();
      terminar.mockRestore();
    }
  });
});
