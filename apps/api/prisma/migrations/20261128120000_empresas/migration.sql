-- CreateTable
CREATE TABLE "empresas" (
    "id" SERIAL NOT NULL,
    "nombre" TEXT NOT NULL,
    "identificador" TEXT NOT NULL,
    "ranura_unica" BOOLEAN,
    "creado_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "empresas_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "empresas_identificador_key" ON "empresas"("identificador");

-- CreateIndex
CREATE UNIQUE INDEX "empresas_ranura_unica_key" ON "empresas"("ranura_unica");

ALTER TABLE "empresas" ADD CONSTRAINT "empresas_nombre_check" CHECK ("nombre" = btrim("nombre") AND char_length("nombre") BETWEEN 1 AND 80);
ALTER TABLE "empresas" ADD CONSTRAINT "empresas_identificador_check" CHECK ("identificador" ~ '^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$');
ALTER TABLE "empresas" ADD CONSTRAINT "empresas_ranura_unica_check" CHECK ("ranura_unica");

CREATE FUNCTION "empresas_ranura_unica"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM pg_db_role_setting s
    JOIN pg_database d ON d."oid" = s."setdatabase"
    WHERE d."datname" = current_database()
      AND s."setrole" = 0
      AND 'almacenity.permitir_varias_empresas=on' = ANY (s."setconfig")
  ) THEN
    NEW."ranura_unica" := NULL;
  ELSE
    NEW."ranura_unica" := true;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "empresas_ranura_unica"
BEFORE INSERT OR UPDATE ON "empresas"
FOR EACH ROW EXECUTE FUNCTION "empresas_ranura_unica"();

INSERT INTO "empresas" ("id", "nombre", "identificador", "actualizado_en")
VALUES (1, 'Empresa principal', 'principal', CURRENT_TIMESTAMP);

SELECT setval(pg_get_serial_sequence('"empresas"', 'id'), (SELECT max("id") FROM "empresas"));
