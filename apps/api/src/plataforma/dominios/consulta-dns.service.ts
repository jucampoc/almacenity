import { Resolver } from 'node:dns/promises';
import { isIP } from 'node:net';
import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

export const VARIABLE_SERVIDORES_DNS = 'DOMINIOS_DNS_SERVIDORES';
const ESPERA_CONSULTA_MS = 3_000;
const INTENTOS_CONSULTA = 2;
const MAXIMO_SERVIDORES = 4;
const SIN_REGISTRO = new Set(['ENODATA', 'ENOTFOUND']);

export function leerServidoresDns(valor: string | undefined): string[] {
  const servidores = [
    ...new Set(
      (valor ?? '')
        .split(',')
        .map(function (servidor) {
          return servidor.trim();
        })
        .filter(Boolean),
    ),
  ];
  const validos = servidores.every(function (servidor) {
    return isIP(servidor) !== 0;
  });
  if (!validos || servidores.length > MAXIMO_SERVIDORES) {
    throw new Error(
      `${VARIABLE_SERVIDORES_DNS} debe tener hasta ${MAXIMO_SERVIDORES} direcciones IP separadas por comas.`,
    );
  }
  return servidores;
}

async function consultarServidor(servidor: string, nombre: string): Promise<string[]> {
  const resolutor = new Resolver({ timeout: ESPERA_CONSULTA_MS, tries: INTENTOS_CONSULTA });
  resolutor.setServers([servidor]);
  try {
    const registros = await resolutor.resolveTxt(nombre);
    return registros.map(function (fragmentos) {
      return fragmentos.join('');
    });
  } catch (error) {
    if (SIN_REGISTRO.has((error as NodeJS.ErrnoException).code ?? '')) {
      return [];
    }
    throw error;
  }
}

@Injectable()
export class ConsultaDnsService {
  private readonly servidores: string[];

  constructor(configuracion: ConfigService) {
    this.servidores = leerServidoresDns(configuracion.get<string>(VARIABLE_SERVIDORES_DNS));
  }

  disponible(): boolean {
    return this.servidores.length > 0;
  }

  async textosEnTodos(nombre: string): Promise<string[]> {
    if (!this.disponible()) {
      throw new Error(`Falta ${VARIABLE_SERVIDORES_DNS}.`);
    }
    const [primeros, ...demas] = await Promise.all(
      this.servidores.map(function (servidor) {
        return consultarServidor(servidor, nombre);
      }),
    );
    return primeros.filter(function (texto) {
      return demas.every(function (textos) {
        return textos.includes(texto);
      });
    });
  }
}
