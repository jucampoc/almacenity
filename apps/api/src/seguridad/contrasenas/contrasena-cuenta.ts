import { argon2, randomBytes } from 'node:crypto';
import { compare } from 'bcryptjs';
import {
  normalizarContrasenaOperador,
  verificarContrasenaOperador,
} from '../../plataforma/autenticacion/contrasena-operador';

const FORMATO_BCRYPT = /^\$2[aby]\$\d{2}\$[./A-Za-z0-9]{53}$/;
const PREFIJO_ARGON2ID = '$argon2id$';

export const PARAMETROS_ARGON2_CUENTA = {
  memoria: 19456,
  pasadas: 2,
  paralelismo: 1,
  longitudSal: 16,
  longitudHash: 32,
} as const;

export interface VerificacionContrasena {
  valida: boolean;
  requiereRehash: boolean;
}

export function esHashBcrypt(hash: string): boolean {
  return FORMATO_BCRYPT.test(hash);
}

function base64SinRelleno(datos: Buffer): string {
  return datos.toString('base64').replace(/=+$/, '');
}

function derivar(contrasena: string, sal: Buffer): Promise<Buffer> {
  return new Promise(function (resolver, rechazar) {
    argon2(
      'argon2id',
      {
        message: normalizarContrasenaOperador(contrasena),
        nonce: sal,
        parallelism: PARAMETROS_ARGON2_CUENTA.paralelismo,
        tagLength: PARAMETROS_ARGON2_CUENTA.longitudHash,
        memory: PARAMETROS_ARGON2_CUENTA.memoria,
        passes: PARAMETROS_ARGON2_CUENTA.pasadas,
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

export async function hashearContrasenaCuenta(contrasena: string): Promise<string> {
  const sal = randomBytes(PARAMETROS_ARGON2_CUENTA.longitudSal);
  const derivada = await derivar(contrasena, sal);
  const { memoria, pasadas, paralelismo } = PARAMETROS_ARGON2_CUENTA;
  return `$argon2id$v=19$m=${memoria},t=${pasadas},p=${paralelismo}$${base64SinRelleno(sal)}$${base64SinRelleno(derivada)}`;
}

export async function verificarContrasenaCuenta(
  contrasena: string,
  hash: string | null,
): Promise<VerificacionContrasena> {
  if (hash !== null && esHashBcrypt(hash)) {
    const valida = await compare(contrasena, hash);
    return { valida, requiereRehash: valida };
  }
  const argon = hash !== null && hash.startsWith(PREFIJO_ARGON2ID) ? hash : null;
  const valida = await verificarContrasenaOperador(contrasena, argon);
  return { valida: argon !== null && valida, requiereRehash: false };
}
