-- Bitácora, inmutabilidad y coherencia contable de Fases 3 a 8 (migración custom).

CREATE TRIGGER cuentas_bancarias_auditar AFTER INSERT OR UPDATE OR DELETE ON cuentas_bancarias
  FOR EACH ROW EXECUTE FUNCTION auditar();
--> statement-breakpoint
CREATE TRIGGER cargos_extra_auditar AFTER INSERT OR UPDATE OR DELETE ON cargos_extra
  FOR EACH ROW EXECUTE FUNCTION auditar();
--> statement-breakpoint
CREATE TRIGGER cobros_auditar AFTER INSERT OR UPDATE OR DELETE ON cobros
  FOR EACH ROW EXECUTE FUNCTION auditar();
--> statement-breakpoint
CREATE TRIGGER pagos_auditar AFTER INSERT OR UPDATE OR DELETE ON pagos
  FOR EACH ROW EXECUTE FUNCTION auditar();
--> statement-breakpoint
CREATE TRIGGER aplicaciones_pago_auditar AFTER INSERT OR UPDATE OR DELETE ON aplicaciones_pago
  FOR EACH ROW EXECUTE FUNCTION auditar();
--> statement-breakpoint
CREATE TRIGGER ajustes_auditar AFTER INSERT OR UPDATE OR DELETE ON ajustes
  FOR EACH ROW EXECUTE FUNCTION auditar();
--> statement-breakpoint
CREATE TRIGGER convenios_auditar AFTER INSERT OR UPDATE OR DELETE ON convenios
  FOR EACH ROW EXECUTE FUNCTION auditar();
--> statement-breakpoint
CREATE TRIGGER devoluciones_auditar AFTER INSERT OR UPDATE OR DELETE ON devoluciones
  FOR EACH ROW EXECUTE FUNCTION auditar();
--> statement-breakpoint
CREATE TRIGGER devolucion_parcialidades_auditar AFTER INSERT OR UPDATE OR DELETE ON devolucion_parcialidades
  FOR EACH ROW EXECUTE FUNCTION auditar();
--> statement-breakpoint
CREATE TRIGGER traspasos_auditar AFTER INSERT OR UPDATE OR DELETE ON traspasos
  FOR EACH ROW EXECUTE FUNCTION auditar();
--> statement-breakpoint
CREATE TRIGGER documentos_auditar AFTER INSERT OR UPDATE OR DELETE ON documentos
  FOR EACH ROW EXECUTE FUNCTION auditar();
--> statement-breakpoint
CREATE TRIGGER plantillas_contrato_auditar AFTER INSERT OR UPDATE OR DELETE ON plantillas_contrato
  FOR EACH ROW EXECUTE FUNCTION auditar();
--> statement-breakpoint
CREATE TRIGGER contratos_auditar AFTER INSERT OR UPDATE OR DELETE ON contratos
  FOR EACH ROW EXECUTE FUNCTION auditar('datos');
--> statement-breakpoint
CREATE TRIGGER invitaciones_portal_auditar AFTER INSERT OR UPDATE OR DELETE ON invitaciones_portal
  FOR EACH ROW EXECUTE FUNCTION auditar('token_hash');
--> statement-breakpoint
CREATE TRIGGER consentimientos_auditar AFTER INSERT OR UPDATE OR DELETE ON consentimientos
  FOR EACH ROW EXECUTE FUNCTION auditar();
--> statement-breakpoint
CREATE TRIGGER solicitudes_arco_auditar AFTER INSERT OR UPDATE OR DELETE ON solicitudes_arco
  FOR EACH ROW EXECUTE FUNCTION auditar();
--> statement-breakpoint

-- Consentimientos: estrictamente solo inserción (N-06).
CREATE TRIGGER consentimientos_solo_insercion BEFORE UPDATE OR DELETE ON consentimientos
  FOR EACH ROW EXECUTE FUNCTION solo_insercion();
--> statement-breakpoint

-- Los registros financieros, de posventa y contratos no se borran: se cancelan (A-09).
CREATE TRIGGER pagos_sin_borrado BEFORE DELETE ON pagos FOR EACH ROW EXECUTE FUNCTION sin_borrado();
--> statement-breakpoint
CREATE TRIGGER aplicaciones_pago_sin_borrado BEFORE DELETE ON aplicaciones_pago FOR EACH ROW EXECUTE FUNCTION sin_borrado();
--> statement-breakpoint
CREATE TRIGGER ajustes_sin_borrado BEFORE DELETE ON ajustes FOR EACH ROW EXECUTE FUNCTION sin_borrado();
--> statement-breakpoint
CREATE TRIGGER cobros_sin_borrado BEFORE DELETE ON cobros FOR EACH ROW EXECUTE FUNCTION sin_borrado();
--> statement-breakpoint
CREATE TRIGGER convenios_sin_borrado BEFORE DELETE ON convenios FOR EACH ROW EXECUTE FUNCTION sin_borrado();
--> statement-breakpoint
CREATE TRIGGER devoluciones_sin_borrado BEFORE DELETE ON devoluciones FOR EACH ROW EXECUTE FUNCTION sin_borrado();
--> statement-breakpoint
CREATE TRIGGER devolucion_parcialidades_sin_borrado BEFORE DELETE ON devolucion_parcialidades FOR EACH ROW EXECUTE FUNCTION sin_borrado();
--> statement-breakpoint
CREATE TRIGGER traspasos_sin_borrado BEFORE DELETE ON traspasos FOR EACH ROW EXECUTE FUNCTION sin_borrado();
--> statement-breakpoint
CREATE TRIGGER contratos_sin_borrado BEFORE DELETE ON contratos FOR EACH ROW EXECUTE FUNCTION sin_borrado();
--> statement-breakpoint

-- Invariante contable diferido: Σ aplicaciones_pago.monto_centavos = pagos.monto_centavos al confirmar la transacción.
CREATE FUNCTION verificar_suma_aplicaciones_pago() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  v_pago_id bigint;
  v_monto_pago bigint;
  v_suma_aplicaciones bigint;
BEGIN
  IF TG_TABLE_NAME = 'pagos' THEN
    v_pago_id := NEW.id;
  ELSE
    v_pago_id := COALESCE(NEW.pago_id, OLD.pago_id);
  END IF;

  SELECT monto_centavos INTO v_monto_pago FROM pagos WHERE id = v_pago_id;
  IF v_monto_pago IS NULL THEN
    RETURN NULL;
  END IF;

  SELECT COALESCE(SUM(monto_centavos), 0) INTO v_suma_aplicaciones FROM aplicaciones_pago WHERE pago_id = v_pago_id;
  IF v_suma_aplicaciones <> v_monto_pago THEN
    RAISE EXCEPTION 'Las aplicaciones del pago % suman % centavos pero el pago es de % centavos',
      v_pago_id, v_suma_aplicaciones, v_monto_pago USING ERRCODE = 'check_violation';
  END IF;

  RETURN NULL;
END;
$$;
--> statement-breakpoint
CREATE CONSTRAINT TRIGGER pagos_suma_aplicaciones_chk
  AFTER INSERT OR UPDATE OF monto_centavos ON pagos
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION verificar_suma_aplicaciones_pago();
--> statement-breakpoint
CREATE CONSTRAINT TRIGGER aplicaciones_pago_suma_chk
  AFTER INSERT OR UPDATE OR DELETE ON aplicaciones_pago
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION verificar_suma_aplicaciones_pago();
