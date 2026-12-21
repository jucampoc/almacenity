ALTER TABLE usuarios
  ADD COLUMN nombre_usuario varchar(40);

ALTER TABLE usuarios
  ADD CONSTRAINT usuarios_nombre_usuario_formato_check
  CHECK (
    nombre_usuario IS NULL
    OR (
      nombre_usuario = lower(btrim(nombre_usuario))
      AND nombre_usuario ~ '^[a-z0-9][a-z0-9._-]{2,39}$'
    )
  );

CREATE UNIQUE INDEX usuarios_nombre_usuario_key
  ON usuarios (empresa_id, nombre_usuario);
