-- El efectivo se confirma al registrarlo; se convierte el efectivo pendiente de facturas vigentes
DO $$
DECLARE
  "facturas_en_cuadre" text;
  "facturas_incoherentes" text;
  "facturas_excedidas" text;
BEGIN
  LOCK TABLE "facturas", "pagos", "devoluciones" IN SHARE ROW EXCLUSIVE MODE;

  SELECT string_agg(DISTINCT '#' || f."numero", ', ')
  INTO "facturas_en_cuadre"
  FROM "pagos" p
  JOIN "facturas" f ON f."id" = p."factura_id"
  WHERE f."estado" <> 'anulada'
    AND NOT p."confirmado"
    AND p."cuadre_id" IS NOT NULL;
  IF "facturas_en_cuadre" IS NOT NULL THEN
    RAISE EXCEPTION 'efectivo_sin_cuadre: hay pagos sin confirmar asociados a un cuadre en las facturas %', "facturas_en_cuadre";
  END IF;

  CREATE TEMP TABLE "efectivo_por_convertir" AS
  SELECT f."id" AS "factura_id", f."numero", f."total", f."saldo", sum(p."monto") AS "monto"
  FROM "pagos" p
  JOIN "facturas" f ON f."id" = p."factura_id"
  WHERE f."estado" <> 'anulada'
    AND p."medio" = 'efectivo'
    AND NOT p."confirmado"
    AND p."cuadre_id" IS NULL
  GROUP BY f."id", f."numero", f."total", f."saldo";

  SELECT string_agg('#' || e."numero", ', ' ORDER BY e."numero")
  INTO "facturas_incoherentes"
  FROM "efectivo_por_convertir" e
  WHERE e."saldo" <> e."total"
    - COALESCE((
      SELECT sum(p."monto") FROM "pagos" p
      WHERE p."factura_id" = e."factura_id" AND p."confirmado"
    ), 0)
    - COALESCE((
      SELECT sum(d."monto_credito") FROM "devoluciones" d
      JOIN "pedido_detalles" pd ON pd."id" = d."pedido_detalle_id"
      JOIN "facturas" f ON f."pedido_id" = pd."pedido_id"
      WHERE f."id" = e."factura_id" AND d."estado" = 'aprobada'
    ), 0);
  IF "facturas_incoherentes" IS NOT NULL THEN
    RAISE EXCEPTION 'efectivo_sin_cuadre: el saldo no es total - pagos confirmados - créditos aprobados en las facturas %', "facturas_incoherentes";
  END IF;

  SELECT string_agg('#' || e."numero", ', ' ORDER BY e."numero")
  INTO "facturas_excedidas"
  FROM "efectivo_por_convertir" e
  WHERE e."monto" > e."saldo";
  IF "facturas_excedidas" IS NOT NULL THEN
    RAISE EXCEPTION 'efectivo_sin_cuadre: el efectivo pendiente supera el saldo en las facturas %', "facturas_excedidas";
  END IF;

  UPDATE "facturas" f
  SET "saldo" = f."saldo" - e."monto",
      "estado" = CASE WHEN f."saldo" - e."monto" = 0 THEN 'pagada'::"estado_factura" ELSE f."estado" END,
      "actualizado_en" = now()
  FROM "efectivo_por_convertir" e
  WHERE f."id" = e."factura_id";

  UPDATE "pagos" p
  SET "confirmado" = true,
      "confirmado_por" = p."recibido_por",
      "actualizado_en" = now()
  FROM "efectivo_por_convertir" e
  WHERE p."factura_id" = e."factura_id"
    AND p."medio" = 'efectivo'
    AND NOT p."confirmado"
    AND p."cuadre_id" IS NULL;

  DROP TABLE "efectivo_por_convertir";
END;
$$;
