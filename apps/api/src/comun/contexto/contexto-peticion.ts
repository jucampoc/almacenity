import { AsyncLocalStorage } from 'node:async_hooks';

export const EMPRESA_INICIAL_ID = 1;

export interface ContextoPeticion {
  usuarioId?: number;
  empresaId?: number;
}

const almacen = new AsyncLocalStorage<ContextoPeticion>();

export function ejecutarConContexto<T>(operacion: () => T): T {
  return almacen.run({}, operacion);
}

export function contextoDePeticion(): ContextoPeticion | undefined {
  return almacen.getStore();
}

export function fijarSesionEnContexto(usuarioId: number, empresaId: number): void {
  const contexto = almacen.getStore();
  if (!contexto) {
    throw new Error('La petición no tiene contexto; falta el middleware de contexto.');
  }
  contexto.usuarioId = usuarioId;
  contexto.empresaId = empresaId;
}

export function empresaDelContexto(): number | undefined {
  return almacen.getStore()?.empresaId;
}

export const MENSAJE_EMPRESA_EXIGIDA =
  'La búsqueda por número necesita la empresa de una petición autenticada.';

export function empresaExigida(): number {
  const empresaId = empresaDelContexto();
  if (empresaId === undefined) {
    throw new Error(MENSAJE_EMPRESA_EXIGIDA);
  }
  return empresaId;
}
