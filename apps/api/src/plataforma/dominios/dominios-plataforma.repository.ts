import { Injectable } from '@nestjs/common';
import type { EmpresaConDominios, EstadoDominioEmpresa } from '@almacenity/tipos';
import { ConexionPlataformaService } from '../conexion/conexion-plataforma.service';

export interface FilaDominio {
  id: number;
  dominio: string;
  estado: EstadoDominioEmpresa;
  desafio: string | null;
  iniciadoPor: string;
  iniciadoEn: Date;
  venceEn: Date;
  verificadoPor: string | null;
  verificadoEn: Date | null;
  retiradoPor: string | null;
  retiradoEn: Date | null;
  motivoRetiro: string | null;
}

export interface DominioIniciado {
  resultado: 'iniciado' | 'invalido' | 'inexistente' | 'ya_verificado';
  id: number | null;
}

export type ResultadoVerificacion = 'verificado' | 'inexistente' | 'estado' | 'sin_coincidencia';
export type ResultadoRetiro =
  'retirado' | 'reautenticacion' | 'invalido' | 'inexistente' | 'estado';

@Injectable()
export class DominiosPlataformaRepository {
  constructor(private readonly conexion: ConexionPlataformaService) {}

  empresas(
    hashSesion: string,
    nombre: string,
    limite: number,
    salto: number,
  ): Promise<(EmpresaConDominios & { total: number })[]> {
    return this.conexion.ejecutar(function (cliente) {
      return cliente.$queryRaw<(EmpresaConDominios & { total: number })[]>`
        SELECT "id", "nombre", "verificados", "total"
        FROM public.empresas_dominios_operador(${hashSesion}, ${nombre}::text, ${limite}::integer,
          ${salto}::integer)`;
    });
  }

  async nombreEmpresa(empresaId: number): Promise<string | null> {
    const filas = await this.conexion.ejecutar(function (cliente) {
      return cliente.$queryRaw<{ nombre: string }[]>`
        SELECT e."nombre" FROM public."empresas" e WHERE e."id" = ${empresaId}::integer`;
    });
    return filas[0]?.nombre ?? null;
  }

  dominios(hashSesion: string, empresaId: number): Promise<FilaDominio[]> {
    return this.conexion.ejecutar(function (cliente) {
      return cliente.$queryRaw<FilaDominio[]>`
        SELECT "id", "dominio", "estado", "desafio", "iniciado_por" AS "iniciadoPor",
          "iniciado_en" AS "iniciadoEn", "vence_en" AS "venceEn",
          "verificado_por" AS "verificadoPor", "verificado_en" AS "verificadoEn",
          "retirado_por" AS "retiradoPor", "retirado_en" AS "retiradoEn",
          "motivo_retiro" AS "motivoRetiro"
        FROM public.dominios_empresa_operador(${hashSesion}, ${empresaId}::integer)`;
    });
  }

  async iniciar(
    hashSesion: string,
    empresaId: number,
    dominio: string,
    desafio: string,
  ): Promise<DominioIniciado | null> {
    const filas = await this.conexion.ejecutar(function (cliente) {
      return cliente.$queryRaw<DominioIniciado[]>`
        SELECT "resultado", "id"
        FROM public.iniciar_dominio_empresa_operador(${hashSesion}, ${empresaId}::integer,
          ${dominio}::text, ${desafio}::text)`;
    });
    return filas[0] ?? null;
  }

  async porVerificar(
    hashSesion: string,
    id: number,
  ): Promise<{ dominio: string; estado: EstadoDominioEmpresa } | null> {
    const filas = await this.conexion.ejecutar(function (cliente) {
      return cliente.$queryRaw<{ dominio: string; estado: EstadoDominioEmpresa }[]>`
        SELECT "dominio", "estado"
        FROM public.dominio_por_verificar_operador(${hashSesion}, ${id}::integer)`;
    });
    return filas[0] ?? null;
  }

  async verificar(
    hashSesion: string,
    id: number,
    publicados: string[],
  ): Promise<ResultadoVerificacion | null> {
    const filas = await this.conexion.ejecutar(function (cliente) {
      return cliente.$queryRaw<{ resultado: ResultadoVerificacion | null }[]>`
        SELECT public.verificar_dominio_empresa_operador(${hashSesion}, ${id}::integer,
          ${publicados}::text[]) AS "resultado"`;
    });
    return filas[0]?.resultado ?? null;
  }

  async retirar(hashSesion: string, id: number, motivo: string): Promise<ResultadoRetiro | null> {
    const filas = await this.conexion.ejecutar(function (cliente) {
      return cliente.$queryRaw<{ resultado: ResultadoRetiro | null }[]>`
        SELECT public.retirar_dominio_empresa_operador(${hashSesion}, ${id}::integer,
          ${motivo}::text) AS "resultado"`;
    });
    return filas[0]?.resultado ?? null;
  }
}
