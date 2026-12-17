-- Primera parte de D243 (docs/autenticacion-centralizada.md, sección 8.27): los códigos de recuperación de las cuentas de
-- empresa se guardan con PBKDF2-HMAC-SHA-256 y una sal propia por código, con el formato
-- pbkdf2-sha256$<iteraciones>$<sal>$<hash>. Un código ya guardado con SHA-256 no se puede convertir, porque el código en claro
-- no existe: se conserva, sigue sirviendo una sola vez y su reemplazo nace con el formato nuevo. No borra ni cambia filas.

ALTER TABLE "mfa_codigos_recuperacion_cuenta" DROP CONSTRAINT "mfa_codigos_recuperacion_cuenta_codigo_hash_check";
ALTER TABLE "mfa_codigos_recuperacion_cuenta" ADD CONSTRAINT "mfa_codigos_recuperacion_cuenta_codigo_hash_check" CHECK (
  "codigo_hash" ~ '^pbkdf2-sha256\$[1-9][0-9]{3,7}\$[A-Za-z0-9_-]{22}\$[A-Za-z0-9_-]{43}$'
  OR "codigo_hash" ~ '^[0-9a-f]{64}$');
