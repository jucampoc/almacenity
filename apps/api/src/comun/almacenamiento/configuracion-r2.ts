import type { ConfigService } from '@nestjs/config';

export const VARIABLES_R2 = {
  cuenta: 'R2_CUENTA_ID',
  bucket: 'R2_BUCKET',
  claveId: 'R2_CLAVE_ACCESO_ID',
  claveSecreta: 'R2_CLAVE_ACCESO_SECRETA',
} as const;
export const VARIABLE_JURISDICCION_R2 = 'R2_JURISDICCION';
export const JURISDICCIONES_R2 = ['eu', 'us', 'fedramp'];

const PATRON_CUENTA = /^[0-9a-f]{32}$/;
const PATRON_BUCKET = /^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/;

export interface ConfiguracionR2 {
  punto: string;
  bucket: string;
  claveId: string;
  claveSecreta: string;
}

export function leerConfiguracionR2(configuracion: ConfigService): ConfiguracionR2 {
  function leer(variable: string): string {
    return configuracion.get<string>(variable)?.trim() ?? '';
  }

  const faltantes = Object.values(VARIABLES_R2).filter(function (variable) {
    return !leer(variable);
  });
  if (faltantes.length > 0) {
    throw new Error(`ALMACENAMIENTO="r2" necesita estas variables: ${faltantes.join(', ')}.`);
  }
  const cuenta = leer(VARIABLES_R2.cuenta);
  if (!PATRON_CUENTA.test(cuenta)) {
    throw new Error(`${VARIABLES_R2.cuenta} debe tener 32 caracteres hexadecimales en minúsculas.`);
  }
  const bucket = leer(VARIABLES_R2.bucket);
  if (!PATRON_BUCKET.test(bucket)) {
    throw new Error(
      `${VARIABLES_R2.bucket} debe tener de 3 a 63 caracteres: minúsculas, números y guiones, sin guion al principio ni al final.`,
    );
  }
  const jurisdiccion = leer(VARIABLE_JURISDICCION_R2);
  if (jurisdiccion && !JURISDICCIONES_R2.includes(jurisdiccion)) {
    throw new Error(
      `${VARIABLE_JURISDICCION_R2} admite ${JURISDICCIONES_R2.join(', ')} o quedar vacía.`,
    );
  }
  return {
    punto: `https://${cuenta}.${jurisdiccion ? `${jurisdiccion}.` : ''}r2.cloudflarestorage.com`,
    bucket,
    claveId: leer(VARIABLES_R2.claveId),
    claveSecreta: leer(VARIABLES_R2.claveSecreta),
  };
}
