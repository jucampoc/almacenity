import { MiddlewareConsumer, Module, NestModule, RequestMethod } from '@nestjs/common';
import { ContextoMiddleware } from './contexto.middleware';

@Module({})
export class ContextoModule implements NestModule {
  configure(consumidor: MiddlewareConsumer): void {
    consumidor.apply(ContextoMiddleware).forRoutes({ path: '{*ruta}', method: RequestMethod.ALL });
  }
}
