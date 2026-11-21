-- AlterTable
ALTER TABLE "pagos" ADD COLUMN     "motivo" TEXT;

-- CreateTable
CREATE TABLE "factura_cuotas" (
    "id" SERIAL NOT NULL,
    "factura_id" INTEGER NOT NULL,
    "numero" INTEGER NOT NULL,
    "fecha" TIMESTAMPTZ(3) NOT NULL,
    "vencimiento" TIMESTAMPTZ(3) NOT NULL,
    "monto" DECIMAL(12,2) NOT NULL,
    "creado_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "factura_cuotas_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "factura_cuotas_factura_id_numero_key" ON "factura_cuotas"("factura_id", "numero");

-- AddForeignKey
ALTER TABLE "factura_cuotas" ADD CONSTRAINT "factura_cuotas_factura_id_fkey" FOREIGN KEY ("factura_id") REFERENCES "facturas"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddCheckConstraint
ALTER TABLE "pagos" ADD CONSTRAINT "pagos_motivo_check" CHECK ("motivo" IS NULL OR length(btrim("motivo")) > 0);
ALTER TABLE "factura_cuotas" ADD CONSTRAINT "factura_cuotas_numero_positivo_check" CHECK ("numero" >= 1);
ALTER TABLE "factura_cuotas" ADD CONSTRAINT "factura_cuotas_monto_no_negativo_check" CHECK ("monto" >= 0);
ALTER TABLE "factura_cuotas" ADD CONSTRAINT "factura_cuotas_vencimiento_check" CHECK ("vencimiento" > "fecha");

-- inicio carga de cuotas
INSERT INTO "factura_cuotas" ("factura_id", "numero", "fecha", "vencimiento", "monto", "actualizado_en")
SELECT
  f."id",
  s."indice" + 1,
  d."dia"::timestamp AT TIME ZONE 'America/Bogota',
  ((d."dia" + 1)::timestamp AT TIME ZONE 'America/Bogota') - interval '1 millisecond',
  CASE
    WHEN s."indice" = f."numero_cuotas" - 1
      THEN f."total" - trunc(f."total" * 100 / f."numero_cuotas") / 100 * (f."numero_cuotas" - 1)
    ELSE trunc(f."total" * 100 / f."numero_cuotas") / 100
  END,
  now()
FROM "facturas" f
CROSS JOIN LATERAL generate_series(0, f."numero_cuotas" - 1) AS s("indice")
CROSS JOIN LATERAL (
  SELECT (f."fecha_inicio_cuotas" AT TIME ZONE 'America/Bogota')::date AS "inicio"
) i
CROSS JOIN LATERAL (
  SELECT (date_trunc('month', i."inicio") + make_interval(months => s."indice"))::date AS "mes"
) m
CROSS JOIN LATERAL (
  SELECT CASE
    WHEN f."periodicidad_cuotas" = 'quincenal' THEN i."inicio" + 15 * s."indice"
    ELSE m."mes" + (LEAST(
      extract(day FROM i."inicio")::int,
      extract(day FROM (m."mes" + interval '1 month' - interval '1 day'))::int
    ) - 1)
  END AS "dia"
) d
WHERE f."periodicidad_cuotas" IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM "factura_cuotas" c WHERE c."factura_id" = f."id")
ORDER BY f."id", s."indice";
-- fin carga de cuotas
