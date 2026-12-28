import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { RUTA_PUBLICA_ARCHIVOS } from './almacenamiento-local';

export const ESPERA_SUBIDA_SEGUNDOS = 3_600;
export const ESPERA_INICIAL_BORRADO_SEGUNDOS = 300;
export const ESPERA_MAXIMA_BORRADO_SEGUNDOS = 86_400;

@Injectable()
export class ArchivosPendientesRepository {
  constructor(private readonly prisma: PrismaService) {}

  async registrarSubida(empresaId: number, clave: string): Promise<void> {
    await this.prisma.enEmpresaDeSesion(empresaId, function (tx) {
      return tx.$executeRaw`
        INSERT INTO archivos_por_eliminar (clave, empresa_id, origen, proximo_intento_en)
        VALUES (${clave}, ${empresaId}, 'subida',
          now() + make_interval(secs => ${ESPERA_SUBIDA_SEGUNDOS}::double precision))
        ON CONFLICT (clave) DO UPDATE
        SET origen = 'subida', intentos = 0, proximo_intento_en = EXCLUDED.proximo_intento_en`;
    });
  }

  async quitar(empresaId: number, clave: string): Promise<void> {
    await this.prisma.enEmpresaDeSesion(empresaId, function (tx) {
      return tx.$executeRaw`
        DELETE FROM archivos_por_eliminar WHERE empresa_id = ${empresaId} AND clave = ${clave}`;
    });
  }

  async empresasConPendientes(): Promise<number[]> {
    const filas = await this.prisma.fueraDeEmpresa('archivos-por-eliminar', function (cliente) {
      return cliente.$queryRaw<{ id: number }[]>`
        SELECT id FROM public.empresas_con_archivos_por_eliminar() AS e(id)`;
    });
    return filas.map(function (fila) {
      return fila.id;
    });
  }

  async tomar(empresaId: number, maximo: number): Promise<string[]> {
    const prefijo = `${RUTA_PUBLICA_ARCHIVOS}/`;
    const filas = await this.prisma.enEmpresaDeSesion(empresaId, async function (tx) {
      await tx.$executeRaw`
        DELETE FROM archivos_por_eliminar a
        WHERE a.empresa_id = ${empresaId} AND a.proximo_intento_en <= now()
          AND (
            EXISTS (
              SELECT 1 FROM producto_fotos f
              WHERE f.empresa_id = ${empresaId}
                AND ${prefijo}::text || a.clave IN (f.url, f.url_miniatura))
            OR EXISTS (
              SELECT 1 FROM devolucion_fotos d
              WHERE d.empresa_id = ${empresaId} AND ${prefijo}::text || a.clave = d.url)
            OR EXISTS (
              SELECT 1 FROM paginas_bienvenida b
              WHERE b.empresa_id = ${empresaId} AND ${prefijo}::text || a.clave = b.logo_url))`;
      return tx.$queryRaw<{ clave: string }[]>`
        UPDATE archivos_por_eliminar a
        SET intentos = a.intentos + 1,
          proximo_intento_en = now() + make_interval(secs => LEAST(
            ${ESPERA_MAXIMA_BORRADO_SEGUNDOS}::double precision,
            ${ESPERA_INICIAL_BORRADO_SEGUNDOS}::double precision * power(2, LEAST(a.intentos, 9))))
        WHERE a.clave IN (
          SELECT p.clave FROM archivos_por_eliminar p
          WHERE p.empresa_id = ${empresaId} AND p.proximo_intento_en <= now()
          ORDER BY p.proximo_intento_en
          LIMIT ${maximo}
          FOR UPDATE SKIP LOCKED)
        RETURNING a.clave`;
    });
    return filas.map(function (fila) {
      return fila.clave;
    });
  }
}
