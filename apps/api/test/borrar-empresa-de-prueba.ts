import type pg from 'pg';
import { poolPropietario } from './propietario';

const SENTENCIAS_ADICIONALES: string[] = [];
const TABLAS_MFA_CUENTA = [
  'intentos_google_cuenta',
  'vinculos_google_cuenta',
  'mfa_ingresos_cuenta',
  'mfa_desafios_cuenta',
  'mfa_codigos_recuperacion_cuenta',
  'mfa_passkeys_cuenta',
  'mfa_totp_cuenta',
];

export function registrarLimpiezaDeEmpresa(sentencia: string): void {
  if (!SENTENCIAS_ADICIONALES.includes(sentencia)) {
    SENTENCIAS_ADICIONALES.push(sentencia);
  }
}

async function borrarConTriggerApagado(
  cliente: pg.PoolClient,
  tabla: string,
  trigger: string,
  empresas: number[],
): Promise<void> {
  await cliente.query(`ALTER TABLE "${tabla}" DISABLE TRIGGER "${trigger}"`);
  await cliente.query(`DELETE FROM "${tabla}" WHERE empresa_id = ANY($1::int[])`, [empresas]);
  await cliente.query(`ALTER TABLE "${tabla}" ENABLE TRIGGER "${trigger}"`);
}

export async function borrarEmpresasDePrueba(empresas: number[]): Promise<void> {
  const ids = empresas.filter(function (id) {
    return id !== 1;
  });
  if (ids.length === 0) {
    return;
  }
  const cliente = await poolPropietario().connect();
  try {
    await cliente.query('BEGIN');
    await borrarConTriggerApagado(
      cliente,
      'clientes_estado_historial',
      'clientes_estado_historial_inmutable',
      ids,
    );
    await borrarConTriggerApagado(
      cliente,
      'cambios_correo_contacto',
      'cambios_correo_contacto_inmutables',
      ids,
    );
    await borrarConTriggerApagado(
      cliente,
      'reenvios_aviso_vinculo',
      'reenvios_aviso_vinculo_inmutables',
      ids,
    );
    await borrarConTriggerApagado(
      cliente,
      'cierres_aviso_vinculo',
      'cierres_aviso_vinculo_inmutables',
      ids,
    );
    await borrarConTriggerApagado(
      cliente,
      'intentos_aviso_vinculo',
      'intentos_aviso_vinculo_reglas',
      ids,
    );
    await borrarConTriggerApagado(
      cliente,
      'avisos_correccion_vinculo',
      'avisos_correccion_vinculo_reglas',
      ids,
    );
    await borrarConTriggerApagado(
      cliente,
      'solicitudes_separacion_perfil',
      'solicitudes_separacion_perfil_reglas',
      ids,
    );
    for (const sentencia of SENTENCIAS_ADICIONALES) {
      await cliente.query(sentencia, [ids]);
    }
    await borrarConTriggerApagado(
      cliente,
      'cambios_subdominio_empresa',
      'cambios_subdominio_empresa_inmutables',
      ids,
    );
    await borrarConTriggerApagado(
      cliente,
      'eventos_estado_empresa',
      'eventos_estado_empresa_inmutables',
      ids,
    );
    await borrarConTriggerApagado(cliente, 'avisos_suscripcion', 'avisos_suscripcion_reglas', ids);
    for (const tabla of ['saldos_suscripcion', 'terminaciones_suscripcion', 'cobros_suscripcion']) {
      await cliente.query(`ALTER TABLE ${tabla} DISABLE TRIGGER ${tabla}_reglas`);
      await cliente.query(
        `DELETE FROM ${tabla} WHERE suscripcion_id IN
           (SELECT id FROM suscripciones WHERE empresa_id = ANY($1::int[]))`,
        [ids],
      );
      await cliente.query(`ALTER TABLE ${tabla} ENABLE TRIGGER ${tabla}_reglas`);
    }
    await borrarConTriggerApagado(cliente, 'suscripciones', 'suscripciones_reglas', ids);
    await borrarConTriggerApagado(
      cliente,
      'invitaciones_dueno',
      'invitaciones_dueno_inmutables',
      ids,
    );
    await borrarConTriggerApagado(cliente, 'roles_historial', 'roles_historial_inmutable', ids);
    await cliente.query('ALTER TABLE aprobaciones_recuperacion_operador DISABLE TRIGGER USER');
    await cliente.query(
      `DELETE FROM aprobaciones_recuperacion_operador WHERE revision_id IN
         (SELECT id FROM revisiones_recuperacion_operador WHERE empresa_id = ANY($1::int[]))`,
      [ids],
    );
    await cliente.query('ALTER TABLE aprobaciones_recuperacion_operador ENABLE TRIGGER USER');
    await borrarConTriggerApagado(
      cliente,
      'revisiones_recuperacion_operador',
      'revisiones_recuperacion_operador_inmutables',
      ids,
    );
    await borrarConTriggerApagado(
      cliente,
      'recuperaciones_cuenta',
      'recuperaciones_cuenta_reglas',
      ids,
    );
    await borrarConTriggerApagado(cliente, 'dominios_empresa', 'dominios_empresa_reglas', ids);
    await cliente.query('DELETE FROM rol_permisos WHERE empresa_id = ANY($1::int[])', [ids]);
    await cliente.query('DELETE FROM enlaces_cuenta WHERE empresa_id = ANY($1::int[])', [ids]);
    await cliente.query('DELETE FROM sesiones_cuenta WHERE empresa_id = ANY($1::int[])', [ids]);
    for (const tabla of TABLAS_MFA_CUENTA) {
      await cliente.query(`DELETE FROM ${tabla} WHERE empresa_id = ANY($1::int[])`, [ids]);
    }
    await borrarConTriggerApagado(
      cliente,
      'correos_recuperacion_historial',
      'correos_recuperacion_historial_inmutable',
      ids,
    );
    await borrarConTriggerApagado(
      cliente,
      'correos_recuperacion_cuenta',
      'correos_recuperacion_cuenta_reglas',
      ids,
    );
    await borrarConTriggerApagado(
      cliente,
      'solicitudes_invitacion',
      'solicitudes_invitacion_reglas',
      ids,
    );
    await cliente.query('DELETE FROM aceptaciones_cuenta WHERE empresa_id = ANY($1::int[])', [ids]);
    await cliente.query('DELETE FROM usuarios WHERE empresa_id = ANY($1::int[])', [ids]);
    await cliente.query('DELETE FROM roles WHERE empresa_id = ANY($1::int[])', [ids]);
    await cliente.query('DELETE FROM traspasos_compra WHERE empresa_id = ANY($1::int[])', [ids]);
    await cliente.query('DELETE FROM empresas WHERE id = ANY($1::int[])', [ids]);
    await cliente.query('COMMIT');
  } catch (error) {
    await cliente.query('ROLLBACK');
    throw error;
  } finally {
    cliente.release();
  }
}
