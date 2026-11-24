import 'dotenv/config';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test, TestingModule } from '@nestjs/testing';
import { AppModule } from './../src/app.module';
import { restriccionUnica } from './../src/comun/prisma/restriccion-unica';
import type { Transaccion } from './../src/inventario/movimientos/movimientos.repository';
import { PrismaService } from './../src/prisma/prisma.service';
import type { PrismaClient } from './../src/generated/prisma/client';
import { clientePropietario } from './propietario';

const PERMITIR_VARIAS_EMPRESAS =
  "DO $$ BEGIN EXECUTE format('ALTER DATABASE %I SET almacenity.permitir_varias_empresas = %L', current_database(), 'on'); END $$";
const RETIRAR_PERMISO =
  "DO $$ BEGIN EXECUTE format('ALTER DATABASE %I RESET almacenity.permitir_varias_empresas', current_database()); END $$";
const CONSULTAR_PERMISO = `SELECT EXISTS (
  SELECT 1 FROM pg_db_role_setting s JOIN pg_database d ON d."oid" = s."setdatabase"
  WHERE d."datname" = current_database() AND s."setrole" = 0
    AND 'almacenity.permitir_varias_empresas=on' = ANY (s."setconfig")
) AS "habilitado"`;

class Revertir extends Error {}

describe('Migración de empresas (e2e)', function () {
  let app: NestExpressApplication;
  let prisma: PrismaClient;

  async function permisoHabilitado(cliente: Transaccion | PrismaService): Promise<boolean> {
    const [fila] = await cliente.$queryRawUnsafe<{ habilitado: boolean }[]>(CONSULTAR_PERMISO);
    return fila.habilitado;
  }

  async function simularBaseReal(tx: Transaccion) {
    await tx.$executeRawUnsafe(RETIRAR_PERMISO);
    expect(await permisoHabilitado(tx)).toBe(false);
    await tx.$executeRawUnsafe('UPDATE "empresas" SET "nombre" = "nombre" WHERE "id" = 1');
  }

  async function habilitarVariasEmpresas(tx: Transaccion) {
    await tx.$executeRawUnsafe(PERMITIR_VARIAS_EMPRESAS);
    expect(await permisoHabilitado(tx)).toBe(true);
  }

  async function enTransaccionRevertida(operacion: (tx: Transaccion) => Promise<void>) {
    const error = await errorDe(
      prisma.$transaction(
        async function (tx) {
          await operacion(tx);
          throw new Revertir();
        },
        { maxWait: 10000, timeout: 30000 },
      ),
    );
    if (!(error instanceof Revertir)) {
      throw error;
    }
  }

  async function errorDe(operacion: Promise<unknown>): Promise<unknown> {
    try {
      await operacion;
    } catch (error) {
      return error;
    }
    throw new Error('La operación debía fallar');
  }

  async function camposEnConflicto(tx: Transaccion, operacion: Promise<unknown>) {
    await tx.$executeRawUnsafe('SAVEPOINT antes_del_conflicto');
    const error = await errorDe(operacion);
    await tx.$executeRawUnsafe('ROLLBACK TO SAVEPOINT antes_del_conflicto');
    return restriccionUnica(error);
  }

  async function rechazada(tx: Transaccion, operacion: Promise<unknown>) {
    await tx.$executeRawUnsafe('SAVEPOINT antes_del_rechazo');
    await expect(operacion).rejects.toThrow();
    await tx.$executeRawUnsafe('ROLLBACK TO SAVEPOINT antes_del_rechazo');
  }

  beforeAll(async function () {
    const modulo: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = modulo.createNestApplication<NestExpressApplication>();
    await app.init();
    prisma = clientePropietario();
    expect(await permisoHabilitado(prisma)).toBe(true);
  });

  afterEach(async function () {
    expect(await permisoHabilitado(prisma)).toBe(true);
  });

  afterAll(async function () {
    await app.close();
  });

  it('crea una sola empresa inicial con nombre e identificador neutros', async function () {
    const empresas = await prisma.empresa.findMany();

    expect(empresas).toEqual([
      expect.objectContaining({ id: 1, nombre: 'Empresa principal', identificador: 'principal' }),
    ]);
  });

  it('sin el permiso de la base rechaza una segunda empresa, también tras quitar la ranura a mano', async function () {
    await enTransaccionRevertida(async function (tx) {
      await simularBaseReal(tx);
      expect(
        await camposEnConflicto(
          tx,
          tx.empresa.create({ data: { nombre: 'Otra empresa', identificador: 'otra' } }),
        ),
      ).toEqual({ tabla: 'empresas', campos: ['ranura_unica'] });

      await tx.$executeRawUnsafe('UPDATE "empresas" SET "ranura_unica" = NULL WHERE "id" = 1');
      expect(
        await tx.$queryRawUnsafe('SELECT "ranura_unica" FROM "empresas" WHERE "id" = 1'),
      ).toEqual([{ ranura_unica: true }]);
      expect(
        await camposEnConflicto(
          tx,
          tx.empresa.create({ data: { nombre: 'Otra empresa', identificador: 'otra' } }),
        ),
      ).toEqual({ tabla: 'empresas', campos: ['ranura_unica'] });
      expect(await tx.empresa.count()).toBe(1);
    });
  });

  it('con el permiso de la base admite varias empresas, pero el identificador sigue siendo único', async function () {
    await enTransaccionRevertida(async function (tx) {
      await habilitarVariasEmpresas(tx);

      await tx.empresa.create({ data: { nombre: 'Empresa A', identificador: 'empresa-a' } });
      await tx.empresa.create({ data: { nombre: 'Empresa B', identificador: 'empresa-b' } });
      expect(
        await camposEnConflicto(
          tx,
          tx.empresa.create({ data: { nombre: 'Copia', identificador: 'empresa-a' } }),
        ),
      ).toEqual({ tabla: 'empresas', campos: ['identificador'] });
      expect(await tx.empresa.count()).toBe(3);
    });
  });

  it('rechaza identificadores que no sirven como subdominio y nombres vacíos o con espacios sobrantes', async function () {
    await enTransaccionRevertida(async function (tx) {
      await habilitarVariasEmpresas(tx);

      for (const identificador of [
        'Mayusculas',
        'con espacio',
        '-inicio',
        'fin-',
        'tilde-ñ',
        '',
        'a'.repeat(64),
      ]) {
        await rechazada(tx, tx.empresa.create({ data: { nombre: 'Empresa', identificador } }));
      }
      for (const nombre of ['', '   ', ' Empresa', 'a'.repeat(81)]) {
        await rechazada(tx, tx.empresa.create({ data: { nombre, identificador: 'valida' } }));
      }
      await tx.empresa.create({ data: { nombre: 'Empresa', identificador: 'a'.repeat(63) } });
      expect(await tx.empresa.count()).toBe(2);
    });
  });
});
