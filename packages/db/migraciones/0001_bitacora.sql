-- Bitácora: funciones y triggers (migración custom, escrita a mano).
--
-- Quién hizo el cambio lo dice la operación con set_config(..., true) al abrir la
-- transacción (packages/operaciones/src/transaccion.ts). Es local a la transacción,
-- así que funciona igual detrás de un pooler en modo transacción.

CREATE FUNCTION auditar() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  fila jsonb := to_jsonb(COALESCE(NEW, OLD));
BEGIN
  INSERT INTO audit_log (usuario_id, tipo_actor, accion, tabla, registro_id, antes, despues, ip)
  VALUES (
    NULLIF(current_setting('app.actor_id', true), ''),
    COALESCE(NULLIF(current_setting('app.actor_tipo', true), ''), 'desconocido'),
    lower(TG_OP),
    TG_TABLE_NAME,
    fila ->> 'id',
    CASE WHEN TG_OP = 'INSERT' THEN NULL ELSE to_jsonb(OLD) END,
    CASE WHEN TG_OP = 'DELETE' THEN NULL ELSE to_jsonb(NEW) END,
    NULLIF(current_setting('app.ip', true), '')::inet
  );
  RETURN COALESCE(NEW, OLD);
END;
$$;
--> statement-breakpoint
CREATE FUNCTION solo_insercion() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'La tabla % es de solo inserción', TG_TABLE_NAME USING ERRCODE = 'restrict_violation';
END;
$$;
--> statement-breakpoint
CREATE TRIGGER audit_log_solo_insercion BEFORE UPDATE OR DELETE ON audit_log
  FOR EACH ROW EXECUTE FUNCTION solo_insercion();
--> statement-breakpoint
CREATE TRIGGER audit_log_sin_truncate BEFORE TRUNCATE ON audit_log
  FOR EACH STATEMENT EXECUTE FUNCTION solo_insercion();
--> statement-breakpoint
CREATE TRIGGER perfiles_staff_auditar AFTER INSERT OR UPDATE OR DELETE ON perfiles_staff
  FOR EACH ROW EXECUTE FUNCTION auditar();
