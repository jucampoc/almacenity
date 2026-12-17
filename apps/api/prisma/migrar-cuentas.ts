import 'dotenv/config';
import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { AlertasModule } from '../src/comun/alertas/alertas.module';
import { ContextoModule } from '../src/comun/contexto/contexto.module';
import { PrismaModule } from '../src/prisma/prisma.module';
import {
  AYUDA_MIGRACION,
  ejecutarMigracion,
  leerOpciones,
} from '../src/seguridad/migracion-cuentas/cli-migracion-cuentas';
import { MigracionCuentasService } from '../src/seguridad/migracion-cuentas/migracion-cuentas.service';
import { SeguridadModule } from '../src/seguridad/seguridad.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    AlertasModule,
    ContextoModule,
    PrismaModule,
    SeguridadModule,
  ],
})
class MigracionModule {}

async function principal(): Promise<number> {
  const opciones = leerOpciones(process.argv.slice(2));
  if (!opciones) {
    console.error(AYUDA_MIGRACION);
    return 1;
  }
  const aplicacion = await NestFactory.createApplicationContext(MigracionModule, {
    logger: ['error', 'warn'],
  });
  try {
    return await ejecutarMigracion(
      aplicacion.get(MigracionCuentasService, { strict: false }),
      opciones,
      function (linea) {
        console.log(linea);
      },
    );
  } finally {
    await aplicacion.close();
  }
}

principal()
  .then(function (codigo) {
    process.exitCode = codigo;
  })
  .catch(function () {
    console.error(
      'La migración se detuvo por un error inesperado. Comprueba el estado antes de repetir.',
    );
    process.exitCode = 1;
  });
