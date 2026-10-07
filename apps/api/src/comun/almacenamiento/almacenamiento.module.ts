import { Global, Inject, Module, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { HttpAdapterHost } from '@nestjs/core';
import { static as servirEstatico } from 'express';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { ALMACENAMIENTO_ARCHIVOS } from './almacenamiento-archivos';
import { AlmacenamientoLocal, RUTA_PUBLICA_ARCHIVOS } from './almacenamiento-local';

const DIRECTORIO_LOCAL = Symbol('DIRECTORIO_LOCAL');
const DIRECTORIO_POR_DEFECTO = resolve(__dirname, '..', '..', '..', 'almacenamiento');
const TIPOS_ADMITIDOS = ['local'];
const UN_ANO_MS = 365 * 24 * 60 * 60 * 1000;

@Global()
@Module({
  providers: [
    {
      provide: DIRECTORIO_LOCAL,
      inject: [ConfigService],
      useFactory: function (configuracion: ConfigService): string {
        const tipo = configuracion.get<string>('ALMACENAMIENTO') || 'local';
        if (!TIPOS_ADMITIDOS.includes(tipo)) {
          throw new Error(
            `ALMACENAMIENTO="${tipo}" no es válido. Valores admitidos: ${TIPOS_ADMITIDOS.join(', ')}`,
          );
        }
        const configurado = configuracion.get<string>('ALMACENAMIENTO_DIRECTORIO');
        return configurado ? resolve(configurado) : DIRECTORIO_POR_DEFECTO;
      },
    },
    {
      provide: ALMACENAMIENTO_ARCHIVOS,
      inject: [DIRECTORIO_LOCAL],
      useFactory: function (directorio: string) {
        return new AlmacenamientoLocal(directorio);
      },
    },
  ],
  exports: [ALMACENAMIENTO_ARCHIVOS],
})
export class AlmacenamientoModule implements OnModuleInit {
  constructor(
    private readonly adaptador: HttpAdapterHost,
    @Inject(DIRECTORIO_LOCAL) private readonly directorio: string,
  ) {}

  onModuleInit(): void {
    mkdirSync(this.directorio, { recursive: true });
    this.adaptador.httpAdapter.use(
      RUTA_PUBLICA_ARCHIVOS,
      servirEstatico(this.directorio, {
        index: false,
        dotfiles: 'deny',
        maxAge: UN_ANO_MS,
        immutable: true,
      }),
    );
  }
}
