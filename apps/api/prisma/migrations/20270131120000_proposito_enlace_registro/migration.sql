-- D228: propósito nuevo para verificar el correo de un registro de cliente con un enlace.
--
-- Va en una migración aparte porque PostgreSQL no deja usar un valor nuevo de un enum en la misma transacción que lo agrega.
ALTER TYPE "proposito_enlace_cuenta" ADD VALUE 'registro_cliente';
