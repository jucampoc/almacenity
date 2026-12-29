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
import { OrigenCentralService } from '../../seguridad/sesiones/origen-central.service';
import { ALMACENAMIENTO_ARCHIVOS, type AlmacenamientoArchivos } from './almacenamiento-archivos';
import { AlmacenamientoLocal, RUTA_PUBLICA_ARCHIVOS } from './almacenamiento-local';
import { AlmacenamientoR2, crearClienteR2 } from './almacenamiento-r2';
import { AlmacenamientoRegistrado } from './almacenamiento-registrado';
import { ArchivosPendientesRepository } from './archivos-pendientes.repository';
import { leerConfiguracionR2 } from './configuracion-r2';
import { derivarLlaveFirma, FIRMA_ARCHIVOS, FirmaArchivos } from './firma-archivos';
import { FotosPrivadas } from './fotos-privadas';
import { FotosPublicas } from './fotos-publicas';
import type { LectorArchivos } from './lector-archivos';
import { LimpiezaArchivosService } from './limpieza-archivos.service';
import { cargarSdkR2 } from './sdk-r2';
import { ServidorArchivos } from './servidor-archivos';

const ORIGEN_ARCHIVOS = Symbol('ORIGEN_ARCHIVOS');
const DIRECTORIO_POR_DEFECTO = resolve(__dirname, '..', '..', '..', 'almacenamiento');
const TIPOS_ADMITIDOS = ['local', 'r2'];
const MENSAJE_ALMACENAMIENTO_INVALIDO = `ALMACENAMIENTO no es válido. Valores admitidos: ${TIPOS_ADMITIDOS.join(', ')}.`;
const MENSAJE_ALMACENAMIENTO_SIN_DEFINIR = `En producción ALMACENAMIENTO es obligatorio. Valores admitidos: ${TIPOS_ADMITIDOS.join(', ')}.`;

interface OrigenArchivos {
  adaptador: AlmacenamientoArchivos;
  lectura: string | LectorArchivos;
}

function tipoDeAlmacenamiento(configuracion: ConfigService): string {
  const tipo = configuracion.get<string>('ALMACENAMIENTO')?.trim() ?? '';
  if (!tipo && configuracion.get<string>('NODE_ENV') === 'production') {
    throw new Error(MENSAJE_ALMACENAMIENTO_SIN_DEFINIR);
  }
  if (tipo && !TIPOS_ADMITIDOS.includes(tipo)) {
    throw new Error(MENSAJE_ALMACENAMIENTO_INVALIDO);
  }
  return tipo || 'local';
}

function crearOrigen(configuracion: ConfigService): OrigenArchivos {
  const tipo = tipoDeAlmacenamiento(configuracion);
  if (tipo === 'r2') {
    const datos = leerConfiguracionR2(configuracion);
    const sdk = cargarSdkR2();
    const adaptador = new AlmacenamientoR2(sdk, crearClienteR2(sdk, datos), datos.bucket);
    return { adaptador, lectura: adaptador };
  }
  const configurado = configuracion.get<string>('ALMACENAMIENTO_DIRECTORIO');
  const directorio = configurado ? resolve(configurado) : DIRECTORIO_POR_DEFECTO;
  return { adaptador: new AlmacenamientoLocal(directorio), lectura: directorio };
}

function esEmpresaInexistente(error: unknown): boolean {
  return error instanceof NotFoundException && error.message === MENSAJE_EMPRESA_INEXISTENTE;
}

@Global()
@Module({
  imports: [EmpresaPublicaModule],
  providers: [
    {
      provide: ORIGEN_ARCHIVOS,
      inject: [ConfigService],
      useFactory: crearOrigen,
    },
    ArchivosPendientesRepository,
    {
      provide: ALMACENAMIENTO_ARCHIVOS,
      inject: [ORIGEN_ARCHIVOS, ArchivosPendientesRepository],
      useFactory: function (origen: OrigenArchivos, pendientes: ArchivosPendientesRepository) {
        return new AlmacenamientoRegistrado(origen.adaptador, pendientes);
      },
    },
    LimpiezaArchivosService,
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
    @Inject(ORIGEN_ARCHIVOS) private readonly origen: OrigenArchivos,
    @Inject(FIRMA_ARCHIVOS) private readonly firma: FirmaArchivos,
    private readonly empresas: EmpresaPublicaService,
    private readonly configuracion: ConfigService,
  ) {}

  onModuleInit(): void {
    const lectura = this.origen.lectura;
    if (typeof lectura === 'string') {
      mkdirSync(lectura, { recursive: true });
    }
    const empresas = this.empresas;
    const central = new OrigenCentralService(this.configuracion);
    const servidor = new ServidorArchivos(
      lectura,
      this.firma,
      function (host) {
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
      },
      function (host) {
        return central.esHostCentral(host);
      },
    );
    this.adaptador.httpAdapter.use(
      RUTA_PUBLICA_ARCHIVOS,
      function (peticion: Request, respuesta: Response, siguiente: NextFunction) {
        servidor.manejar(peticion, respuesta, siguiente);
      },
    );
  }
}
