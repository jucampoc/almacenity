import type { ConexionPlataformaService } from '../conexion/conexion-plataforma.service';
import type {
  AlmacenLimitesPlataforma,
  ConsultaFallos,
  ConteoSolicitudes,
  FallosRegistrados,
} from './almacen-limites';
import { huellaDeClave, SIN_CLAVES, type ClavesLimites } from './huella-claves';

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

function combinar(registros: readonly (FallosRegistrados | null)[]): FallosRegistrados | null {
  return registros.reduce(function (suma, registro) {
    if (!suma || !registro) {
      return suma ?? registro;
    }
    return {
      fallos: suma.fallos + registro.fallos,
      inicio: Math.max(suma.inicio, registro.inicio),
      ultimo: Math.max(suma.ultimo, registro.ultimo),
    };
  }, null);
}

export class AlmacenLimitesPostgresql implements AlmacenLimitesPlataforma {
  private readonly secretoActivo: Buffer | null;
  private readonly secretosAnteriores: Buffer[];

  constructor(
    private readonly conexion: ConexionPlataformaService,
    private readonly claves: ClavesLimites = SIN_CLAVES,
  ) {
    this.secretoActivo = claves.activa?.secreto ?? null;
    this.secretosAnteriores = claves.anteriores.map(function (clave) {
      return clave.secreto;
    });
  }

  async consultar(claves: string[]): Promise<ConsultaFallos> {
    const consultarCon = this.consultarCon.bind(this);
    const consultas = await Promise.all(
      [this.secretoActivo, ...this.secretosAnteriores].map(function (secreto) {
        return consultarCon(claves, secreto);
      }),
    );
    return {
      registros: claves.map(function (_clave, indice) {
        return combinar(
          consultas.map(function (consulta) {
            return consulta.registros[indice];
          }),
        );
      }),
      ahora: consultas[0].ahora,
    };
  }

  private async consultarCon(claves: string[], secreto: Buffer | null): Promise<ConsultaFallos> {
    const hashes = claves.map(function (clave) {
      return huellaDeClave(clave, secreto);
    });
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
    const hash = huellaDeClave(clave, this.secretoActivo);
    const idClave = this.claves.activa?.id;
    const filas = await this.conexion.ejecutar(function (cliente) {
      return idClave === undefined
        ? cliente.$queryRaw<ConteoSolicitudes[]>`
            SELECT "total", "restante_ms" AS "restanteMs"
            FROM public.contar_limite_operacion(${hash}::text, ${ventanaMs}::integer)`
        : cliente.$queryRaw<ConteoSolicitudes[]>`
            SELECT "total", "restante_ms" AS "restanteMs"
            FROM public.contar_limite_versionado(${hash}::text, ${ventanaMs}::integer,
              ${idClave}::text)`;
    });
    if (filas.length === 0) {
      throw new Error('El conteo de límites no devolvió filas.');
    }
    const [conteo] = filas;
    const consultarCon = this.consultarCon.bind(this);
    const previas = await Promise.all(
      this.secretosAnteriores.map(function (secreto) {
        return consultarCon([clave], secreto);
      }),
    );
    return previas.reduce<ConteoSolicitudes>(function (suma, { registros: [registro], ahora }) {
      return registro
        ? {
            total: suma.total + registro.fallos,
            restanteMs: Math.max(suma.restanteMs, registro.inicio + ventanaMs - ahora),
          }
        : suma;
    }, conteo);
  }

  async registrarFallos(claves: string[], ventanaMs: number): Promise<void> {
    const secreto = this.secretoActivo;
    const hashes = claves.map(function (clave) {
      return huellaDeClave(clave, secreto);
    });
    const idClave = this.claves.activa?.id;
    await this.conexion.ejecutar(function (cliente) {
      return idClave === undefined
        ? cliente.$queryRaw`
            SELECT public.registrar_fallos_limites_plataforma(${hashes}::text[],
              ${ventanaMs}::integer)`
        : cliente.$queryRaw`
            SELECT public.registrar_fallos_limites_versionados(${hashes}::text[],
              ${ventanaMs}::integer, ${idClave}::text)`;
    });
  }

  async borrar(clave: string): Promise<void> {
    for (const secreto of [this.secretoActivo, ...this.secretosAnteriores]) {
      const hash = huellaDeClave(clave, secreto);
      await this.conexion.ejecutar(function (cliente) {
        return cliente.$queryRaw`SELECT public.borrar_limite_plataforma(${hash}::text)`;
      });
    }
  }
}
