import { createHash, randomUUID } from 'node:crypto';
import { AMBITO_BUZON_LOCAL } from './../src/comun/correo/buzon-local-correo';
import { ambitoDePlazo } from './../src/comun/correo/correo-transaccional';
import { poolPropietario } from './propietario';

export async function confirmarPruebaCorreoE2e(operadorId: number): Promise<void> {
  const codigo = createHash('sha256').update(randomUUID()).digest('hex');
  await poolPropietario().query(
    `INSERT INTO pruebas_correo_cobros (ambito_hash, operador_id, codigo_hash, vence_en)
     VALUES ($1, $2, $3, now() + interval '10 minutes')`,
    [ambitoDePlazo(AMBITO_BUZON_LOCAL).huella, operadorId, codigo],
  );
  await poolPropietario().query(
    'UPDATE pruebas_correo_cobros SET confirmada_en = now() WHERE codigo_hash = $1',
    [codigo],
  );
}

export async function borrarPruebasCorreoE2e(): Promise<void> {
  const cliente = await poolPropietario().connect();
  try {
    await cliente.query('BEGIN');
    await cliente.query('ALTER TABLE pruebas_correo_cobros DISABLE TRIGGER USER');
    await cliente.query('DELETE FROM pruebas_correo_cobros');
    await cliente.query('ALTER TABLE pruebas_correo_cobros ENABLE TRIGGER USER');
    await cliente.query('COMMIT');
  } finally {
    cliente.release();
  }
}
