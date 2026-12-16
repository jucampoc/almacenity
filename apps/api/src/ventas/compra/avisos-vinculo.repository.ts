import { Injectable } from '@nestjs/common';
import type { AmbitoPlazo } from '../../comun/correo/correo-transaccional';
import {
  Prisma,
  type EstadoAvisoVinculo,
  type TipoAvisoVinculo,
} from '../../generated/prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import {
  exigeRevision,
  PLAZO_MAXIMO_AUTOMATICO_MS,
  VARIACION_MAXIMA_ESPERA,
} from './reglas-avisos-vinculo';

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

type Intento = Pick<AvisoTomado, 'id' | 'generacion' | 'intentos'>;

interface AvisoBloqueado {
  estado: EstadoAvisoVinculo;
  vigente: boolean;
  revisionDesde: Date | null;
  resultadoIncierto: boolean;
}

const COLUMNAS_AVISO = Prisma.sql`a.id, a.empresa_id AS "empresaId", a.identificador, a.tipo,
  a.generacion, a.intentos, a.reclamo_id IS NOT NULL AS "primerVinculo", u.correo`;

async function conPlazoVigente(tx: Prisma.TransactionClient, ambito: AmbitoPlazo) {
  const [{ plazo }] = await tx.$queryRaw<{ plazo: Date | null }[]>`
    SELECT public.plazo_correo_vigente(${ambito.huella}) AS plazo`;
  return plazo !== null;
}

async function conCupo(
  tx: Prisma.TransactionClient,
  ambito: AmbitoPlazo,
  avisosPorMinuto: number,
): Promise<boolean> {
  const [{ cupo }] = await tx.$queryRaw<{ cupo: boolean }[]>`
    SELECT public.cupo_avisos_disponible(${ambito.huella}, ${avisosPorMinuto}::integer) AS cupo`;
  return cupo;
}

async function registrarPlazo(
  tx: Prisma.TransactionClient,
  ambito: AmbitoPlazo,
  plazoMs: number,
): Promise<void> {
  await tx.$queryRaw`
    SELECT public.registrar_plazo_correo(${ambito.tipo}, ${ambito.huella},
      ${plazoMs}::double precision)::text`;
}

async function bloquear(
  tx: Prisma.TransactionClient,
  aviso: Intento,
): Promise<AvisoBloqueado | undefined> {
  const [actual] = await tx.$queryRaw<AvisoBloqueado[]>`
    SELECT estado, generacion = ${aviso.generacion} AND intentos = ${aviso.intentos} AS "vigente",
      revision_desde AS "revisionDesde", resultado_incierto AS "resultadoIncierto"
    FROM avisos_correccion_vinculo WHERE id = ${aviso.id}
    FOR UPDATE`;
  return actual;
}

async function resolverIntento(
  tx: Prisma.TransactionClient,
  aviso: Intento,
  estado: 'aceptado' | 'rechazado',
): Promise<boolean> {
  const cambiados = await tx.$executeRaw`
    UPDATE intentos_aviso_vinculo
    SET estado = ${estado}::estado_intento_aviso, resuelto_en = now(), proxima_consulta_en = NULL
    WHERE aviso_id = ${aviso.id} AND generacion = ${aviso.generacion} AND intento = ${aviso.intentos}
      AND estado IN ('en_curso', 'incierto')`;
  return cambiados > 0;
}

async function marcarIncierto(
  tx: Prisma.TransactionClient,
  aviso: Intento,
  consultable: boolean,
): Promise<void> {
  const cambiados = await tx.$executeRaw`
    UPDATE intentos_aviso_vinculo
    SET estado = 'incierto', proxima_consulta_en = CASE WHEN ${consultable} THEN now() END
    WHERE aviso_id = ${aviso.id} AND generacion = ${aviso.generacion} AND intento = ${aviso.intentos}
      AND estado = 'en_curso'`;
  if (cambiados > 0) {
    await tx.$executeRaw`
      UPDATE avisos_correccion_vinculo
      SET ultimo_fallo = 'resultado_incierto', resultado_incierto = true,
        revision_desde = COALESCE(revision_desde, now()), actualizado_en = now()
      WHERE id = ${aviso.id} AND estado = 'pendiente' AND generacion = ${aviso.generacion}
        AND intentos = ${aviso.intentos}`;
  }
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
          AND proximo_intento_en <= now() AND revision_desde IS NULL
          AND NOT EXISTS (
            SELECT 1 FROM intentos_aviso_vinculo i
            WHERE i.aviso_id = avisos_correccion_vinculo.id AND i.generacion = avisos_correccion_vinculo.generacion
              AND i.estado IN ('en_curso', 'incierto'))`;
    });
  }

  async marcarVencidos(empresaId: number, consultable: boolean): Promise<void> {
    await this.prisma.enEmpresaDeSesion(empresaId, async function (tx) {
      const vencidos = await tx.$queryRaw<{ id: number; generacion: number; intentos: number }[]>`
        SELECT a.id, a.generacion, a.intentos FROM avisos_correccion_vinculo a
        JOIN intentos_aviso_vinculo i
          ON i.aviso_id = a.id AND i.generacion = a.generacion AND i.intento = a.intentos
        WHERE a.empresa_id = ${empresaId} AND a.estado = 'pendiente' AND i.estado = 'en_curso'
          AND a.proximo_intento_en <= now()
        ORDER BY a.id
        FOR UPDATE OF a SKIP LOCKED`;
      for (const aviso of vencidos) {
        await marcarIncierto(tx, aviso, consultable);
      }
    });
  }

  async aplazarPorAmbito(empresaId: number, ambito: AmbitoPlazo): Promise<void> {
    await this.prisma.enEmpresaDeSesion(empresaId, async function (tx) {
      await tx.$executeRaw`
        WITH limite AS MATERIALIZED (
          SELECT public.plazo_correo_vigente(${ambito.huella}) AS plazo
        ), elegidos AS (
          SELECT p.id, l.plazo FROM limite l
          JOIN avisos_correccion_vinculo p
            ON l.plazo > now() + interval '1 millisecond' * ${PLAZO_MAXIMO_AUTOMATICO_MS}::double precision
          JOIN usuarios d ON d.empresa_id = p.empresa_id AND d.id = p.usuario_id
          WHERE p.empresa_id = ${empresaId} AND p.estado = 'pendiente'
            AND p.proximo_intento_en <= now() AND p.revision_desde IS NULL
            AND d.correo IS NOT NULL AND d.correo_verificado_en IS NOT NULL
            AND NOT EXISTS (
              SELECT 1 FROM intentos_aviso_vinculo i
              WHERE i.aviso_id = p.id AND i.generacion = p.generacion
                AND i.estado IN ('en_curso', 'incierto'))
          FOR UPDATE OF p SKIP LOCKED
        )
        UPDATE avisos_correccion_vinculo a
        SET no_reintentar_antes_de = GREATEST(a.no_reintentar_antes_de, e.plazo),
          proximo_intento_en = GREATEST(a.no_reintentar_antes_de, e.plazo),
          revision_ambito = ${ambito.huella}, ultimo_fallo = COALESCE(a.ultimo_fallo, 'plazo_proveedor'), revision_desde = now(),
          actualizado_en = now()
        FROM elegidos e WHERE a.id = e.id`;
    });
  }

  async tomar(
    empresaId: number,
    esperasMs: readonly number[],
    ambito: AmbitoPlazo,
    avisosPorMinuto: number,
  ): Promise<AvisoTomado | null> {
    return this.prisma.enEmpresaDeSesion(empresaId, async function (tx) {
      if ((await conPlazoVigente(tx, ambito)) || !(await conCupo(tx, ambito, avisosPorMinuto))) {
        return null;
      }
      const [aviso] = await tx.$queryRaw<AvisoTomado[]>`
        WITH elegidos AS (
          SELECT p.id FROM avisos_correccion_vinculo p
          JOIN usuarios d ON d.empresa_id = p.empresa_id AND d.id = p.usuario_id
          WHERE p.empresa_id = ${empresaId} AND p.estado = 'pendiente'
            AND p.proximo_intento_en <= now() AND p.revision_desde IS NULL
            AND COALESCE(p.no_reintentar_antes_de <= now(), true)
            AND d.correo IS NOT NULL AND d.correo_verificado_en IS NOT NULL
            AND NOT EXISTS (
              SELECT 1 FROM intentos_aviso_vinculo i
              WHERE i.aviso_id = p.id AND i.generacion = p.generacion
                AND i.estado IN ('en_curso', 'incierto'))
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
        RETURNING ${COLUMNAS_AVISO}`;
      if (!aviso) {
        return null;
      }
      await tx.$executeRaw`
        INSERT INTO intentos_aviso_vinculo (empresa_id, aviso_id, generacion, intento, ambito_hash)
        VALUES (${empresaId}, ${aviso.id}, ${aviso.generacion}, ${aviso.intentos}, ${ambito.huella})`;
      return aviso;
    });
  }

  async tomarConsulta(
    empresaId: number,
    esperasMs: readonly number[],
    ambito: AmbitoPlazo,
  ): Promise<AvisoTomado | null> {
    return this.prisma.enEmpresaDeSesion(empresaId, async function (tx) {
      if (await conPlazoVigente(tx, ambito)) {
        return null;
      }
      const [aviso] = await tx.$queryRaw<AvisoTomado[]>`
        SELECT ${COLUMNAS_AVISO}
        FROM avisos_correccion_vinculo a
        JOIN usuarios u ON u.empresa_id = a.empresa_id AND u.id = a.usuario_id
        JOIN intentos_aviso_vinculo i
          ON i.aviso_id = a.id AND i.generacion = a.generacion AND i.intento = a.intentos
        WHERE a.empresa_id = ${empresaId} AND a.estado = 'pendiente' AND a.resultado_incierto
          AND i.estado = 'incierto' AND i.proxima_consulta_en <= now()
          AND i.ambito_hash = ${ambito.huella}
        ORDER BY i.proxima_consulta_en, a.id
        LIMIT 1
        FOR UPDATE OF a SKIP LOCKED`;
      if (!aviso) {
        return null;
      }
      await tx.$executeRaw`
        UPDATE intentos_aviso_vinculo
        SET consultas = consultas + 1,
          proxima_consulta_en = CASE WHEN consultas < ${esperasMs.length}::int
            THEN now() + interval '1 millisecond' * (${[...esperasMs]}::int[])[consultas + 1] END
        WHERE aviso_id = ${aviso.id} AND generacion = ${aviso.generacion}
          AND intento = ${aviso.intentos}`;
      return aviso;
    });
  }

  async aplazarAmbito(empresaId: number, ambito: AmbitoPlazo, plazoMs: number): Promise<void> {
    await this.prisma.enEmpresaDeSesion(empresaId, function (tx) {
      return registrarPlazo(tx, ambito, plazoMs);
    });
  }

  async enviado(aviso: AvisoTomado): Promise<void> {
    await this.prisma.enEmpresaDeSesion(aviso.empresaId, async function (tx) {
      await bloquear(tx, aviso);
      await resolverIntento(tx, aviso, 'aceptado');
      await tx.$executeRaw`
        UPDATE avisos_correccion_vinculo
        SET estado = 'enviado', ultimo_fallo = NULL, resuelto_en = now(), actualizado_en = now(),
          revision_desde = CASE WHEN resultado_incierto THEN NULL ELSE revision_desde END,
          resultado_incierto = false
        WHERE id = ${aviso.id} AND estado = 'pendiente' AND generacion = ${aviso.generacion}`;
    });
  }

  async incierto(aviso: AvisoTomado, consultable: boolean): Promise<void> {
    await this.prisma.enEmpresaDeSesion(aviso.empresaId, async function (tx) {
      await bloquear(tx, aviso);
      await marcarIncierto(tx, aviso, consultable);
    });
  }

  async rechazado(
    aviso: AvisoTomado,
    esperaMs: number | null,
    plazoMs: number | null,
    ambito: AmbitoPlazo,
  ): Promise<void> {
    const revisar = exigeRevision(plazoMs);
    await this.prisma.enEmpresaDeSesion(aviso.empresaId, async function (tx) {
      const actual = await bloquear(tx, aviso);
      const resuelto = await resolverIntento(tx, aviso, 'rechazado');
      if (plazoMs !== null) {
        await registrarPlazo(tx, ambito, plazoMs);
      }
      if (!actual || actual.estado === 'enviado' || actual.estado === 'cerrado') {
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
      if (actual.estado !== 'pendiente') {
        return;
      }
      const vigente =
        resuelto && actual.vigente && (actual.revisionDesde === null || actual.resultadoIncierto);
      const incierto = actual.resultadoIncierto && !vigente;
      if (revisar) {
        await tx.$executeRaw`
          UPDATE avisos_correccion_vinculo
          SET ultimo_fallo = CASE WHEN ${incierto} THEN ultimo_fallo ELSE 'envio_fallido' END,
            revision_desde = COALESCE(revision_desde, now()), resultado_incierto = ${incierto},
            revision_ambito = CASE WHEN NOT ${incierto} THEN ${ambito.huella} END,
            proximo_intento_en = no_reintentar_antes_de, actualizado_en = now()
          WHERE id = ${aviso.id}`;
      } else if (vigente && esperaMs === null) {
        await tx.$executeRaw`
          UPDATE avisos_correccion_vinculo
          SET ultimo_fallo = 'envio_fallido', estado = 'no_entregado', revision_desde = NULL,
            resultado_incierto = false, resuelto_en = now(), actualizado_en = now()
          WHERE id = ${aviso.id}`;
      } else if (vigente) {
        await tx.$executeRaw`
          UPDATE avisos_correccion_vinculo
          SET ultimo_fallo = 'envio_fallido', revision_desde = NULL, resultado_incierto = false,
            proximo_intento_en = GREATEST(no_reintentar_antes_de,
              now() + interval '1 millisecond' * ${esperaMs}::double precision),
            actualizado_en = now()
          WHERE id = ${aviso.id}`;
      } else {
        await tx.$executeRaw`
          UPDATE avisos_correccion_vinculo
          SET proximo_intento_en = GREATEST(no_reintentar_antes_de, proximo_intento_en),
            actualizado_en = now()
          WHERE id = ${aviso.id}`;
      }
    });
  }
}
