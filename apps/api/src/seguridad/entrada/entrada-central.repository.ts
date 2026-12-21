import { Injectable } from '@nestjs/common';
import type { ClaseUsuario } from '../../generated/prisma/client';
import { PrismaService } from '../../prisma/prisma.service';

export interface EmpresaDeEntrada {
  id: number;
  activa: boolean;
  estadoOperativo: string;
  codigoEmpresa: string | null;
}

export interface CuentaDeEntrada {
  id: number;
  clase: ClaseUsuario;
  contrasenaHash: string | null;
  activo: boolean;
  pendiente: boolean;
  verificado: boolean;
  nombreUsuario: string | null;
}

@Injectable()
export class EntradaCentralRepository {
  constructor(private readonly prisma: PrismaService) {}

  buscarEmpresa(codigo: string): Promise<EmpresaDeEntrada | null> {
    return this.prisma.fueraDeEmpresa('resolucion-de-empresa', function (cliente) {
      return cliente.empresa.findUnique({
        where: { codigoEmpresa: codigo },
        select: { id: true, activa: true, estadoOperativo: true, codigoEmpresa: true },
      });
    });
  }

  buscarEmpresaPorIdentificador(identificador: string): Promise<EmpresaDeEntrada | null> {
    return this.prisma.fueraDeEmpresa('resolucion-de-empresa', function (cliente) {
      return cliente.empresa.findUnique({
        where: { identificador },
        select: { id: true, activa: true, estadoOperativo: true, codigoEmpresa: true },
      });
    });
  }

  async buscarCuenta(
    empresaId: number,
    tipo: 'correo' | 'usuario',
    identificador: string,
  ): Promise<CuentaDeEntrada | null> {
    const filas = await this.prisma.enEmpresaDeSesion(empresaId, function (tx) {
      return tx.$queryRaw<CuentaDeEntrada[]>`
        SELECT u.id, u.clase::text AS "clase", u.contrasena_hash AS "contrasenaHash", u.activo,
          u.nombre_usuario AS "nombreUsuario",
          u.activada_en IS NULL AS "pendiente",
          u.correo_verificado_en IS NOT NULL AS "verificado"
        FROM usuarios u
        WHERE u.empresa_id = ${empresaId}
          AND ((${tipo} = 'correo' AND lower(btrim(u.correo)) = ${identificador})
            OR (${tipo} = 'usuario' AND u.nombre_usuario = ${identificador}))`;
    });
    return filas[0] ?? null;
  }
}
