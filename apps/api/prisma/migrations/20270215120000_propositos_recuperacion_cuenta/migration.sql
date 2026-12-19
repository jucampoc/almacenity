-- Recuperación central (D284 a D288): propósitos nuevos para el código que se envía al correo de recuperación y para el enlace
-- que se envía después de las dos aprobaciones del soporte.
--
-- Van en una migración aparte porque PostgreSQL no deja usar un valor nuevo de un enum en la misma transacción que lo agrega.
ALTER TYPE "proposito_codigo_cuenta" ADD VALUE IF NOT EXISTS 'recuperacion_cuenta';
ALTER TYPE "proposito_enlace_cuenta" ADD VALUE IF NOT EXISTS 'recuperacion_cuenta';
