-- Bitácora de clientes y ventas (migración custom).
-- "Quién vio o cambió el expediente de X" se responde con estas filas más las de
-- accion = 'lectura_sensible' que escribe la aplicación.

-- Los textos cifrados no se copian a la bitácora: no aportan nada legible y sí volumen.
-- Los índices (HMAC) sí quedan, para saber CUÁNDO cambió una identificación.
CREATE TRIGGER clientes_auditar AFTER INSERT OR UPDATE OR DELETE ON clientes
  FOR EACH ROW EXECUTE FUNCTION auditar('curp_cifrado', 'rfc_cifrado', 'clave_elector_cifrada');
--> statement-breakpoint
CREATE TRIGGER beneficiarios_auditar AFTER INSERT OR UPDATE OR DELETE ON beneficiarios
  FOR EACH ROW EXECUTE FUNCTION auditar();
--> statement-breakpoint
CREATE TRIGGER ventas_auditar AFTER INSERT OR UPDATE OR DELETE ON ventas
  FOR EACH ROW EXECUTE FUNCTION auditar();
--> statement-breakpoint
CREATE TRIGGER cuotas_auditar AFTER INSERT OR UPDATE OR DELETE ON cuotas
  FOR EACH ROW EXECUTE FUNCTION auditar();
--> statement-breakpoint
-- Las cuotas y las ventas no se borran: se cancelan (A-09).
CREATE FUNCTION sin_borrado() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Los registros de % no se borran: se cancelan', TG_TABLE_NAME USING ERRCODE = 'restrict_violation';
END;
$$;
--> statement-breakpoint
CREATE TRIGGER ventas_sin_borrado BEFORE DELETE ON ventas FOR EACH ROW EXECUTE FUNCTION sin_borrado();
--> statement-breakpoint
CREATE TRIGGER cuotas_sin_borrado BEFORE DELETE ON cuotas FOR EACH ROW EXECUTE FUNCTION sin_borrado();
