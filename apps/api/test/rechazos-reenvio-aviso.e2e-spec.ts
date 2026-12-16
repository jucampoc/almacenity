import 'dotenv/config';
import type { PoolClient } from 'pg';
import { enTransaccionSqlRevertida, intentar } from './aislamiento/sql-revertido';

const CHECK_INCUMPLIDO = '23514';

describe('Tope y contador de rechazos de reenvío (D194, D197, D199)', function () {
  async function operadorDePrueba(cliente: PoolClient): Promise<number> {
    const { rows } = await cliente.query<{ id: number }>(
      `INSERT INTO operadores_plataforma (nombre, correo, contrasena_hash, correo_verificado_en, permisos, actualizado_en)
       VALUES ('Operador ficticio', 'contador.rechazos@prueba.co', '$argon2id$ficticio', now(),
         ARRAY['plataforma.reclamos.ver'], now()) RETURNING id`,
    );
    return rows[0].id;
  }

  async function preparar(cliente: PoolClient): Promise<number> {
    await cliente.query('TRUNCATE rechazos_reenvio_suprimidos');
    return operadorDePrueba(cliente);
  }

  async function rechazar(
    cliente: PoolClient,
    operador: number,
    aviso: number | null,
    motivo = 'limite_reenvios',
  ): Promise<void> {
    await cliente.query(
      'SELECT registrar_rechazo_reenvio($1, $2, $3::motivo_rechazo_reenvio)::text',
      [operador, aviso, motivo],
    );
  }

  async function registrados(cliente: PoolClient, operador: number): Promise<number> {
    const { rows } = await cliente.query<{ total: number }>(
      'SELECT count(*)::int AS total FROM rechazos_reenvio_aviso WHERE operador_id = $1',
      [operador],
    );
    return rows[0].total;
  }

  async function contador(cliente: PoolClient) {
    const { rows } = await cliente.query(
      `SELECT motivo::text, tope::text, total::int FROM rechazos_reenvio_suprimidos
       ORDER BY motivo::text, tope::text, ventana_desde`,
    );
    return rows as unknown[];
  }

  async function envejecer(cliente: PoolClient, operador: number, intervalo: string) {
    await cliente.query('ALTER TABLE rechazos_reenvio_aviso DISABLE TRIGGER USER');
    await cliente.query(
      `UPDATE rechazos_reenvio_aviso SET rechazado_en = rechazado_en - $2::interval
       WHERE operador_id = $1`,
      [operador, intervalo],
    );
    await cliente.query('ALTER TABLE rechazos_reenvio_aviso ENABLE TRIGGER USER');
  }

  it('un rechazo repetido en 15 minutos solo suma al contador', async function () {
    await enTransaccionSqlRevertida(async function (cliente) {
      const operador = await preparar(cliente);
      await rechazar(cliente, operador, 1);
      expect(await contador(cliente)).toEqual([]);
      await rechazar(cliente, operador, 1);
      await rechazar(cliente, operador, 1);
      await rechazar(cliente, operador, 2);
      await rechazar(cliente, operador, 1, 'plazo_proveedor');
      expect(await registrados(cliente, operador)).toBe(3);
      expect(await contador(cliente)).toEqual([
        { motivo: 'limite_reenvios', tope: 'repetido', total: 2 },
      ]);
      await envejecer(cliente, operador, '15 minutes');
      await rechazar(cliente, operador, 1);
      expect(await registrados(cliente, operador)).toBe(4);
      expect(await contador(cliente)).toHaveLength(1);
    });
  });

  it('con 20 por motivo en 24 horas suma al tope máximo, en una sola fila aunque lleguen cientos', async function () {
    await enTransaccionSqlRevertida(async function (cliente) {
      const operador = await preparar(cliente);
      await cliente.query(
        `SELECT registrar_rechazo_reenvio($1, aviso, 'limite_reenvios')::text
         FROM generate_series(1, 520) AS aviso`,
        [operador],
      );
      expect(await registrados(cliente, operador)).toBe(20);
      expect(await contador(cliente)).toEqual([
        { motivo: 'limite_reenvios', tope: 'maximo', total: 500 },
      ]);
      await rechazar(cliente, operador, 1000, 'resultado_incierto');
      expect(await registrados(cliente, operador)).toBe(21);
      await envejecer(cliente, operador, '24 hours');
      await rechazar(cliente, operador, 1000);
      expect(await registrados(cliente, operador)).toBe(22);
    });
  });

  it('cada día UTC tiene su propia ventana', async function () {
    await enTransaccionSqlRevertida(async function (cliente) {
      const operador = await preparar(cliente);
      await cliente.query(
        `INSERT INTO rechazos_reenvio_suprimidos (motivo, tope, ventana_desde, ventana_hasta, total)
         SELECT 'limite_reenvios', 'repetido', dia - interval '24 hours', dia, 7
         FROM (SELECT date_trunc('day', now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC' AS dia) d`,
      );
      await rechazar(cliente, operador, 1);
      await rechazar(cliente, operador, 1);
      expect(await contador(cliente)).toEqual([
        { motivo: 'limite_reenvios', tope: 'repetido', total: 7 },
        { motivo: 'limite_reenvios', tope: 'repetido', total: 1 },
      ]);
    });
  });

  it('el contador no guarda operador, aviso ni texto, y solo puede crecer de uno en uno', async function () {
    await enTransaccionSqlRevertida(async function (cliente) {
      const operador = await preparar(cliente);
      await rechazar(cliente, operador, 1);
      await rechazar(cliente, operador, 1);
      const { rows } = await cliente.query<{ columna: string }>(
        `SELECT column_name AS columna FROM information_schema.columns
         WHERE table_name = 'rechazos_reenvio_suprimidos' ORDER BY column_name`,
      );
      expect(
        rows.map(function (fila) {
          return fila.columna;
        }),
      ).toEqual(['motivo', 'tope', 'total', 'ventana_desde', 'ventana_hasta']);
      for (const sentencia of [
        'UPDATE rechazos_reenvio_suprimidos SET total = total + 2',
        'UPDATE rechazos_reenvio_suprimidos SET total = total - 1',
        "UPDATE rechazos_reenvio_suprimidos SET motivo = 'sin_permiso', total = total + 1",
        'DELETE FROM rechazos_reenvio_suprimidos',
      ]) {
        const error = await intentar(cliente, function () {
          return cliente.query(sentencia);
        });
        expect(error?.code).toBe(CHECK_INCUMPLIDO);
      }
    });
  });

  it('sin aviso no registra ni cuenta nada', async function () {
    await enTransaccionSqlRevertida(async function (cliente) {
      const operador = await preparar(cliente);
      await rechazar(cliente, operador, null);
      expect(await registrados(cliente, operador)).toBe(0);
      expect(await contador(cliente)).toEqual([]);
    });
  });
});
