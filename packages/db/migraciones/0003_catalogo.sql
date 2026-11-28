CREATE TYPE "public"."estado_desarrollo" AS ENUM('activo', 'vendido', 'inactivo');--> statement-breakpoint
CREATE TYPE "public"."estado_lote" AS ENUM('disponible', 'apartado', 'vendido', 'bloqueado', 'no_disponible');--> statement-breakpoint
CREATE TABLE "desarrollos" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "desarrollos_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"clave" text NOT NULL,
	"nombre" text NOT NULL,
	"descripcion" text,
	"tipo" text,
	"estado" "estado_desarrollo" DEFAULT 'activo' NOT NULL,
	"monto_apartado_centavos" bigint NOT NULL,
	"enganche_minimo_centavos" bigint NOT NULL,
	"dias_tolerancia_default" integer DEFAULT 0 NOT NULL,
	"ubicacion" text,
	"maps_url" text,
	"mapa" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "desarrollos_clave_unique" UNIQUE("clave"),
	CONSTRAINT "desarrollos_apartado_positivo" CHECK ("desarrollos"."monto_apartado_centavos" > 0),
	CONSTRAINT "desarrollos_enganche_no_negativo" CHECK ("desarrollos"."enganche_minimo_centavos" >= 0),
	CONSTRAINT "desarrollos_tolerancia_no_negativa" CHECK ("desarrollos"."dias_tolerancia_default" >= 0)
);
--> statement-breakpoint
CREATE TABLE "lotes" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "lotes_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"desarrollo_id" bigint NOT NULL,
	"propietario_id" bigint,
	"coto" text,
	"manzana" text NOT NULL,
	"numero" text NOT NULL,
	"clave" text NOT NULL,
	"tipo" text DEFAULT 'Habitacional' NOT NULL,
	"superficie_m2" numeric(10, 2) NOT NULL,
	"precio_m2_centavos" bigint NOT NULL,
	"precio_centavos" bigint NOT NULL,
	"estado" "estado_lote" DEFAULT 'disponible' NOT NULL,
	"bloqueado_por" text,
	"bloqueado_hasta" timestamp with time zone,
	"motivo_bloqueo" text,
	"linderos" jsonb,
	"comentarios_internos" text,
	"mapa_path_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "lotes_clave_unica" UNIQUE("desarrollo_id","clave"),
	CONSTRAINT "lotes_figura_unica" UNIQUE("desarrollo_id","mapa_path_id"),
	CONSTRAINT "lotes_superficie_positiva" CHECK ("lotes"."superficie_m2" > 0),
	CONSTRAINT "lotes_precio_m2_positivo" CHECK ("lotes"."precio_m2_centavos" > 0),
	CONSTRAINT "lotes_precio_positivo" CHECK ("lotes"."precio_centavos" > 0),
	CONSTRAINT "lotes_bloqueo_coherente" CHECK (("lotes"."estado" = 'bloqueado') = ("lotes"."bloqueado_por" IS NOT NULL) AND ("lotes"."estado" = 'bloqueado') = ("lotes"."motivo_bloqueo" IS NOT NULL) AND ("lotes"."estado" = 'bloqueado' OR "lotes"."bloqueado_hasta" IS NULL))
);
--> statement-breakpoint
CREATE TABLE "propietarios" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "propietarios_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"nombre" text NOT NULL,
	"contacto" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "desarrollos" ADD CONSTRAINT "desarrollos_created_by_usuarios_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."usuarios"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lotes" ADD CONSTRAINT "lotes_desarrollo_id_desarrollos_id_fk" FOREIGN KEY ("desarrollo_id") REFERENCES "public"."desarrollos"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lotes" ADD CONSTRAINT "lotes_propietario_id_propietarios_id_fk" FOREIGN KEY ("propietario_id") REFERENCES "public"."propietarios"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lotes" ADD CONSTRAINT "lotes_bloqueado_por_usuarios_id_fk" FOREIGN KEY ("bloqueado_por") REFERENCES "public"."usuarios"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lotes" ADD CONSTRAINT "lotes_created_by_usuarios_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."usuarios"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "lotes_desarrollo_estado_idx" ON "lotes" USING btree ("desarrollo_id","estado");--> statement-breakpoint
CREATE INDEX "lotes_propietario_idx" ON "lotes" USING btree ("propietario_id");--> statement-breakpoint
CREATE UNIQUE INDEX "propietarios_nombre_unico" ON "propietarios" USING btree (lower("nombre"));