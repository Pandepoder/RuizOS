CREATE TYPE "public"."autor_mensaje_soporte" AS ENUM('cliente', 'staff', 'visitante');--> statement-breakpoint
CREATE TYPE "public"."categoria_ticket_soporte" AS ENUM('pagos', 'escrituracion', 'lote', 'portal', 'otro');--> statement-breakpoint
CREATE TYPE "public"."estado_ticket_soporte" AS ENUM('abierto', 'en_revision', 'resuelto', 'cerrado');--> statement-breakpoint
CREATE TABLE "mensajes_soporte" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "mensajes_soporte_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"ticket_id" bigint NOT NULL,
	"autor_tipo" "autor_mensaje_soporte" NOT NULL,
	"autor_usuario_id" text,
	"autor_nombre" text NOT NULL,
	"cuerpo" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "tickets_soporte" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "tickets_soporte_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"cliente_id" bigint,
	"lote_id" bigint,
	"nombre" text NOT NULL,
	"email" text NOT NULL,
	"asunto" text NOT NULL,
	"categoria" "categoria_ticket_soporte" DEFAULT 'otro' NOT NULL,
	"estado" "estado_ticket_soporte" DEFAULT 'abierto' NOT NULL,
	"asignado_a" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "mensajes_soporte" ADD CONSTRAINT "mensajes_soporte_ticket_id_tickets_soporte_id_fk" FOREIGN KEY ("ticket_id") REFERENCES "public"."tickets_soporte"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mensajes_soporte" ADD CONSTRAINT "mensajes_soporte_autor_usuario_id_usuarios_id_fk" FOREIGN KEY ("autor_usuario_id") REFERENCES "public"."usuarios"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tickets_soporte" ADD CONSTRAINT "tickets_soporte_cliente_id_clientes_id_fk" FOREIGN KEY ("cliente_id") REFERENCES "public"."clientes"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tickets_soporte" ADD CONSTRAINT "tickets_soporte_lote_id_lotes_id_fk" FOREIGN KEY ("lote_id") REFERENCES "public"."lotes"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tickets_soporte" ADD CONSTRAINT "tickets_soporte_asignado_a_usuarios_id_fk" FOREIGN KEY ("asignado_a") REFERENCES "public"."usuarios"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "mensajes_soporte_ticket_idx" ON "mensajes_soporte" USING btree ("ticket_id","created_at");--> statement-breakpoint
CREATE INDEX "tickets_soporte_cliente_idx" ON "tickets_soporte" USING btree ("cliente_id");--> statement-breakpoint
CREATE INDEX "tickets_soporte_estado_idx" ON "tickets_soporte" USING btree ("estado","created_at");