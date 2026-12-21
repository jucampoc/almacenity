import { Injectable } from '@nestjs/common';
import type { PropositoIntentoGoogle } from '../../generated/prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import type { Transaccion } from '../seguridad.repository';

export interface DatosNuevoIntento {
  empresaId: number;
  proposito: PropositoIntentoGoogle;
  estadoHash: string;
  navegadorHash: string;
  cuenta?: { usuarioId: number; version: number };
}

export interface IntentoDelNavegador {
  empresaId: number;
  navegadorHash: string;
  referencia: string;
}

export interface CuentaVinculada {
  id: number;
  correo: string;
}

export interface EmpresaVinculadaGoogle {
  empresaId: number;
  codigoEmpresa: string | null;
}

@Injectable()
export class GoogleRepository {
  constructor(private readonly prisma: PrismaService) {}

  enEmpresa<T>(empresaId: number, operacion: (tx: Transaccion) => Promise<T>): Promise<T> {
    return this.prisma.enEmpresaDeSesion(empresaId, operacion);
  }

  async crearIntento(datos: DatosNuevoIntento): Promise<void> {
    await this.enEmpresa(datos.empresaId, async function (tx) {
      await tx.$executeRaw`
        DELETE FROM intentos_google_cuenta
        WHERE empresa_id = ${datos.empresaId} AND vence_en < now()`;
      await tx.$executeRaw`
        INSERT INTO intentos_google_cuenta
          (empresa_id, proposito, estado_hash, navegador_hash, usuario_id, version_credencial, vence_en)
        VALUES (${datos.empresaId}, ${datos.proposito}::proposito_intento_google, ${datos.estadoHash},
          ${datos.navegadorHash}, ${datos.cuenta?.usuarioId ?? null}::int,
          ${datos.cuenta?.version ?? null}::int, CURRENT_TIMESTAMP + interval '10 minutes')`;
    });
  }

  async empresasVinculadas(sujeto: string): Promise<EmpresaVinculadaGoogle[]> {
    return this.prisma.fueraDeEmpresa('resolucion-de-empresa', async function (tx) {
      await tx.$queryRaw`SELECT set_config('app.google_consulta_sujeto', ${sujeto}, true)`;
      return tx.$queryRaw<EmpresaVinculadaGoogle[]>`
        SELECT e.id AS "empresaId", e.codigo_empresa AS "codigoEmpresa"
        FROM vinculos_google_cuenta v
        JOIN empresas e ON e.id = v.empresa_id
        WHERE v.sujeto = ${sujeto}
        ORDER BY e.id`;
    });
  }

  async recibir(
    empresaId: number,
    estadoHash: string,
    navegadorHash: string,
  ): Promise<number | null> {
    const filas = await this.enEmpresa(empresaId, function (tx) {
      return tx.$queryRaw<{ id: number }[]>`
        UPDATE intentos_google_cuenta SET recibido_en = now()
        WHERE empresa_id = ${empresaId} AND estado_hash = ${estadoHash}
          AND navegador_hash = ${navegadorHash}
          AND recibido_en IS NULL AND completado_en IS NULL AND now() < vence_en
        RETURNING id`;
    });
    return filas[0]?.id ?? null;
  }

  async guardarSujeto(empresaId: number, intentoId: number, sujeto: string): Promise<void> {
    await this.enEmpresa(empresaId, function (tx) {
      return tx.$executeRaw`
        UPDATE intentos_google_cuenta SET sujeto = ${sujeto}
        WHERE empresa_id = ${empresaId} AND id = ${intentoId} AND completado_en IS NULL`;
    });
  }

  async cuentaDelIntento(intento: IntentoDelNavegador): Promise<CuentaVinculada | null> {
    const filas = await this.enEmpresa(intento.empresaId, function (tx) {
      return tx.$queryRaw<CuentaVinculada[]>`
        SELECT u.id, u.correo
        FROM intentos_google_cuenta i
        JOIN vinculos_google_cuenta v ON v.empresa_id = i.empresa_id AND v.sujeto = i.sujeto
        JOIN usuarios u ON u.empresa_id = v.empresa_id AND u.id = v.usuario_id
        WHERE i.empresa_id = ${intento.empresaId} AND i.navegador_hash = ${intento.navegadorHash}
          AND left(i.estado_hash, 32) = ${intento.referencia} AND i.proposito = 'entrada'
          AND i.completado_en IS NULL AND now() < i.vence_en
          AND u.activo AND u.activada_en IS NOT NULL AND u.correo_verificado_en IS NOT NULL`;
    });
    return filas[0] ?? null;
  }

  async bloquearCuentaVigente(
    tx: Transaccion,
    empresaId: number,
    usuarioId: number,
  ): Promise<{ version: number } | null> {
    const filas = await tx.$queryRaw<{ version: number }[]>`
      SELECT version_credencial AS "version" FROM usuarios
      WHERE empresa_id = ${empresaId} AND id = ${usuarioId} AND activo
        AND activada_en IS NOT NULL AND correo_verificado_en IS NOT NULL
      FOR UPDATE`;
    return filas[0] ?? null;
  }

  async consumirEntrada(
    tx: Transaccion,
    intento: IntentoDelNavegador,
    usuarioId: number,
  ): Promise<boolean> {
    const filas = await tx.$executeRaw`
      UPDATE intentos_google_cuenta i SET completado_en = now(), sujeto = NULL
      FROM vinculos_google_cuenta v
      WHERE i.empresa_id = ${intento.empresaId} AND i.navegador_hash = ${intento.navegadorHash}
        AND left(i.estado_hash, 32) = ${intento.referencia} AND i.proposito = 'entrada'
        AND i.completado_en IS NULL AND now() < i.vence_en
        AND v.empresa_id = i.empresa_id AND v.sujeto = i.sujeto AND v.usuario_id = ${usuarioId}`;
    return filas === 1;
  }

  async consumirVinculo(
    tx: Transaccion,
    intento: IntentoDelNavegador,
    usuarioId: number,
    version: number,
  ): Promise<string | null> {
    const filas = await tx.$queryRaw<{ id: number; sujeto: string }[]>`
      SELECT id, sujeto FROM intentos_google_cuenta
      WHERE empresa_id = ${intento.empresaId} AND navegador_hash = ${intento.navegadorHash}
        AND left(estado_hash, 32) = ${intento.referencia} AND proposito = 'vinculo'
        AND usuario_id = ${usuarioId} AND version_credencial = ${version}
        AND sujeto IS NOT NULL AND completado_en IS NULL AND now() < vence_en
      FOR UPDATE`;
    const recibido = filas[0];
    if (!recibido) {
      return null;
    }
    await tx.$executeRaw`
      UPDATE intentos_google_cuenta SET completado_en = now(), sujeto = NULL
      WHERE empresa_id = ${intento.empresaId} AND id = ${recibido.id}`;
    return recibido.sujeto;
  }

  async descartar({ empresaId, navegadorHash }: IntentoDelNavegador): Promise<void> {
    await this.enEmpresa(empresaId, function (tx) {
      return tx.$executeRaw`
        UPDATE intentos_google_cuenta SET completado_en = now(), sujeto = NULL
        WHERE empresa_id = ${empresaId} AND navegador_hash = ${navegadorHash}
          AND completado_en IS NULL`;
    });
  }

  async vincular(
    tx: Transaccion,
    empresaId: number,
    usuarioId: number,
    sujeto: string,
  ): Promise<boolean> {
    const filas = await tx.$executeRaw`
      INSERT INTO vinculos_google_cuenta (empresa_id, usuario_id, sujeto)
      VALUES (${empresaId}, ${usuarioId}, ${sujeto})
      ON CONFLICT DO NOTHING`;
    return filas === 1;
  }

  async desvincular(tx: Transaccion, empresaId: number, usuarioId: number): Promise<boolean> {
    const filas = await tx.$executeRaw`
      DELETE FROM vinculos_google_cuenta
      WHERE empresa_id = ${empresaId} AND usuario_id = ${usuarioId}`;
    return filas === 1;
  }

  async vinculadaEn(empresaId: number, usuarioId: number): Promise<Date | null> {
    const filas = await this.enEmpresa(empresaId, function (tx) {
      return tx.$queryRaw<{ creadoEn: Date }[]>`
        SELECT creado_en AS "creadoEn" FROM vinculos_google_cuenta
        WHERE empresa_id = ${empresaId} AND usuario_id = ${usuarioId}`;
    });
    return filas[0]?.creadoEn ?? null;
  }
}
