-- Bitácora automática para mesa de soporte y seguimiento de tickets.

CREATE TRIGGER tickets_soporte_auditar AFTER INSERT OR UPDATE OR DELETE ON tickets_soporte
  FOR EACH ROW EXECUTE FUNCTION auditar();
--> statement-breakpoint
CREATE TRIGGER mensajes_soporte_auditar AFTER INSERT OR UPDATE OR DELETE ON mensajes_soporte
  FOR EACH ROW EXECUTE FUNCTION auditar();
