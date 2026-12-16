import { huellaDeClave } from './huella-claves';
import type { ConexionPlataformaService } from '../conexion/conexion-plataforma.service';
import type {
  AlmacenLimitesPlataforma,
  ConsultaFallos,
  ConteoSolicitudes,
} from './almacen-limites';

interface FilaConsulta {
  clave: string;
  fallos: number | null;
  inicio: Date | null;
  ultimo: Date | null;
  ahora: Date;
}

export function hashDeClave(clave: string): string {
  return huellaDeClave(clave, null);
}

export class AlmacenLimitesPostgresql implements AlmacenLimitesPlataforma {
  private readonly huella: (clave: string) => string;

  constructor(
    private readonly conexion: ConexionPlataformaService,
    secreto: Buffer | null = null,
  ) {
    this.huella = function (clave) {
      return huellaDeClave(clave, secreto);
    };
  }

  async consultar(claves: string[]): Promise<ConsultaFallos> {
    const hashes = claves.map(this.huella);
    const filas = await this.conexion.ejecutar(function (cliente) {
      return cliente.$queryRaw<FilaConsulta[]>`
        SELECT "clave", "fallos", "inicio", "ultimo", "ahora"
        FROM public.consultar_limites_plataforma(${hashes}::text[])`;
    });
    if (filas.length === 0) {
      throw new Error('consultar_limites_plataforma no devolvió filas.');
    }
    const porClave = new Map(
      filas.map(function (fila) {
        return [fila.clave, fila];
      }),
    );
    return {
      registros: hashes.map(function (hash) {
        const fila = porClave.get(hash);
        if (!fila || fila.fallos === null || !fila.inicio || !fila.ultimo) {
          return null;
        }
        return {
          fallos: fila.fallos,
          inicio: fila.inicio.getTime(),
          ultimo: fila.ultimo.getTime(),
        };
      }),
      ahora: filas[0].ahora.getTime(),
    };
  }

  async contar(clave: string, ventanaMs: number): Promise<ConteoSolicitudes> {
    const hash = this.huella(clave);
    const filas = await this.conexion.ejecutar(function (cliente) {
      return cliente.$queryRaw<ConteoSolicitudes[]>`
        SELECT "total", "restante_ms" AS "restanteMs"
        FROM public.contar_limite_operacion(${hash}::text, ${ventanaMs}::integer)`;
    });
    if (filas.length === 0) {
      throw new Error('contar_limite_operacion no devolvió filas.');
    }
    return filas[0];
  }

  async registrarFallos(claves: string[], ventanaMs: number): Promise<void> {
    const hashes = claves.map(this.huella);
    await this.conexion.ejecutar(function (cliente) {
      return cliente.$queryRaw`
        SELECT public.registrar_fallos_limites_plataforma(${hashes}::text[], ${ventanaMs}::integer)`;
    });
  }

  async borrar(clave: string): Promise<void> {
    const hash = this.huella(clave);
    await this.conexion.ejecutar(function (cliente) {
      return cliente.$queryRaw`SELECT public.borrar_limite_plataforma(${hash}::text)`;
    });
  }
}
