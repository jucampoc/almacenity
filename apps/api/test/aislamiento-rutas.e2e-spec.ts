import 'dotenv/config';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { RequestMethod } from '@nestjs/common';
import { METHOD_METADATA, PATH_METADATA } from '@nestjs/common/constants';
import { DiscoveryModule, DiscoveryService, MetadataScanner } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test, TestingModule } from '@nestjs/testing';
import { AppModule } from './../src/app.module';
import { PREFIJO_API } from './../src/comun/configurar-aplicacion';
import {
  FASES_AISLAMIENTO,
  INVENTARIO_RUTAS,
  RUTAS_FUERA_DE_CONTROLADORES,
  type EstadoRuta,
} from './aislamiento/inventario-rutas';

const LONGITUD_MINIMA_EXCLUSION = 20;

function rutas(valor: unknown): string[] {
  if (Array.isArray(valor)) {
    return valor as string[];
  }
  return typeof valor === 'string' ? [valor] : [''];
}

function unir(...partes: string[]): string {
  const ruta = `/${partes.join('/')}`.replace(/\/+/g, '/').replace(/\/$/, '');
  return ruta || '/';
}

function rutasRegistradas(app: NestExpressApplication): string[] {
  const descubrimiento = app.get(DiscoveryService);
  const escaner = app.get(MetadataScanner);
  const resultado = new Set<string>();
  for (const envoltorio of descubrimiento.getControllers()) {
    const clase = envoltorio.metatype as (new (...args: unknown[]) => unknown) | null;
    if (!clase) {
      continue;
    }
    const prototipo = clase.prototype as Record<string, unknown>;
    for (const base of rutas(Reflect.getMetadata(PATH_METADATA, clase))) {
      for (const nombre of escaner.getAllMethodNames(prototipo)) {
        const manejador = prototipo[nombre] as object;
        const metodo = Reflect.getMetadata(METHOD_METADATA, manejador) as RequestMethod | undefined;
        if (metodo === undefined) {
          continue;
        }
        for (const ruta of rutas(Reflect.getMetadata(PATH_METADATA, manejador))) {
          resultado.add(`${RequestMethod[metodo]} ${unir(PREFIJO_API, base, ruta)}`);
        }
      }
    }
  }
  return [...resultado].sort();
}

function estadoValido(estado: EstadoRuta): string | null {
  if ('pendiente' in estado) {
    return (FASES_AISLAMIENTO as readonly string[]).includes(estado.pendiente)
      ? null
      : `fase desconocida "${estado.pendiente}"`;
  }
  if ('exclusion' in estado) {
    return estado.exclusion.trim().length >= LONGITUD_MINIMA_EXCLUSION
      ? null
      : 'la exclusión necesita una justificación';
  }
  return existsSync(join(__dirname, estado.caso))
    ? null
    : `no existe el archivo de casos "${estado.caso}"`;
}

describe('Inventario de rutas para la suite de aislamiento (e2e)', function () {
  let app: NestExpressApplication;
  let registradas: string[];

  beforeAll(async function () {
    const modulo: TestingModule = await Test.createTestingModule({
      imports: [AppModule, DiscoveryModule],
    }).compile();
    app = modulo.createNestApplication<NestExpressApplication>();
    await app.init();
    registradas = rutasRegistradas(app);
  });

  afterAll(async function () {
    await app.close();
  });

  it('encuentra las rutas registradas en Nest', function () {
    expect(registradas.length).toBeGreaterThan(0);
    expect(registradas).toContain('GET /api/salud');
  });

  it('cada ruta registrada tiene caso de aislamiento, fase pendiente o exclusión justificada', function () {
    const sinClasificar = registradas.filter(function (ruta) {
      return !Object.prototype.hasOwnProperty.call(INVENTARIO_RUTAS, ruta);
    });

    expect(sinClasificar).toEqual([]);
  });

  it('el inventario no conserva rutas que ya no existen', function () {
    const retiradas = Object.keys(INVENTARIO_RUTAS).filter(function (ruta) {
      return !registradas.includes(ruta);
    });

    expect(retiradas).toEqual([]);
  });

  it('cada clasificación es válida: fase conocida, archivo de casos existente o exclusión con motivo', function () {
    const invalidas = Object.entries({ ...INVENTARIO_RUTAS, ...RUTAS_FUERA_DE_CONTROLADORES })
      .map(function ([ruta, estado]) {
        const error = estadoValido(estado);
        return error ? `${ruta}: ${error}` : null;
      })
      .filter(Boolean);

    expect(invalidas).toEqual([]);
  });
});
