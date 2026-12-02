import { Injectable } from '@nestjs/common';
import { ConexionPlataformaService } from '../conexion/conexion-plataforma.service';

export interface EmpresaPlataforma {
  id: number;
  nombre: string;
  identificador: string;
  activa: boolean;
  creadoEn: Date;
}

@Injectable()
export class EmpresasPlataformaRepository {
  constructor(private readonly conexion: ConexionPlataformaService) {}

  listar(): Promise<EmpresaPlataforma[]> {
    return this.conexion.ejecutar(function (cliente) {
      return cliente.$queryRaw<EmpresaPlataforma[]>`
        SELECT "id", "nombre", "identificador", "activa", "creado_en" AS "creadoEn"
        FROM public."empresas"
        ORDER BY "id"`;
    });
  }
}
