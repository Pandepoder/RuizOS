-- Bitácora del catálogo (migración custom).
--
-- auditar() acepta ahora columnas a EXCLUIR como argumentos del trigger: el mapa de un
-- desarrollo pesa decenas de KB y no debe copiarse dos veces en cada cambio.

CREATE OR REPLACE FUNCTION auditar() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  excluir text[] := '{}';
  antes jsonb;
  despues jsonb;
BEGIN
  -- TG_ARGV no es un arreglo normal (y es nulo sin argumentos): se copia a uno.
  FOR i IN 0 .. TG_NARGS - 1 LOOP
    excluir := excluir || TG_ARGV[i];
  END LOOP;
  IF TG_OP <> 'INSERT' THEN antes := to_jsonb(OLD) - excluir; END IF;
  IF TG_OP <> 'DELETE' THEN despues := to_jsonb(NEW) - excluir; END IF;
  -- Un UPDATE que solo tocó columnas excluidas no deja fila vacía de contenido.
  IF TG_OP = 'UPDATE' AND antes = despues THEN
    despues := despues || jsonb_build_object('_columnas_excluidas_cambiaron', to_jsonb(excluir));
  END IF;
  INSERT INTO audit_log (usuario_id, tipo_actor, accion, tabla, registro_id, antes, despues, ip)
  VALUES (
    NULLIF(current_setting('app.actor_id', true), ''),
    COALESCE(NULLIF(current_setting('app.actor_tipo', true), ''), 'desconocido'),
    lower(TG_OP),
    TG_TABLE_NAME,
    COALESCE(despues, antes) ->> 'id',
    antes,
    despues,
    NULLIF(current_setting('app.ip', true), '')::inet
  );
  RETURN COALESCE(NEW, OLD);
END;
$$;
--> statement-breakpoint
CREATE TRIGGER desarrollos_auditar AFTER INSERT OR UPDATE OR DELETE ON desarrollos
  FOR EACH ROW EXECUTE FUNCTION auditar('mapa');
--> statement-breakpoint
CREATE TRIGGER propietarios_auditar AFTER INSERT OR UPDATE OR DELETE ON propietarios
  FOR EACH ROW EXECUTE FUNCTION auditar();
--> statement-breakpoint
CREATE TRIGGER lotes_auditar AFTER INSERT OR UPDATE OR DELETE ON lotes
  FOR EACH ROW EXECUTE FUNCTION auditar();
