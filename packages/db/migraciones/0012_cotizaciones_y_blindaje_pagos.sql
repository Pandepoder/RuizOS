ALTER TABLE "pagos" ADD COLUMN IF NOT EXISTS "llave_idempotencia" text;--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "pagos_idempotencia_unica" ON "pagos" USING btree ("llave_idempotencia") WHERE "pagos"."llave_idempotencia" IS NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "pagos_referencia_bancaria_unica" ON "pagos" USING btree ("cuenta_bancaria_id", lower(trim("referencia_externa"))) WHERE "pagos"."estado" = 'vigente' AND "pagos"."cuenta_bancaria_id" IS NOT NULL AND "pagos"."referencia_externa" IS NOT NULL;--> statement-breakpoint
ALTER TABLE "ventas" ADD COLUMN IF NOT EXISTS "enganche_propuesto_centavos" bigint;--> statement-breakpoint
ALTER TABLE "ventas" ADD COLUMN IF NOT EXISTS "plazo_meses_propuesto" integer;--> statement-breakpoint
ALTER TABLE "ventas" ADD CONSTRAINT "ventas_propuesta_valida" CHECK ("plazo_meses_propuesto" IS NULL OR ("plazo_meses_propuesto" BETWEEN 1 AND 360));--> statement-breakpoint
CREATE TYPE "public"."estado_cotizacion" AS ENUM('vigente', 'convertida_apartado', 'vencida', 'descartada');--> statement-breakpoint
CREATE TABLE "cotizaciones" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "cotizaciones_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"vendedor_usuario_id" text NOT NULL,
	"prospecto_id" bigint,
	"cliente_id" bigint,
	"lote_id" bigint NOT NULL,
	"nombre_cliente" text NOT NULL,
	"apellido_paterno_cliente" text NOT NULL,
	"apellido_materno_cliente" text,
	"email_cliente" text,
	"telefono_cliente" text NOT NULL,
	"notas" text,
	"precio_lista_centavos" bigint NOT NULL,
	"descuento_centavos" bigint DEFAULT 0 NOT NULL,
	"precio_final_centavos" bigint NOT NULL,
	"apartado_centavos" bigint NOT NULL,
	"enganche_centavos" bigint NOT NULL,
	"saldo_financiado_centavos" bigint NOT NULL,
	"plazo_meses" integer NOT NULL,
	"mensualidad_base_centavos" bigint NOT NULL,
	"ultima_mensualidad_centavos" bigint NOT NULL,
	"fecha_primera_cuota" date NOT NULL,
	"vigencia_hasta" date NOT NULL,
	"estado" "estado_cotizacion" DEFAULT 'vigente' NOT NULL,
	"venta_convertida_id" bigint,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "cotizaciones_montos_coherentes" CHECK ("cotizaciones"."precio_lista_centavos" > 0 AND "cotizaciones"."descuento_centavos" >= 0 AND "cotizaciones"."precio_final_centavos" = "cotizaciones"."precio_lista_centavos" - "cotizaciones"."descuento_centavos" AND "cotizaciones"."apartado_centavos" > 0 AND "cotizaciones"."enganche_centavos" >= "cotizaciones"."apartado_centavos" AND "cotizaciones"."enganche_centavos" < "cotizaciones"."precio_final_centavos" AND "cotizaciones"."saldo_financiado_centavos" = "cotizaciones"."precio_final_centavos" - "cotizaciones"."enganche_centavos" AND "cotizaciones"."plazo_meses" BETWEEN 1 AND 360 AND "cotizaciones"."mensualidad_base_centavos" > 0 AND "cotizaciones"."ultima_mensualidad_centavos" > 0)
);--> statement-breakpoint
ALTER TABLE "cotizaciones" ADD CONSTRAINT "cotizaciones_vendedor_usuario_id_usuarios_id_fk" FOREIGN KEY ("vendedor_usuario_id") REFERENCES "public"."usuarios"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cotizaciones" ADD CONSTRAINT "cotizaciones_prospecto_id_prospectos_id_fk" FOREIGN KEY ("prospecto_id") REFERENCES "public"."prospectos"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cotizaciones" ADD CONSTRAINT "cotizaciones_cliente_id_clientes_id_fk" FOREIGN KEY ("cliente_id") REFERENCES "public"."clientes"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cotizaciones" ADD CONSTRAINT "cotizaciones_lote_id_lotes_id_fk" FOREIGN KEY ("lote_id") REFERENCES "public"."lotes"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cotizaciones" ADD CONSTRAINT "cotizaciones_venta_convertida_id_ventas_id_fk" FOREIGN KEY ("venta_convertida_id") REFERENCES "public"."ventas"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "cotizaciones_vendedor_idx" ON "cotizaciones" USING btree ("vendedor_usuario_id","created_at");--> statement-breakpoint
CREATE INDEX "cotizaciones_lote_idx" ON "cotizaciones" USING btree ("lote_id");--> statement-breakpoint
CREATE INDEX "cotizaciones_estado_idx" ON "cotizaciones" USING btree ("estado","vigencia_hasta");--> statement-breakpoint
CREATE TRIGGER cotizaciones_auditar AFTER INSERT OR UPDATE OR DELETE ON cotizaciones
  FOR EACH ROW EXECUTE FUNCTION auditar();--> statement-breakpoint
CREATE TRIGGER cotizaciones_sin_borrado BEFORE DELETE ON cotizaciones
  FOR EACH ROW EXECUTE FUNCTION sin_borrado();--> statement-breakpoint
CREATE OR REPLACE FUNCTION verificar_no_sobrepago_cuota() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  v_cuota_id bigint;
  v_monto_cuota bigint;
  v_capital_aplicado bigint;
BEGIN
  v_cuota_id := COALESCE(NEW.cuota_id, OLD.cuota_id);
  IF v_cuota_id IS NULL THEN
    RETURN NULL;
  END IF;
  SELECT monto_centavos INTO v_monto_cuota FROM cuotas WHERE id = v_cuota_id;
  IF v_monto_cuota IS NULL THEN
    RETURN NULL;
  END IF;
  SELECT COALESCE(SUM(ap.monto_centavos), 0) INTO v_capital_aplicado
  FROM aplicaciones_pago ap
  INNER JOIN pagos p ON p.id = ap.pago_id
  WHERE ap.cuota_id = v_cuota_id
    AND p.estado = 'vigente'
    AND ap.concepto IN ('apartado', 'enganche', 'capital');
  IF v_capital_aplicado > v_monto_cuota THEN
    RAISE EXCEPTION 'El capital aplicado (%) de la cuota # % supera el monto programado (%)', v_capital_aplicado, v_cuota_id, v_monto_cuota
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NULL;
END;
$$;--> statement-breakpoint
CREATE CONSTRAINT TRIGGER aplicaciones_sin_sobrepago_capital_chk
  AFTER INSERT OR UPDATE ON aplicaciones_pago
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION verificar_no_sobrepago_cuota();
