import { Injectable } from '@nestjs/common';
import { ConexionPlataformaService } from '../conexion/conexion-plataforma.service';

export interface EmpresaPlataforma {
  id: number;
  nombre: string;
  identificador: string;
  subdominio: string;
  interna: boolean;
  activa: boolean;
  creadoEn: Date;
}

export type ResultadoCambioSubdominio =
  'cambiado' | 'sin_cambios' | 'invalido' | 'ocupado' | 'inexistente' | null;

@Injectable()
export class EmpresasPlataformaRepository {
  constructor(private readonly conexion: ConexionPlataformaService) {}

  listar(): Promise<EmpresaPlataforma[]> {
    return this.conexion.ejecutar(function (cliente) {
      return cliente.$queryRaw<EmpresaPlataforma[]>`
        SELECT "id", "nombre", "identificador", "subdominio", "interna", "activa", "creado_en" AS "creadoEn"
        FROM public."empresas"
        ORDER BY "id"`;
    });
  }

  async cambiarSubdominio(
    hashSesion: string,
    empresaId: number,
    subdominio: string,
  ): Promise<ResultadoCambioSubdominio> {
    const filas = await this.conexion.ejecutar(function (cliente) {
      return cliente.$queryRaw<{ resultado: ResultadoCambioSubdominio }[]>`
        SELECT public.cambiar_subdominio_empresa(${hashSesion}, ${empresaId}::integer, ${subdominio}) AS "resultado"`;
    });
    return filas[0]?.resultado ?? null;
  }
}
