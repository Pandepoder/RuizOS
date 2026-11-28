CREATE TYPE "public"."estado_cliente" AS ENUM('activo', 'inactivo', 'anonimizado');--> statement-breakpoint
CREATE TYPE "public"."estado_cuota" AS ENUM('vigente', 'reemplazada', 'cancelada');--> statement-breakpoint
CREATE TYPE "public"."estado_venta" AS ENUM('apartada', 'en_enganche', 'activa', 'liquidada', 'cancelada');--> statement-breakpoint
CREATE TYPE "public"."origen_venta" AS ENUM('portal', 'staff', 'vendedor_externo');--> statement-breakpoint
CREATE TYPE "public"."tipo_cuota" AS ENUM('apartado', 'enganche', 'mensualidad', 'convenio');--> statement-breakpoint
CREATE TABLE "beneficiarios" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "beneficiarios_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"cliente_id" bigint NOT NULL,
	"nombre" text NOT NULL,
	"parentesco" text,
	"porcentaje" numeric(5, 2) NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "beneficiarios_porcentaje_valido" CHECK ("beneficiarios"."porcentaje" > 0 AND "beneficiarios"."porcentaje" <= 100)
);
--> statement-breakpoint
CREATE TABLE "clientes" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "clientes_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"nombre" text NOT NULL,
	"apellido_paterno" text NOT NULL,
	"apellido_materno" text,
	"email" text,
	"telefono" text,
	"telefono_alt" text,
	"domicilio" jsonb,
	"domicilio_cobro" jsonb,
	"estado_civil" text,
	"regimen_matrimonial" text,
	"conyuge_nombre" text,
	"lugar_nacimiento" text,
	"curp_cifrado" text,
	"curp_indice" text,
	"rfc_cifrado" text,
	"rfc_indice" text,
	"clave_elector_cifrada" text,
	"usuario_id" text,
	"vendedor_usuario_id" text,
	"estado" "estado_cliente" DEFAULT 'activo' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "clientes_usuario_id_unique" UNIQUE("usuario_id"),
	CONSTRAINT "clientes_curp_coherente" CHECK (("clientes"."curp_cifrado" IS NULL) = ("clientes"."curp_indice" IS NULL)),
	CONSTRAINT "clientes_rfc_coherente" CHECK (("clientes"."rfc_cifrado" IS NULL) = ("clientes"."rfc_indice" IS NULL)),
	CONSTRAINT "clientes_restringidos_cifrados" CHECK (coalesce("clientes"."curp_cifrado", 'v1.a.b.c') ~ '^v[0-9]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$' AND coalesce("clientes"."rfc_cifrado", 'v1.a.b.c') ~ '^v[0-9]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$' AND coalesce("clientes"."clave_elector_cifrada", 'v1.a.b.c') ~ '^v[0-9]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$')
);
--> statement-breakpoint
CREATE TABLE "cuotas" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "cuotas_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"venta_id" bigint NOT NULL,
	"tipo" "tipo_cuota" NOT NULL,
	"numero" integer NOT NULL,
	"fecha_vencimiento" date NOT NULL,
	"monto_centavos" bigint NOT NULL,
	"estado" "estado_cuota" DEFAULT 'vigente' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "cuotas_monto_positivo" CHECK ("cuotas"."monto_centavos" > 0),
	CONSTRAINT "cuotas_numero_valido" CHECK ("cuotas"."numero" >= 1)
);
--> statement-breakpoint
CREATE TABLE "ventas" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "ventas_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"lote_id" bigint NOT NULL,
	"cliente_id" bigint NOT NULL,
	"estado" "estado_venta" DEFAULT 'apartada' NOT NULL,
	"origen" "origen_venta" NOT NULL,
	"vendedor_usuario_id" text,
	"precio_lista_centavos" bigint NOT NULL,
	"descuento_centavos" bigint DEFAULT 0 NOT NULL,
	"descuento_motivo" text,
	"descuento_autorizado_por" text,
	"precio_centavos" bigint NOT NULL,
	"apartado_centavos" bigint NOT NULL,
	"apartado_vence_at" timestamp with time zone NOT NULL,
	"enganche_centavos" bigint,
	"enganche_vence_fecha" date,
	"plazo_meses" integer,
	"fecha_primera_cuota" date,
	"tasa_interes" numeric(7, 4) DEFAULT '0' NOT NULL,
	"dias_tolerancia" integer,
	"recargo_tarifa_centavos" bigint,
	"recargo_periodo_dias" integer,
	"fecha_contrato" date,
	"formalizada_at" timestamp with time zone,
	"formalizada_por" text,
	"cancelada_at" timestamp with time zone,
	"motivo_cancelacion" text,
	"cancelada_por" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ventas_precio_coherente" CHECK ("ventas"."precio_lista_centavos" > 0 AND "ventas"."descuento_centavos" >= 0 AND "ventas"."precio_centavos" = "ventas"."precio_lista_centavos" - "ventas"."descuento_centavos" AND "ventas"."precio_centavos" > 0),
	CONSTRAINT "ventas_descuento_autorizado" CHECK (("ventas"."descuento_centavos" = 0) = ("ventas"."descuento_autorizado_por" IS NULL) AND ("ventas"."descuento_centavos" = 0) = ("ventas"."descuento_motivo" IS NULL)),
	CONSTRAINT "ventas_apartado_positivo" CHECK ("ventas"."apartado_centavos" > 0),
	CONSTRAINT "ventas_sin_interes" CHECK ("ventas"."tasa_interes" = 0),
	CONSTRAINT "ventas_terminos_completos" CHECK (("ventas"."formalizada_at" IS NULL AND "ventas"."enganche_centavos" IS NULL AND "ventas"."plazo_meses" IS NULL AND "ventas"."fecha_primera_cuota" IS NULL AND "ventas"."dias_tolerancia" IS NULL AND "ventas"."recargo_tarifa_centavos" IS NULL AND "ventas"."recargo_periodo_dias" IS NULL AND "ventas"."formalizada_por" IS NULL)
        OR ("ventas"."formalizada_at" IS NOT NULL AND "ventas"."formalizada_por" IS NOT NULL AND "ventas"."enganche_centavos" >= "ventas"."apartado_centavos" AND "ventas"."enganche_centavos" < "ventas"."precio_centavos" AND "ventas"."plazo_meses" BETWEEN 1 AND 360 AND "ventas"."fecha_primera_cuota" IS NOT NULL AND "ventas"."dias_tolerancia" >= 0 AND "ventas"."recargo_tarifa_centavos" >= 0 AND "ventas"."recargo_periodo_dias" > 0)),
	CONSTRAINT "ventas_cancelacion_coherente" CHECK (("ventas"."estado" = 'cancelada') = ("ventas"."cancelada_at" IS NOT NULL) AND ("ventas"."estado" = 'cancelada') = ("ventas"."motivo_cancelacion" IS NOT NULL))
);
--> statement-breakpoint
ALTER TABLE "desarrollos" ADD COLUMN "recargo_tarifa_centavos" bigint DEFAULT 15000 NOT NULL;--> statement-breakpoint
ALTER TABLE "desarrollos" ADD COLUMN "recargo_periodo_dias" integer DEFAULT 7 NOT NULL;--> statement-breakpoint
ALTER TABLE "desarrollos" ADD COLUMN "horas_apartado" integer DEFAULT 24 NOT NULL;--> statement-breakpoint
ALTER TABLE "desarrollos" ADD COLUMN "dias_enganche" integer DEFAULT 15 NOT NULL;--> statement-breakpoint
ALTER TABLE "beneficiarios" ADD CONSTRAINT "beneficiarios_cliente_id_clientes_id_fk" FOREIGN KEY ("cliente_id") REFERENCES "public"."clientes"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "clientes" ADD CONSTRAINT "clientes_usuario_id_usuarios_id_fk" FOREIGN KEY ("usuario_id") REFERENCES "public"."usuarios"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "clientes" ADD CONSTRAINT "clientes_vendedor_usuario_id_usuarios_id_fk" FOREIGN KEY ("vendedor_usuario_id") REFERENCES "public"."usuarios"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "clientes" ADD CONSTRAINT "clientes_created_by_usuarios_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."usuarios"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cuotas" ADD CONSTRAINT "cuotas_venta_id_ventas_id_fk" FOREIGN KEY ("venta_id") REFERENCES "public"."ventas"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ventas" ADD CONSTRAINT "ventas_lote_id_lotes_id_fk" FOREIGN KEY ("lote_id") REFERENCES "public"."lotes"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ventas" ADD CONSTRAINT "ventas_cliente_id_clientes_id_fk" FOREIGN KEY ("cliente_id") REFERENCES "public"."clientes"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ventas" ADD CONSTRAINT "ventas_vendedor_usuario_id_usuarios_id_fk" FOREIGN KEY ("vendedor_usuario_id") REFERENCES "public"."usuarios"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ventas" ADD CONSTRAINT "ventas_descuento_autorizado_por_usuarios_id_fk" FOREIGN KEY ("descuento_autorizado_por") REFERENCES "public"."usuarios"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ventas" ADD CONSTRAINT "ventas_formalizada_por_usuarios_id_fk" FOREIGN KEY ("formalizada_por") REFERENCES "public"."usuarios"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ventas" ADD CONSTRAINT "ventas_cancelada_por_usuarios_id_fk" FOREIGN KEY ("cancelada_por") REFERENCES "public"."usuarios"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ventas" ADD CONSTRAINT "ventas_created_by_usuarios_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."usuarios"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "beneficiarios_cliente_idx" ON "beneficiarios" USING btree ("cliente_id");--> statement-breakpoint
CREATE UNIQUE INDEX "clientes_email_unico" ON "clientes" USING btree (lower("email")) WHERE "clientes"."estado" = 'activo' AND "clientes"."email" IS NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "clientes_curp_unica" ON "clientes" USING btree ("curp_indice") WHERE "clientes"."estado" <> 'anonimizado' AND "clientes"."curp_indice" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "clientes_vendedor_idx" ON "clientes" USING btree ("vendedor_usuario_id");--> statement-breakpoint
CREATE INDEX "clientes_nombre_idx" ON "clientes" USING btree ("apellido_paterno","apellido_materno","nombre");--> statement-breakpoint
CREATE INDEX "clientes_rfc_idx" ON "clientes" USING btree ("rfc_indice");--> statement-breakpoint
CREATE UNIQUE INDEX "cuotas_numero_unico" ON "cuotas" USING btree ("venta_id","tipo","numero") WHERE "cuotas"."estado" = 'vigente';--> statement-breakpoint
CREATE INDEX "cuotas_venta_idx" ON "cuotas" USING btree ("venta_id");--> statement-breakpoint
CREATE INDEX "cuotas_vencimiento_idx" ON "cuotas" USING btree ("fecha_vencimiento") WHERE "cuotas"."estado" = 'vigente';--> statement-breakpoint
CREATE UNIQUE INDEX "ventas_un_lote_vigente" ON "ventas" USING btree ("lote_id") WHERE "ventas"."estado" IN ('apartada', 'en_enganche', 'activa');--> statement-breakpoint
CREATE INDEX "ventas_cliente_idx" ON "ventas" USING btree ("cliente_id");--> statement-breakpoint
CREATE INDEX "ventas_vendedor_idx" ON "ventas" USING btree ("vendedor_usuario_id");--> statement-breakpoint
CREATE INDEX "ventas_estado_idx" ON "ventas" USING btree ("estado");--> statement-breakpoint
ALTER TABLE "desarrollos" ADD CONSTRAINT "desarrollos_recargo_valido" CHECK ("desarrollos"."recargo_tarifa_centavos" >= 0 AND "desarrollos"."recargo_periodo_dias" > 0);--> statement-breakpoint
ALTER TABLE "desarrollos" ADD CONSTRAINT "desarrollos_plazos_validos" CHECK ("desarrollos"."horas_apartado" > 0 AND "desarrollos"."dias_enganche" > 0);