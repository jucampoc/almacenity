import type { Transaccion } from '../../seguridad/seguridad.repository';

export async function declararActor(tx: Transaccion, usuarioId: number): Promise<void> {
  await tx.$executeRaw`SELECT set_config('app.actor_id', ${String(usuarioId)}, true)`;
}
