ALTER TABLE "ventas" DROP CONSTRAINT "ventas_propuesta_valida";--> statement-breakpoint
DROP INDEX "ventas_un_lote_vigente";--> statement-breakpoint
ALTER TABLE "devolucion_parcialidades" ADD COLUMN "fecha_pago" date;--> statement-breakpoint
ALTER TABLE "contratos" ADD COLUMN "pdf_sha256" text;--> statement-breakpoint
CREATE INDEX "sesiones_expira_idx" ON "sesiones" USING btree ("expira_at");--> statement-breakpoint
CREATE INDEX "verificaciones_expira_idx" ON "verificaciones" USING btree ("expira_at");--> statement-breakpoint
CREATE INDEX "limites_peticiones_ultima_idx" ON "limites_peticiones" USING btree ("ultima_peticion");--> statement-breakpoint
CREATE UNIQUE INDEX "ventas_un_lote_vigente" ON "ventas" USING btree ("lote_id") WHERE "ventas"."estado" IN ('apartada', 'en_enganche', 'activa', 'liquidada');--> statement-breakpoint
ALTER TABLE "ventas" ADD CONSTRAINT "ventas_propuesta_valida" CHECK (("ventas"."plazo_meses_propuesto" IS NULL OR ("ventas"."plazo_meses_propuesto" BETWEEN 1 AND 360)) AND ("ventas"."enganche_propuesto_centavos" IS NULL OR "ventas"."enganche_propuesto_centavos" > 0));--> statement-breakpoint
CREATE TRIGGER documentos_sin_borrado BEFORE DELETE ON documentos
  FOR EACH ROW EXECUTE FUNCTION sin_borrado();
