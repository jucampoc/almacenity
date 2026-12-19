import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { PrismaClient } from '../src/generated/prisma/client';
import { leerOpcionesMedicion, medirFotos } from './medicion-fotos';

describe('leerOpcionesMedicion', function () {
  it('solo admite la base y, opcional, guardar', function () {
    expect(leerOpcionesMedicion(['--base', 'x'])).toEqual({ base: 'x', guardar: false });
    expect(leerOpcionesMedicion(['--base', 'x', '--guardar'])).toEqual({
      base: 'x',
      guardar: true,
    });
    for (const argumentos of [
      [],
      ['--base'],
      ['--base', '--guardar'],
      ['--base', 'x', '--otra'],
      ['--base', 'x', '--guardar', 'y'],
    ]) {
      expect(leerOpcionesMedicion(argumentos)).toBeNull();
    }
  });
});

describe('medirFotos', function () {
  const UUID = '0b6f9c1e-2d3a-4b5c-8d7e-9f0a1b2c3d4e';
  let directorio: string;

  beforeEach(async function () {
    directorio = await mkdtemp(join(tmpdir(), 'medicion-fotos-'));
    await mkdir(join(directorio, 'empresas/2/productos/5'), { recursive: true });
    await writeFile(join(directorio, `empresas/2/productos/5/${UUID}.webp`), 'x'.repeat(100));
    await writeFile(
      join(directorio, `empresas/2/productos/5/${UUID}-miniatura.webp`),
      'x'.repeat(10),
    );
  });

  afterEach(async function () {
    await rm(directorio, { recursive: true, force: true });
  });

  function foto(id: number, bytes: number | null, urls?: string[]) {
    const base = `/api/archivos/empresas/2/productos/5/${UUID}`;
    return {
      tabla: 'producto_fotos',
      id,
      empresaId: 2,
      urls: urls ?? [`${base}.webp`, `${base}-miniatura.webp`],
      bytes,
    };
  }

  function preparar() {
    const $executeRaw = jest.fn().mockResolvedValue(1);
    const prisma = {
      $executeRaw,
      $queryRaw: jest
        .fn()
        .mockResolvedValue([
          foto(1, null),
          foto(2, 110),
          foto(3, 100),
          foto(4, 50, ['/api/archivos/../../etc/passwd']),
          foto(5, null, [`/api/archivos/empresas/2/productos/6/${UUID}.webp`]),
        ]),
    };
    return { prisma: prisma as unknown as PrismaClient, $executeRaw };
  }

  const MEDICION = {
    empresaId: 2,
    fotosProductos: 5,
    fotosDevoluciones: 0,
    bytesReales: 330,
    bytesGuardados: 260,
    sinTamano: 2,
    conDiferencia: 1,
    sinMedir: 2,
  };

  it('suma foto y miniatura, señala diferencias y lo que no pudo medir, sin escribir', async function () {
    const { prisma, $executeRaw } = preparar();
    await expect(medirFotos(prisma, directorio, false)).resolves.toEqual([
      { ...MEDICION, tamanosGuardados: 0 },
    ]);
    expect($executeRaw).not.toHaveBeenCalled();
  });

  it('al guardar solo completa los tamaños que faltan', async function () {
    const { prisma, $executeRaw } = preparar();
    await expect(medirFotos(prisma, directorio, true)).resolves.toEqual([
      { ...MEDICION, tamanosGuardados: 1 },
    ]);
    expect($executeRaw).toHaveBeenCalledTimes(1);
    expect($executeRaw).toHaveBeenCalledWith(expect.anything(), 110, 1);
  });
});
