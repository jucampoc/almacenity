import { Injectable } from '@nestjs/common';
import type { ClaseUsuario } from '../../generated/prisma/client';
import { PrismaService } from '../../prisma/prisma.service';

export interface EmpresaDeEntrada {
  id: number;
  activa: boolean;
  estadoOperativo: string;
}

export interface CuentaDeEntrada {
  id: number;
  clase: ClaseUsuario;
  contrasenaHash: string | null;
  activo: boolean;
  pendiente: boolean;
  verificado: boolean;
}

@Injectable()
export class EntradaCentralRepository {
  constructor(private readonly prisma: PrismaService) {}

  buscarEmpresa(codigo: string): Promise<EmpresaDeEntrada | null> {
    return this.prisma.fueraDeEmpresa('resolucion-de-empresa', function (cliente) {
      return cliente.empresa.findUnique({
        where: { codigoEmpresa: codigo },
        select: { id: true, activa: true, estadoOperativo: true },
      });
    });
  }

  async buscarCuenta(empresaId: number, correo: string): Promise<CuentaDeEntrada | null> {
    const filas = await this.prisma.enEmpresaDeSesion(empresaId, function (tx) {
      return tx.$queryRaw<CuentaDeEntrada[]>`
        SELECT u.id, u.clase::text AS "clase", u.contrasena_hash AS "contrasenaHash", u.activo,
          u.activada_en IS NULL AS "pendiente",
          u.correo_verificado_en IS NOT NULL AS "verificado"
        FROM usuarios u
        WHERE u.empresa_id = ${empresaId} AND lower(btrim(u.correo)) = ${correo}`;
    });
    return filas[0] ?? null;
  }
}
