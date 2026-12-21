import { Socket } from 'node:net';
import { instalarTransporteSesionE2e } from './sesion-cuenta-e2e';

const LOCALES = new Set(['localhost', '127.0.0.1', '::1', '[::1]', '::ffff:127.0.0.1']);
const INSTALADO = Symbol.for('almacenity.sin-red-externa');

type Conectar = (...argumentos: unknown[]) => unknown;
interface Guardia {
  intentos: string[];
}

function destinoDe(argumentos: unknown[]): string | null {
  const [primero, segundo] = (
    Array.isArray(argumentos[0]) ? argumentos[0] : argumentos
  ) as unknown[];
  if (typeof primero === 'object' && primero !== null) {
    const { host, path } = primero as { host?: string | null; path?: string | null };
    return path ? null : (host ?? 'localhost');
  }
  if (typeof primero === 'string' && Number.isNaN(Number(primero))) {
    return null;
  }
  return typeof segundo === 'string' ? segundo : 'localhost';
}

function instalar(): Guardia {
  const prototipo = Socket.prototype as unknown as { connect: Conectar } & Record<symbol, Guardia>;
  if (prototipo[INSTALADO]) {
    return prototipo[INSTALADO];
  }
  const guardia: Guardia = { intentos: [] };
  const conectar = prototipo.connect;
  prototipo.connect = function (this: Socket, ...argumentos: unknown[]) {
    const destino = destinoDe(argumentos);
    if (destino !== null && !LOCALES.has(destino)) {
      guardia.intentos.push(destino);
      throw new Error(`Las pruebas no pueden conectarse a un host externo: ${destino}`);
    }
    return conectar.apply(this, argumentos);
  };
  prototipo[INSTALADO] = guardia;
  return guardia;
}

const guardia = instalar();
instalarTransporteSesionE2e();

export function tomarIntentosExternos(): string[] {
  return guardia.intentos.splice(0);
}

export function exigirSinIntentosExternos(): void {
  const intentos = tomarIntentosExternos();
  if (intentos.length > 0) {
    throw new Error(`La prueba intentó conectarse a un host externo: ${intentos.join(', ')}`);
  }
}

afterEach(exigirSinIntentosExternos);
afterAll(exigirSinIntentosExternos);
