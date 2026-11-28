ALTER TABLE "perfiles_staff" ADD COLUMN "requiere_cambio_password" boolean DEFAULT false NOT NULL;--> statement-breakpoint
CREATE TYPE "public"."etapa_prospecto" AS ENUM('nuevo', 'contactado', 'recorrido', 'cotizado', 'ganado', 'descartado');--> statement-breakpoint
CREATE TYPE "public"."origen_prospecto" AS ENUM('mapa_lote', 'simulador', 'soporte', 'contacto_web', 'manual');--> statement-breakpoint
CREATE TABLE "prospectos" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "prospectos_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"nombre" text NOT NULL,
	"email" text NOT NULL,
	"telefono" text,
	"etapa" "etapa_prospecto" DEFAULT 'nuevo' NOT NULL,
	"origen" "origen_prospecto" DEFAULT 'contacto_web' NOT NULL,
	"lote_interes_id" bigint,
	"asignado_a" text,
	"cliente_convertido_id" bigint,
	"ticket_origen_id" bigint,
	"notas" text,
	"motivo_descarte" text,
	"proximo_seguimiento_at" timestamp with time zone,
	"created_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "prospectos" ADD CONSTRAINT "prospectos_lote_interes_id_lotes_id_fk" FOREIGN KEY ("lote_interes_id") REFERENCES "public"."lotes"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "prospectos" ADD CONSTRAINT "prospectos_asignado_a_usuarios_id_fk" FOREIGN KEY ("asignado_a") REFERENCES "public"."usuarios"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "prospectos" ADD CONSTRAINT "prospectos_cliente_convertido_id_clientes_id_fk" FOREIGN KEY ("cliente_convertido_id") REFERENCES "public"."clientes"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "prospectos" ADD CONSTRAINT "prospectos_ticket_origen_id_tickets_soporte_id_fk" FOREIGN KEY ("ticket_origen_id") REFERENCES "public"."tickets_soporte"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "prospectos" ADD CONSTRAINT "prospectos_created_by_usuarios_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."usuarios"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "prospectos_etapa_idx" ON "prospectos" USING btree ("etapa","updated_at");--> statement-breakpoint
CREATE INDEX "prospectos_asignado_idx" ON "prospectos" USING btree ("asignado_a");--> statement-breakpoint
CREATE TRIGGER prospectos_auditar AFTER INSERT OR UPDATE OR DELETE ON prospectos
  FOR EACH ROW EXECUTE FUNCTION auditar();
