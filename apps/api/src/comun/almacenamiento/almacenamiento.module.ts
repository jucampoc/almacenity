import { Global, Inject, Module, NotFoundException, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { HttpAdapterHost } from '@nestjs/core';
import type { NextFunction, Request, Response } from 'express';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { EmpresaPublicaModule } from '../empresa-publica/empresa-publica.module';
import {
  EmpresaPublicaService,
  MENSAJE_EMPRESA_INEXISTENTE,
} from '../empresa-publica/empresa-publica.service';
import { ALMACENAMIENTO_ARCHIVOS } from './almacenamiento-archivos';
import { AlmacenamientoLocal, RUTA_PUBLICA_ARCHIVOS } from './almacenamiento-local';
import { derivarLlaveFirma, FIRMA_ARCHIVOS, FirmaArchivos } from './firma-archivos';
import { FotosPrivadas } from './fotos-privadas';
import { FotosPublicas } from './fotos-publicas';
import { ServidorArchivos } from './servidor-archivos';

const DIRECTORIO_LOCAL = Symbol('DIRECTORIO_LOCAL');
const DIRECTORIO_POR_DEFECTO = resolve(__dirname, '..', '..', '..', 'almacenamiento');
const TIPOS_ADMITIDOS = ['local'];

function esEmpresaInexistente(error: unknown): boolean {
  return error instanceof NotFoundException && error.message === MENSAJE_EMPRESA_INEXISTENTE;
}

@Global()
@Module({
  imports: [EmpresaPublicaModule],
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
    {
      provide: FIRMA_ARCHIVOS,
      inject: [ConfigService],
      useFactory: function (configuracion: ConfigService) {
        return new FirmaArchivos(
          derivarLlaveFirma(configuracion.getOrThrow<string>('JWT_SECRETO')),
        );
      },
    },
    FotosPrivadas,
    FotosPublicas,
  ],
  exports: [ALMACENAMIENTO_ARCHIVOS, FIRMA_ARCHIVOS, FotosPrivadas, FotosPublicas],
})
export class AlmacenamientoModule implements OnModuleInit {
  constructor(
    private readonly adaptador: HttpAdapterHost,
    @Inject(DIRECTORIO_LOCAL) private readonly directorio: string,
    @Inject(FIRMA_ARCHIVOS) private readonly firma: FirmaArchivos,
    private readonly empresas: EmpresaPublicaService,
  ) {}

  onModuleInit(): void {
    mkdirSync(this.directorio, { recursive: true });
    const empresas = this.empresas;
    const servidor = new ServidorArchivos(this.directorio, this.firma, function (host) {
      return empresas.exigirPublica(host).then(
        function (empresa) {
          return empresa.id;
        },
        function (error: unknown) {
          if (esEmpresaInexistente(error)) {
            return null;
          }
          throw error;
        },
      );
    });
    this.adaptador.httpAdapter.use(
      RUTA_PUBLICA_ARCHIVOS,
      function (peticion: Request, respuesta: Response, siguiente: NextFunction) {
        servidor.manejar(peticion, respuesta, siguiente);
      },
    );
  }
}
