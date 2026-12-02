import { argon2, timingSafeEqual } from 'node:crypto';

const FORMATO_PHC =
  /^\$argon2id\$v=19\$m=(\d{1,7}),t=(\d{1,2}),p=(\d{1,2})\$([A-Za-z0-9+/]{16,64})\$([A-Za-z0-9+/]{16,128})$/;
const MEMORIA_MAXIMA = 262144;
const PASADAS_MAXIMAS = 10;
const PARALELISMO_MAXIMO = 4;

interface ParametrosHash {
  memoria: number;
  pasadas: number;
  paralelismo: number;
  sal: Buffer;
  derivada: Buffer;
}

const PARAMETROS_SIMULADOS: ParametrosHash = {
  memoria: 19456,
  pasadas: 2,
  paralelismo: 1,
  sal: Buffer.alloc(16),
  derivada: Buffer.alloc(32),
};

export function normalizarCorreoOperador(correo: string): string {
  return correo.normalize('NFC').trim().toLowerCase();
}

export function normalizarContrasenaOperador(contrasena: string): string {
  return contrasena.normalize('NFKC');
}

function analizarHash(hash: string): ParametrosHash | null {
  const partes = FORMATO_PHC.exec(hash);
  if (!partes) {
    return null;
  }
  const memoria = Number(partes[1]);
  const pasadas = Number(partes[2]);
  const paralelismo = Number(partes[3]);
  if (
    memoria < 8 * paralelismo ||
    memoria > MEMORIA_MAXIMA ||
    pasadas < 1 ||
    pasadas > PASADAS_MAXIMAS ||
    paralelismo < 1 ||
    paralelismo > PARALELISMO_MAXIMO
  ) {
    return null;
  }
  const sal = Buffer.from(partes[4], 'base64');
  const derivada = Buffer.from(partes[5], 'base64');
  if (sal.length < 8 || derivada.length < 16) {
    return null;
  }
  return { memoria, pasadas, paralelismo, sal, derivada };
}

function derivar(contrasena: string, parametros: ParametrosHash): Promise<Buffer> {
  return new Promise(function (resolver, rechazar) {
    argon2(
      'argon2id',
      {
        message: normalizarContrasenaOperador(contrasena),
        nonce: parametros.sal,
        parallelism: parametros.paralelismo,
        tagLength: parametros.derivada.length,
        memory: parametros.memoria,
        passes: parametros.pasadas,
      },
      function (error, derivada) {
        if (error) {
          rechazar(error);
          return;
        }
        resolver(derivada);
      },
    );
  });
}

export async function verificarContrasenaOperador(
  contrasena: string,
  hash: string | null,
): Promise<boolean> {
  const real = hash === null ? null : analizarHash(hash);
  const parametros = real ?? PARAMETROS_SIMULADOS;
  const derivada = await derivar(contrasena, parametros);
  return (
    real !== null &&
    derivada.length === parametros.derivada.length &&
    timingSafeEqual(derivada, parametros.derivada)
  );
}
