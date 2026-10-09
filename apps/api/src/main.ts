import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module';
import { configurarAplicacion } from './comun/configurar-aplicacion';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  configurarAplicacion(app);
  await app.listen(process.env.PORT ?? 3000);
}
void bootstrap();
