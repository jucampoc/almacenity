-- CreateEnum
CREATE TYPE "estado_excepcion_pago" AS ENUM ('abierta', 'cerrada');

-- CreateEnum
CREATE TYPE "custodia_excepcion_pago" AS ENUM ('sin_verificar', 'banco', 'persona');

-- CreateEnum
CREATE TYPE "resultado_excepcion_pago" AS ENUM ('no_recibida', 'registrado_por_error', 'devuelta');

-- CreateEnum
CREATE TYPE "tipo_evento_excepcion_pago" AS ENUM ('abierta', 'recepcion_verificada', 'entregado_a_bodega', 'no_recibida', 'registrado_por_error', 'devuelta');

-- CreateTable
CREATE TABLE "excepciones_pago" (
    "id" SERIAL NOT NULL,
    "pago_id" INTEGER NOT NULL,
    "factura_id" INTEGER NOT NULL,
    "estado" "estado_excepcion_pago" NOT NULL DEFAULT 'abierta',
    "custodia" "custodia_excepcion_pago" NOT NULL,
    "custodio_id" INTEGER,
    "resultado" "resultado_excepcion_pago",
    "version" INTEGER NOT NULL DEFAULT 1,
    "abierta_en" TIMESTAMPTZ(3) NOT NULL,
    "abierta_por" INTEGER,
    "carga_inicial" BOOLEAN NOT NULL DEFAULT false,
    "cerrada_en" TIMESTAMPTZ(3),
    "cerrada_por" INTEGER,
    "creado_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "excepciones_pago_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "excepciones_pago_eventos" (
    "id" SERIAL NOT NULL,
    "excepcion_id" INTEGER NOT NULL,
    "tipo" "tipo_evento_excepcion_pago" NOT NULL,
    "registrado_por" INTEGER,
    "entregado_por" INTEGER,
    "recibido_por" INTEGER,
    "custodia_resultante" "custodia_excepcion_pago",
    "custodio_resultante_id" INTEGER,
    "nota" TEXT,
    "referencia" TEXT,
    "fecha_hecho" TIMESTAMPTZ(3) NOT NULL,
    "clave_idempotencia" TEXT,
    "origen" "origen" NOT NULL DEFAULT 'persona',
    "creado_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "excepciones_pago_eventos_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "reembolsos_pago" (
    "id" SERIAL NOT NULL,
    "pago_id" INTEGER NOT NULL,
    "excepcion_id" INTEGER NOT NULL,
    "evento_id" INTEGER NOT NULL,
    "monto" DECIMAL(12,2) NOT NULL,
    "medio_salida" "medio_pago" NOT NULL,
    "entregado_por" INTEGER NOT NULL,
    "registrado_por" INTEGER NOT NULL,
    "fecha_devolucion" TIMESTAMPTZ(3) NOT NULL,
    "referencia" TEXT,
    "origen" "origen" NOT NULL DEFAULT 'persona',
    "creado_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "reembolsos_pago_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "excepciones_pago_pago_id_key" ON "excepciones_pago"("pago_id");

-- CreateIndex
CREATE INDEX "excepciones_pago_factura_id_idx" ON "excepciones_pago"("factura_id");

-- CreateIndex
CREATE INDEX "excepciones_pago_estado_id_idx" ON "excepciones_pago"("estado", "id");

-- CreateIndex
CREATE INDEX "excepciones_pago_custodio_id_idx" ON "excepciones_pago"("custodio_id");

-- CreateIndex
CREATE INDEX "excepciones_pago_abierta_por_idx" ON "excepciones_pago"("abierta_por");

-- CreateIndex
CREATE INDEX "excepciones_pago_cerrada_por_idx" ON "excepciones_pago"("cerrada_por");

-- CreateIndex
CREATE UNIQUE INDEX "excepciones_pago_pago_id_factura_id_key" ON "excepciones_pago"("pago_id", "factura_id");

-- CreateIndex
CREATE UNIQUE INDEX "excepciones_pago_id_pago_id_key" ON "excepciones_pago"("id", "pago_id");

-- CreateIndex
CREATE UNIQUE INDEX "excepciones_pago_eventos_clave_idempotencia_key" ON "excepciones_pago_eventos"("clave_idempotencia");

-- CreateIndex
CREATE INDEX "excepciones_pago_eventos_excepcion_id_id_idx" ON "excepciones_pago_eventos"("excepcion_id", "id");

-- CreateIndex
CREATE INDEX "excepciones_pago_eventos_registrado_por_idx" ON "excepciones_pago_eventos"("registrado_por");

-- CreateIndex
CREATE INDEX "excepciones_pago_eventos_entregado_por_idx" ON "excepciones_pago_eventos"("entregado_por");

-- CreateIndex
CREATE INDEX "excepciones_pago_eventos_recibido_por_idx" ON "excepciones_pago_eventos"("recibido_por");

-- CreateIndex
CREATE INDEX "excepciones_pago_eventos_custodio_resultante_id_idx" ON "excepciones_pago_eventos"("custodio_resultante_id");

-- CreateIndex
CREATE UNIQUE INDEX "excepciones_pago_eventos_id_excepcion_id_key" ON "excepciones_pago_eventos"("id", "excepcion_id");

-- CreateIndex
CREATE UNIQUE INDEX "reembolsos_pago_pago_id_key" ON "reembolsos_pago"("pago_id");

-- CreateIndex
CREATE UNIQUE INDEX "reembolsos_pago_excepcion_id_key" ON "reembolsos_pago"("excepcion_id");

-- CreateIndex
CREATE UNIQUE INDEX "reembolsos_pago_evento_id_key" ON "reembolsos_pago"("evento_id");

-- CreateIndex
CREATE INDEX "reembolsos_pago_entregado_por_idx" ON "reembolsos_pago"("entregado_por");

-- CreateIndex
CREATE INDEX "reembolsos_pago_registrado_por_idx" ON "reembolsos_pago"("registrado_por");

-- CreateIndex
CREATE UNIQUE INDEX "reembolsos_pago_excepcion_id_pago_id_key" ON "reembolsos_pago"("excepcion_id", "pago_id");

-- CreateIndex
CREATE UNIQUE INDEX "reembolsos_pago_evento_id_excepcion_id_key" ON "reembolsos_pago"("evento_id", "excepcion_id");

-- CreateIndex
CREATE UNIQUE INDEX "pagos_id_factura_id_key" ON "pagos"("id", "factura_id");

-- AddForeignKey
ALTER TABLE "excepciones_pago" ADD CONSTRAINT "excepciones_pago_pago_id_factura_id_fkey" FOREIGN KEY ("pago_id", "factura_id") REFERENCES "pagos"("id", "factura_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "excepciones_pago" ADD CONSTRAINT "excepciones_pago_factura_id_fkey" FOREIGN KEY ("factura_id") REFERENCES "facturas"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "excepciones_pago" ADD CONSTRAINT "excepciones_pago_custodio_id_fkey" FOREIGN KEY ("custodio_id") REFERENCES "usuarios"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "excepciones_pago" ADD CONSTRAINT "excepciones_pago_abierta_por_fkey" FOREIGN KEY ("abierta_por") REFERENCES "usuarios"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "excepciones_pago" ADD CONSTRAINT "excepciones_pago_cerrada_por_fkey" FOREIGN KEY ("cerrada_por") REFERENCES "usuarios"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "excepciones_pago_eventos" ADD CONSTRAINT "excepciones_pago_eventos_excepcion_id_fkey" FOREIGN KEY ("excepcion_id") REFERENCES "excepciones_pago"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "excepciones_pago_eventos" ADD CONSTRAINT "excepciones_pago_eventos_registrado_por_fkey" FOREIGN KEY ("registrado_por") REFERENCES "usuarios"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "excepciones_pago_eventos" ADD CONSTRAINT "excepciones_pago_eventos_entregado_por_fkey" FOREIGN KEY ("entregado_por") REFERENCES "usuarios"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "excepciones_pago_eventos" ADD CONSTRAINT "excepciones_pago_eventos_recibido_por_fkey" FOREIGN KEY ("recibido_por") REFERENCES "usuarios"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "excepciones_pago_eventos" ADD CONSTRAINT "excepciones_pago_eventos_custodio_resultante_id_fkey" FOREIGN KEY ("custodio_resultante_id") REFERENCES "usuarios"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reembolsos_pago" ADD CONSTRAINT "reembolsos_pago_pago_id_fkey" FOREIGN KEY ("pago_id") REFERENCES "pagos"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reembolsos_pago" ADD CONSTRAINT "reembolsos_pago_excepcion_id_pago_id_fkey" FOREIGN KEY ("excepcion_id", "pago_id") REFERENCES "excepciones_pago"("id", "pago_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reembolsos_pago" ADD CONSTRAINT "reembolsos_pago_evento_id_excepcion_id_fkey" FOREIGN KEY ("evento_id", "excepcion_id") REFERENCES "excepciones_pago_eventos"("id", "excepcion_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reembolsos_pago" ADD CONSTRAINT "reembolsos_pago_entregado_por_fkey" FOREIGN KEY ("entregado_por") REFERENCES "usuarios"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reembolsos_pago" ADD CONSTRAINT "reembolsos_pago_registrado_por_fkey" FOREIGN KEY ("registrado_por") REFERENCES "usuarios"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Restricciones de integridad
ALTER TABLE "excepciones_pago" ADD CONSTRAINT "excepciones_pago_custodio_check" CHECK (("custodia" = 'persona') = ("custodio_id" IS NOT NULL));
ALTER TABLE "excepciones_pago" ADD CONSTRAINT "excepciones_pago_cierre_check" CHECK (("estado" = 'cerrada') = ("resultado" IS NOT NULL) AND ("estado" = 'cerrada') = ("cerrada_en" IS NOT NULL) AND ("estado" = 'cerrada') = ("cerrada_por" IS NOT NULL));
ALTER TABLE "excepciones_pago" ADD CONSTRAINT "excepciones_pago_apertura_check" CHECK ("abierta_por" IS NOT NULL OR "carga_inicial");
ALTER TABLE "excepciones_pago" ADD CONSTRAINT "excepciones_pago_version_check" CHECK ("version" >= 1);
ALTER TABLE "excepciones_pago_eventos" ADD CONSTRAINT "excepciones_pago_eventos_nota_check" CHECK ("tipo" = 'abierta' OR ("nota" IS NOT NULL AND length(btrim("nota")) > 0));
ALTER TABLE "excepciones_pago_eventos" ADD CONSTRAINT "excepciones_pago_eventos_registrado_check" CHECK ("tipo" = 'abierta' OR "registrado_por" IS NOT NULL);
ALTER TABLE "excepciones_pago_eventos" ADD CONSTRAINT "excepciones_pago_eventos_clave_check" CHECK ("tipo" = 'abierta' OR "clave_idempotencia" IS NOT NULL);
ALTER TABLE "excepciones_pago_eventos" ADD CONSTRAINT "excepciones_pago_eventos_custodia_check" CHECK (("custodia_resultante" = 'persona') = ("custodio_resultante_id" IS NOT NULL) OR ("custodia_resultante" IS NULL AND "custodio_resultante_id" IS NULL));
ALTER TABLE "excepciones_pago_eventos" ADD CONSTRAINT "excepciones_pago_eventos_bodega_check" CHECK ("tipo" <> 'entregado_a_bodega' OR ("entregado_por" IS NOT NULL AND "recibido_por" IS NOT NULL AND "entregado_por" <> "recibido_por" AND "custodia_resultante" = 'persona' AND "custodio_resultante_id" = "recibido_por"));
ALTER TABLE "excepciones_pago_eventos" ADD CONSTRAINT "excepciones_pago_eventos_devuelta_check" CHECK ("tipo" <> 'devuelta' OR "entregado_por" IS NOT NULL);
ALTER TABLE "excepciones_pago_eventos" ADD CONSTRAINT "excepciones_pago_eventos_referencia_check" CHECK ("referencia" IS NULL OR length(btrim("referencia")) > 0);
ALTER TABLE "reembolsos_pago" ADD CONSTRAINT "reembolsos_pago_monto_positivo_check" CHECK ("monto" > 0);
ALTER TABLE "reembolsos_pago" ADD CONSTRAINT "reembolsos_pago_referencia_check" CHECK ("referencia" IS NULL OR length(btrim("referencia")) > 0);

-- Una excepción solo se abre sobre una factura anulada y no cambia de pago
CREATE FUNCTION "excepciones_pago_validar_factura"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND (NEW."pago_id" <> OLD."pago_id" OR NEW."factura_id" <> OLD."factura_id") THEN
    RAISE EXCEPTION 'excepciones_pago_pago_inmutable' USING ERRCODE = 'check_violation';
  END IF;
  IF TG_OP = 'INSERT' AND NOT EXISTS (
    SELECT 1 FROM "facturas" WHERE "id" = NEW."factura_id" AND "estado" = 'anulada'
  ) THEN
    RAISE EXCEPTION 'excepciones_pago_factura_no_anulada' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "excepciones_pago_validar_factura"
BEFORE INSERT OR UPDATE ON "excepciones_pago"
FOR EACH ROW EXECUTE FUNCTION "excepciones_pago_validar_factura"();

-- Eventos y reembolsos son inmutables
CREATE FUNCTION "historial_pagos_inmutable"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION '%_inmutable', TG_TABLE_NAME;
END;
$$;

CREATE TRIGGER "excepciones_pago_eventos_inmutables"
BEFORE UPDATE OR DELETE ON "excepciones_pago_eventos"
FOR EACH ROW EXECUTE FUNCTION "historial_pagos_inmutable"();

CREATE TRIGGER "reembolsos_pago_inmutables"
BEFORE UPDATE OR DELETE ON "reembolsos_pago"
FOR EACH ROW EXECUTE FUNCTION "historial_pagos_inmutable"();

-- Una factura anulada no se vuelve a activar
CREATE FUNCTION "facturas_anulacion_definitiva"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD."estado" = 'anulada' AND NEW."estado" <> 'anulada' THEN
    RAISE EXCEPTION 'facturas_anulacion_definitiva' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "facturas_anulacion_definitiva"
BEFORE UPDATE OF "estado" ON "facturas"
FOR EACH ROW EXECUTE FUNCTION "facturas_anulacion_definitiva"();

-- inicio carga historica
WITH "candidatos" AS (
  SELECT
    p."id" AS "pago_id",
    p."factura_id",
    p."medio",
    p."confirmado",
    p."cuadre_id",
    p."recibido_por",
    c."recibido_por" AS "cuadre_recibido_por",
    ped."cancelado_por",
    COALESCE(ped."fecha_cancelacion", f."actualizado_en") AS "abierta_en"
  FROM "pagos" p
  JOIN "facturas" f ON f."id" = p."factura_id"
  JOIN "pedidos" ped ON ped."id" = f."pedido_id"
  LEFT JOIN "cuadres_efectivo" c ON c."id" = p."cuadre_id"
  WHERE f."estado" = 'anulada'
    AND NOT EXISTS (SELECT 1 FROM "excepciones_pago" e WHERE e."pago_id" = p."id")
),
"clasificados" AS (
  SELECT
    "candidatos".*,
    CASE
      WHEN "medio" = 'transferencia' AND "cuadre_id" IS NULL AND NOT "confirmado" THEN 'transferencia_pendiente'
      WHEN "medio" = 'transferencia' AND "cuadre_id" IS NULL AND "confirmado" THEN 'transferencia_confirmada'
      WHEN "medio" = 'efectivo' AND "cuadre_id" IS NULL AND NOT "confirmado" THEN 'efectivo_sin_cuadre'
      WHEN "medio" = 'efectivo' AND "cuadre_id" IS NOT NULL AND "confirmado" THEN 'efectivo_cuadrado'
      ELSE 'incoherente'
    END AS "caso"
  FROM "candidatos"
),
"custodias" AS (
  SELECT
    "clasificados".*,
    CASE "caso"
      WHEN 'transferencia_confirmada' THEN 'banco'
      WHEN 'efectivo_sin_cuadre' THEN 'persona'
      WHEN 'efectivo_cuadrado' THEN 'persona'
      ELSE 'sin_verificar'
    END::"custodia_excepcion_pago" AS "custodia",
    CASE "caso"
      WHEN 'efectivo_sin_cuadre' THEN "recibido_por"
      WHEN 'efectivo_cuadrado' THEN "cuadre_recibido_por"
      ELSE NULL
    END AS "custodio_id",
    CASE "caso"
      WHEN 'incoherente' THEN 'Custodia no determinable al cargar el historial: los datos del pago son incoherentes'
      WHEN 'efectivo_sin_cuadre' THEN 'Abierta al cargar el historial; custodia según el último registro: quien recibió el pago'
      WHEN 'efectivo_cuadrado' THEN 'Abierta al cargar el historial; custodia según el último registro: quien recibió el cuadre'
      ELSE 'Abierta al cargar el historial de pagos de facturas anuladas'
    END AS "nota"
  FROM "clasificados"
),
"insertadas" AS (
  INSERT INTO "excepciones_pago" (
    "pago_id", "factura_id", "custodia", "custodio_id", "abierta_en", "abierta_por",
    "carga_inicial", "actualizado_en"
  )
  SELECT
    "pago_id", "factura_id", "custodia", "custodio_id", "abierta_en", "cancelado_por",
    true, CURRENT_TIMESTAMP
  FROM "custodias"
  RETURNING "id", "pago_id"
)
INSERT INTO "excepciones_pago_eventos" (
  "excepcion_id", "tipo", "registrado_por", "custodia_resultante", "custodio_resultante_id",
  "nota", "fecha_hecho", "actualizado_en"
)
SELECT
  i."id", 'abierta', c."cancelado_por", c."custodia", c."custodio_id", c."nota", c."abierta_en",
  CURRENT_TIMESTAMP
FROM "insertadas" i
JOIN "custodias" c ON c."pago_id" = i."pago_id";
-- fin carga historica
