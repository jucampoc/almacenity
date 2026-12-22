import 'dotenv/config';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../src/generated/prisma/client';
import { AYUDA_MEDICION, leerOpcionesMedicion, medirFotos } from './medicion-fotos';

async function principal(): Promise<number> {
  const opciones = leerOpcionesMedicion(process.argv.slice(2));
  if (!opciones) {
    console.error(AYUDA_MEDICION);
    return 1;
  }
  if ((process.env.ALMACENAMIENTO || 'local') !== 'local') {
    console.error('Esta medición solo lee fotos guardadas en disco (ALMACENAMIENTO="local").');
    return 1;
  }
  const url = process.env.DATABASE_URL_MIGRACIONES;
  if (!url) {
    console.error('Define DATABASE_URL_MIGRACIONES con el rol propietario de la base.');
    return 1;
  }
  const directorio = resolve(
    process.env.ALMACENAMIENTO_DIRECTORIO || resolve(__dirname, '..', 'almacenamiento'),
  );
  if (!existsSync(directorio)) {
    console.error('No existe el directorio de fotos configurado.');
    return 1;
  }
  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) });
  try {
    const [{ base }] = await prisma.$queryRaw<{ base: string }[]>`
      SELECT current_database()::text AS "base"`;
    if (base !== opciones.base) {
      console.error('La conexión configurada no apunta a la base indicada en --base.');
      return 1;
    }
    const empresas = await medirFotos(prisma, directorio, opciones.guardar);
    console.log(JSON.stringify({ base, guardado: opciones.guardar, empresas }, null, 2));
    return empresas.some(function (empresa) {
      return empresa.sinMedir > 0;
    })
      ? 2
      : 0;
  } finally {
    await prisma.$disconnect();
  }
}

principal()
  .then(function (codigo) {
    process.exitCode = codigo;
  })
  .catch(function () {
    console.error('No se pudieron medir las fotos. Revisa la conexión y el directorio.');
    process.exitCode = 1;
  });
