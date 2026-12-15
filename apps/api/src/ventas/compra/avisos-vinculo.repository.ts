import { Injectable } from '@nestjs/common';
import type { FalloAvisoVinculo, TipoAvisoVinculo } from '../../generated/prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { exigeRevision, VARIACION_MAXIMA_ESPERA } from './reglas-avisos-vinculo';

export interface AvisoTomado {
  id: number;
  empresaId: number;
  identificador: string;
  tipo: TipoAvisoVinculo;
  primerVinculo: boolean;
  generacion: number;
  intentos: number;
  correo: string;
}

@Injectable()
export class AvisosVinculoRepository {
  constructor(private readonly prisma: PrismaService) {}

  async empresasConPendientes(): Promise<number[]> {
    const filas = await this.prisma.fueraDeEmpresa(
      'empresas-con-avisos-pendientes',
      function (cliente) {
        return cliente.$queryRaw<{ id: number }[]>`
        SELECT id FROM public.empresas_con_avisos_pendientes() AS e(id)`;
      },
    );
    return filas.map(function (fila) {
      return fila.id;
    });
  }

  async cerrarAgotados(empresaId: number, maximoIntentos: number): Promise<void> {
    await this.prisma.enEmpresaDeSesion(empresaId, function (tx) {
      return tx.$executeRaw`
        UPDATE avisos_correccion_vinculo
        SET estado = 'no_entregado', ultimo_fallo = 'envio_fallido', resuelto_en = now(),
          actualizado_en = now()
        WHERE empresa_id = ${empresaId} AND estado = 'pendiente' AND intentos >= ${maximoIntentos}
          AND proximo_intento_en <= now() AND revision_desde IS NULL`;
    });
  }

  async tomar(empresaId: number, esperasMs: readonly number[]): Promise<AvisoTomado | null> {
    const filas = await this.prisma.enEmpresaDeSesion(empresaId, function (tx) {
      return tx.$queryRaw<AvisoTomado[]>`
        WITH elegidos AS (
          SELECT p.id FROM avisos_correccion_vinculo p
          JOIN usuarios d ON d.empresa_id = p.empresa_id AND d.id = p.usuario_id
          WHERE p.empresa_id = ${empresaId} AND p.estado = 'pendiente'
            AND p.proximo_intento_en <= now() AND p.revision_desde IS NULL
            AND COALESCE(p.no_reintentar_antes_de <= now(), true)
            AND d.correo IS NOT NULL AND d.correo_verificado_en IS NOT NULL
          ORDER BY p.proximo_intento_en, p.id
          LIMIT 1
          FOR UPDATE OF p SKIP LOCKED
        )
        UPDATE avisos_correccion_vinculo a
        SET intentos = a.intentos + 1, actualizado_en = now(),
          proximo_intento_en = now() + interval '1 millisecond'
            * (${[...esperasMs]}::int[])[LEAST(a.intentos + 1, ${esperasMs.length}::int)]
            * (1 + random() * ${VARIACION_MAXIMA_ESPERA}::double precision)
        FROM elegidos e, usuarios u
        WHERE a.id = e.id AND u.empresa_id = a.empresa_id AND u.id = a.usuario_id
          AND u.correo IS NOT NULL AND u.correo_verificado_en IS NOT NULL
        RETURNING a.id, a.empresa_id AS "empresaId", a.identificador, a.tipo,
          a.generacion, a.intentos,
          a.reclamo_id IS NOT NULL AS "primerVinculo",
          u.correo`;
    });
    return filas[0] ?? null;
  }

  async enviado(aviso: AvisoTomado): Promise<void> {
    await this.prisma.enEmpresaDeSesion(aviso.empresaId, function (tx) {
      return tx.$executeRaw`
        UPDATE avisos_correccion_vinculo
        SET estado = 'enviado', ultimo_fallo = NULL, resuelto_en = now(), actualizado_en = now()
        WHERE id = ${aviso.id} AND estado = 'pendiente' AND generacion = ${aviso.generacion}`;
    });
  }

  async fallido(
    aviso: AvisoTomado,
    fallo: FalloAvisoVinculo,
    esperaMs: number | null,
    plazoMs: number | null,
  ): Promise<void> {
    const definitivo = esperaMs === null;
    const revisar = exigeRevision(plazoMs);
    await this.prisma.enEmpresaDeSesion(aviso.empresaId, async function (tx) {
      const [actual] = await tx.$queryRaw<{ vigente: boolean; pendiente: boolean }[]>`
        SELECT estado = 'pendiente' AS "pendiente",
          estado = 'pendiente' AND revision_desde IS NULL AND generacion = ${aviso.generacion}
            AND intentos = ${aviso.intentos} AS "vigente"
        FROM avisos_correccion_vinculo WHERE id = ${aviso.id} AND estado <> 'enviado'
        FOR UPDATE`;
      if (!actual) {
        return;
      }
      if (plazoMs !== null) {
        await tx.$executeRaw`
          UPDATE avisos_correccion_vinculo
          SET no_reintentar_antes_de = now() + interval '1 millisecond' * ${plazoMs}::double precision,
            actualizado_en = now()
          WHERE id = ${aviso.id} AND COALESCE(
            no_reintentar_antes_de < now() + interval '1 millisecond' * ${plazoMs}::double precision,
            true)`;
      }
      if (revisar && actual.pendiente) {
        await tx.$executeRaw`
          UPDATE avisos_correccion_vinculo
          SET ultimo_fallo = ${fallo}::fallo_aviso_vinculo, revision_desde = now(),
            proximo_intento_en = no_reintentar_antes_de, actualizado_en = now()
          WHERE id = ${aviso.id} AND revision_desde IS NULL`;
      } else if (actual.vigente && definitivo) {
        await tx.$executeRaw`
          UPDATE avisos_correccion_vinculo
          SET ultimo_fallo = ${fallo}::fallo_aviso_vinculo, estado = 'no_entregado',
            resuelto_en = now(), actualizado_en = now()
          WHERE id = ${aviso.id}`;
      } else if (actual.pendiente) {
        await tx.$executeRaw`
          UPDATE avisos_correccion_vinculo
          SET ultimo_fallo = CASE WHEN ${actual.vigente} THEN ${fallo}::fallo_aviso_vinculo
              ELSE ultimo_fallo END,
            proximo_intento_en = GREATEST(no_reintentar_antes_de,
              CASE WHEN ${actual.vigente}
                THEN now() + interval '1 millisecond' * ${esperaMs ?? 0}::double precision
                ELSE proximo_intento_en END),
            actualizado_en = now()
          WHERE id = ${aviso.id}`;
      }
    });
  }
}
