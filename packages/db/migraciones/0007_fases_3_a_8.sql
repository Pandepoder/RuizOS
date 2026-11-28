CREATE TYPE "public"."estado_convenio" AS ENUM('vigente', 'cumplido', 'incumplido', 'cancelado');--> statement-breakpoint
CREATE TYPE "public"."concepto_aplicacion" AS ENUM('recargo', 'cargo_extra', 'capital', 'servicios', 'apartado', 'enganche');--> statement-breakpoint
CREATE TYPE "public"."estado_ajuste" AS ENUM('vigente', 'cancelado');--> statement-breakpoint
CREATE TYPE "public"."estado_cargo_extra" AS ENUM('activo', 'cancelado');--> statement-breakpoint
CREATE TYPE "public"."estado_cobro" AS ENUM('pendiente', 'pagado', 'vencido', 'cancelado', 'reembolsado', 'en_revision');--> statement-breakpoint
CREATE TYPE "public"."estado_pago" AS ENUM('vigente', 'cancelado');--> statement-breakpoint
CREATE TYPE "public"."forma_pago" AS ENUM('efectivo', 'transferencia', 'cheque', 'tarjeta', 'deposito', 'ruta_cobranza');--> statement-breakpoint
CREATE TYPE "public"."origen_pago" AS ENUM('caja', 'pasarela', 'migracion');--> statement-breakpoint
CREATE TYPE "public"."tipo_ajuste" AS ENUM('condonacion_recargo', 'descuento');--> statement-breakpoint
CREATE TYPE "public"."tipo_cobro" AS ENUM('apartado', 'enganche', 'cuota');--> statement-breakpoint
CREATE TYPE "public"."estado_devolucion" AS ENUM('pendiente', 'parcial', 'pagada', 'cancelada');--> statement-breakpoint
CREATE TYPE "public"."estado_parcialidad_devolucion" AS ENUM('pendiente', 'pagada', 'cancelada');--> statement-breakpoint
CREATE TYPE "public"."entidad_documento" AS ENUM('cliente', 'venta', 'traspaso', 'contrato');--> statement-breakpoint
CREATE TYPE "public"."estado_contrato" AS ENUM('borrador', 'generado', 'firmado', 'cancelado');--> statement-breakpoint
CREATE TYPE "public"."estado_documento" AS ENUM('activo', 'cancelado');--> statement-breakpoint
CREATE TYPE "public"."tipo_plantilla_contrato" AS ENUM('venta', 'convenio', 'traspaso');--> statement-breakpoint
CREATE TYPE "public"."estado_arco" AS ENUM('pendiente', 'en_proceso', 'atendida', 'rechazada');--> statement-breakpoint
CREATE TYPE "public"."origen_consentimiento" AS ENUM('invitacion', 'actualizacion_aviso', 'papel');--> statement-breakpoint
CREATE TYPE "public"."tipo_arco" AS ENUM('acceso', 'rectificacion', 'cancelacion', 'oposicion', 'revocacion');--> statement-breakpoint
CREATE TYPE "public"."severidad_incidencia" AS ENUM('advertencia', 'cuarentena');--> statement-breakpoint
CREATE TABLE "convenios" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "convenios_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"venta_id" bigint NOT NULL,
	"estado" "estado_convenio" DEFAULT 'vigente' NOT NULL,
	"fecha_inicio" date NOT NULL,
	"meses" integer NOT NULL,
	"deuda_cuotas_centavos" bigint NOT NULL,
	"recargo_original_centavos" bigint NOT NULL,
	"recargo_acordado_centavos" bigint NOT NULL,
	"monto_mensual_centavos" bigint NOT NULL,
	"fecha_fin_estimada" date NOT NULL,
	"motivo" text NOT NULL,
	"autorizado_por" text NOT NULL,
	"cancelado_motivo" text,
	"cancelado_por" text,
	"cancelado_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "convenios_meses_validos" CHECK ("convenios"."meses" BETWEEN 1 AND 60),
	CONSTRAINT "convenios_montos_validos" CHECK ("convenios"."deuda_cuotas_centavos" > 0 AND "convenios"."recargo_original_centavos" >= 0 AND "convenios"."recargo_acordado_centavos" >= 0 AND "convenios"."recargo_acordado_centavos" <= "convenios"."recargo_original_centavos" AND "convenios"."monto_mensual_centavos" > 0),
	CONSTRAINT "convenios_cancelacion_coherente" CHECK (("convenios"."estado" = 'cancelado') = ("convenios"."cancelado_at" IS NOT NULL) AND ("convenios"."estado" = 'cancelado') = ("convenios"."cancelado_motivo" IS NOT NULL))
);
--> statement-breakpoint
CREATE TABLE "ajustes" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "ajustes_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"venta_id" bigint NOT NULL,
	"cuota_id" bigint,
	"tipo" "tipo_ajuste" NOT NULL,
	"monto_centavos" bigint NOT NULL,
	"motivo" text NOT NULL,
	"autorizado_por" text NOT NULL,
	"convenio_id" bigint,
	"estado" "estado_ajuste" DEFAULT 'vigente' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ajustes_monto_positivo" CHECK ("ajustes"."monto_centavos" > 0)
);
--> statement-breakpoint
CREATE TABLE "aplicaciones_pago" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "aplicaciones_pago_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"pago_id" bigint NOT NULL,
	"cuota_id" bigint,
	"concepto" "concepto_aplicacion" NOT NULL,
	"monto_centavos" bigint NOT NULL,
	"cargo_extra_id" bigint,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "aplicaciones_monto_positivo" CHECK ("aplicaciones_pago"."monto_centavos" > 0)
);
--> statement-breakpoint
CREATE TABLE "cargos_extra" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "cargos_extra_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"lote_id" bigint NOT NULL,
	"venta_id" bigint,
	"concepto" text NOT NULL,
	"monto_centavos" bigint NOT NULL,
	"fecha_inicio" date NOT NULL,
	"fecha_fin" date,
	"estado" "estado_cargo_extra" DEFAULT 'activo' NOT NULL,
	"motivo_cancelacion" text,
	"cancelado_por" text,
	"cancelado_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text,
	CONSTRAINT "cargos_extra_monto_positivo" CHECK ("cargos_extra"."monto_centavos" > 0),
	CONSTRAINT "cargos_extra_fechas_validas" CHECK ("cargos_extra"."fecha_fin" IS NULL OR "cargos_extra"."fecha_fin" >= "cargos_extra"."fecha_inicio")
);
--> statement-breakpoint
CREATE TABLE "cobros" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "cobros_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"venta_id" bigint NOT NULL,
	"cliente_id" bigint NOT NULL,
	"tipo" "tipo_cobro" NOT NULL,
	"cuota_id" bigint,
	"monto_centavos" bigint NOT NULL,
	"desglose" jsonb NOT NULL,
	"estado" "estado_cobro" DEFAULT 'pendiente' NOT NULL,
	"revisar_reembolso" boolean DEFAULT false NOT NULL,
	"motivo_revision" text,
	"pasarela" text DEFAULT 'quentli' NOT NULL,
	"pasarela_objeto_id" text,
	"url_pago" text,
	"vence_at" timestamp with time zone,
	"pagado_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "cobros_monto_positivo" CHECK ("cobros"."monto_centavos" > 0)
);
--> statement-breakpoint
CREATE TABLE "cuentas_bancarias" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "cuentas_bancarias_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"nombre" text NOT NULL,
	"banco" text NOT NULL,
	"clabe" text NOT NULL,
	"numero_cuenta" text,
	"desarrollo_id" bigint,
	"activa" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "cuentas_bancarias_clabe_valida" CHECK ("cuentas_bancarias"."clabe" ~ '^[0-9]{18}$')
);
--> statement-breakpoint
CREATE TABLE "eventos_pasarela" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "eventos_pasarela_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"pasarela" text DEFAULT 'quentli' NOT NULL,
	"evento_id" text NOT NULL,
	"tipo" text NOT NULL,
	"payload" jsonb NOT NULL,
	"firma_valida" boolean NOT NULL,
	"recibido_at" timestamp with time zone DEFAULT now() NOT NULL,
	"procesado_at" timestamp with time zone,
	"intentos" integer DEFAULT 0 NOT NULL,
	"resultado" text,
	"error" text
);
--> statement-breakpoint
CREATE TABLE "pagos" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "pagos_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"venta_id" bigint NOT NULL,
	"cliente_id" bigint NOT NULL,
	"fecha_pago" date NOT NULL,
	"monto_centavos" bigint NOT NULL,
	"forma_pago" "forma_pago" NOT NULL,
	"origen" "origen_pago" NOT NULL,
	"cobro_id" bigint,
	"cuenta_bancaria_id" bigint,
	"referencia_externa" text,
	"cobrador_usuario_id" text,
	"notas" text,
	"estado" "estado_pago" DEFAULT 'vigente' NOT NULL,
	"cancelado_motivo" text,
	"cancelado_por" text,
	"cancelado_at" timestamp with time zone,
	"registrado_por" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "pagos_monto_positivo" CHECK ("pagos"."monto_centavos" > 0),
	CONSTRAINT "pagos_cancelacion_coherente" CHECK (("pagos"."estado" = 'cancelado') = ("pagos"."cancelado_at" IS NOT NULL) AND ("pagos"."estado" = 'cancelado') = ("pagos"."cancelado_motivo" IS NOT NULL))
);
--> statement-breakpoint
CREATE TABLE "devolucion_parcialidades" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "devolucion_parcialidades_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"devolucion_id" bigint NOT NULL,
	"numero" integer NOT NULL,
	"monto_centavos" bigint NOT NULL,
	"fecha_programada" date NOT NULL,
	"estado" "estado_parcialidad_devolucion" DEFAULT 'pendiente' NOT NULL,
	"pagada_at" timestamp with time zone,
	"pagada_por" text,
	"referencia" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "devolucion_parcialidades_monto_positivo" CHECK ("devolucion_parcialidades"."monto_centavos" > 0),
	CONSTRAINT "devolucion_parcialidades_pago_coherente" CHECK (("devolucion_parcialidades"."estado" = 'pagada') = ("devolucion_parcialidades"."pagada_at" IS NOT NULL))
);
--> statement-breakpoint
CREATE TABLE "devoluciones" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "devoluciones_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"venta_id" bigint NOT NULL,
	"monto_total_centavos" bigint NOT NULL,
	"regla_aplicada" text NOT NULL,
	"estado" "estado_devolucion" DEFAULT 'pendiente' NOT NULL,
	"motivo" text NOT NULL,
	"autorizado_por" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "devoluciones_monto_positivo" CHECK ("devoluciones"."monto_total_centavos" > 0)
);
--> statement-breakpoint
CREATE TABLE "traspasos" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "traspasos_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"venta_id" bigint NOT NULL,
	"cliente_anterior_id" bigint NOT NULL,
	"cliente_nuevo_id" bigint NOT NULL,
	"fecha" date NOT NULL,
	"notas" text NOT NULL,
	"registrado_por" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "traspasos_clientes_distintos" CHECK ("traspasos"."cliente_anterior_id" <> "traspasos"."cliente_nuevo_id")
);
--> statement-breakpoint
CREATE TABLE "contratos" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "contratos_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"venta_id" bigint NOT NULL,
	"plantilla_id" bigint NOT NULL,
	"plantilla_version" integer NOT NULL,
	"datos" jsonb NOT NULL,
	"pdf_storage_key" text,
	"estado" "estado_contrato" DEFAULT 'generado' NOT NULL,
	"firmado_documento_id" bigint,
	"firmado_at" timestamp with time zone,
	"generado_por" text,
	"cancelado_motivo" text,
	"cancelado_por" text,
	"cancelado_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "contratos_firmado_coherente" CHECK (("contratos"."estado" <> 'firmado') OR ("contratos"."firmado_documento_id" IS NOT NULL AND "contratos"."firmado_at" IS NOT NULL)),
	CONSTRAINT "contratos_cancelado_coherente" CHECK (("contratos"."estado" = 'cancelado') = ("contratos"."cancelado_at" IS NOT NULL) AND ("contratos"."estado" = 'cancelado') = ("contratos"."cancelado_motivo" IS NOT NULL))
);
--> statement-breakpoint
CREATE TABLE "documentos" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "documentos_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"entidad" "entidad_documento" NOT NULL,
	"entidad_id" bigint NOT NULL,
	"tipo" text NOT NULL,
	"storage_key" text NOT NULL,
	"nombre_original" text NOT NULL,
	"mime" text NOT NULL,
	"tamano_bytes" bigint NOT NULL,
	"sha256" text NOT NULL,
	"subido_por" text,
	"estado" "estado_documento" DEFAULT 'activo' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "documentos_tamano_positivo" CHECK ("documentos"."tamano_bytes" > 0)
);
--> statement-breakpoint
CREATE TABLE "plantillas_contrato" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "plantillas_contrato_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"nombre" text NOT NULL,
	"desarrollo_id" bigint,
	"tipo" "tipo_plantilla_contrato" DEFAULT 'venta' NOT NULL,
	"version" integer NOT NULL,
	"componente" text DEFAULT 'promesa_compraventa_v1' NOT NULL,
	"textos" jsonb NOT NULL,
	"activa" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text
);
--> statement-breakpoint
CREATE TABLE "consentimientos" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "consentimientos_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"cliente_id" bigint NOT NULL,
	"usuario_id" text,
	"aviso_version" text NOT NULL,
	"acepta_finalidades_secundarias" boolean NOT NULL,
	"origen" "origen_consentimiento" NOT NULL,
	"ip" "inet",
	"user_agent" text,
	"aceptado_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "invitaciones_portal" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "invitaciones_portal_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"cliente_id" bigint NOT NULL,
	"email" text NOT NULL,
	"token_hash" text NOT NULL,
	"expira_at" timestamp with time zone NOT NULL,
	"usada_at" timestamp with time zone,
	"revocada_at" timestamp with time zone,
	"creada_por" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "solicitudes_arco" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "solicitudes_arco_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"cliente_id" bigint NOT NULL,
	"tipo" "tipo_arco" NOT NULL,
	"descripcion" text NOT NULL,
	"recibida_at" timestamp with time zone DEFAULT now() NOT NULL,
	"vence_at" date NOT NULL,
	"estado" "estado_arco" DEFAULT 'pendiente' NOT NULL,
	"respuesta" text,
	"atendida_por" text,
	"atendida_at" timestamp with time zone,
	"created_by" text
);
--> statement-breakpoint
CREATE TABLE "migracion_ids" (
	"tabla" text NOT NULL,
	"id_viejo" text NOT NULL,
	"id_nuevo" bigint NOT NULL,
	"corrida_id" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "migracion_ids_tabla_id_viejo_pk" PRIMARY KEY("tabla","id_viejo")
);
--> statement-breakpoint
CREATE TABLE "migracion_incidencias" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "migracion_incidencias_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"corrida_id" text NOT NULL,
	"tabla" text NOT NULL,
	"id_viejo" text NOT NULL,
	"severidad" "severidad_incidencia" NOT NULL,
	"motivo" text NOT NULL,
	"detalle" jsonb NOT NULL,
	"resuelta" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
DROP INDEX "cuotas_numero_unico";--> statement-breakpoint
ALTER TABLE "clientes" ADD COLUMN "quentli_customer_id" text;--> statement-breakpoint
ALTER TABLE "clientes" ADD COLUMN "anonimizado_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "clientes" ADD COLUMN "anonimizado_motivo" text;--> statement-breakpoint
ALTER TABLE "cuotas" ADD COLUMN "convenio_id" bigint;--> statement-breakpoint
ALTER TABLE "convenios" ADD CONSTRAINT "convenios_venta_id_ventas_id_fk" FOREIGN KEY ("venta_id") REFERENCES "public"."ventas"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "convenios" ADD CONSTRAINT "convenios_autorizado_por_usuarios_id_fk" FOREIGN KEY ("autorizado_por") REFERENCES "public"."usuarios"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "convenios" ADD CONSTRAINT "convenios_cancelado_por_usuarios_id_fk" FOREIGN KEY ("cancelado_por") REFERENCES "public"."usuarios"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ajustes" ADD CONSTRAINT "ajustes_venta_id_ventas_id_fk" FOREIGN KEY ("venta_id") REFERENCES "public"."ventas"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ajustes" ADD CONSTRAINT "ajustes_cuota_id_cuotas_id_fk" FOREIGN KEY ("cuota_id") REFERENCES "public"."cuotas"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ajustes" ADD CONSTRAINT "ajustes_autorizado_por_usuarios_id_fk" FOREIGN KEY ("autorizado_por") REFERENCES "public"."usuarios"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ajustes" ADD CONSTRAINT "ajustes_convenio_id_convenios_id_fk" FOREIGN KEY ("convenio_id") REFERENCES "public"."convenios"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "aplicaciones_pago" ADD CONSTRAINT "aplicaciones_pago_pago_id_pagos_id_fk" FOREIGN KEY ("pago_id") REFERENCES "public"."pagos"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "aplicaciones_pago" ADD CONSTRAINT "aplicaciones_pago_cuota_id_cuotas_id_fk" FOREIGN KEY ("cuota_id") REFERENCES "public"."cuotas"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "aplicaciones_pago" ADD CONSTRAINT "aplicaciones_pago_cargo_extra_id_cargos_extra_id_fk" FOREIGN KEY ("cargo_extra_id") REFERENCES "public"."cargos_extra"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cargos_extra" ADD CONSTRAINT "cargos_extra_lote_id_lotes_id_fk" FOREIGN KEY ("lote_id") REFERENCES "public"."lotes"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cargos_extra" ADD CONSTRAINT "cargos_extra_venta_id_ventas_id_fk" FOREIGN KEY ("venta_id") REFERENCES "public"."ventas"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cargos_extra" ADD CONSTRAINT "cargos_extra_cancelado_por_usuarios_id_fk" FOREIGN KEY ("cancelado_por") REFERENCES "public"."usuarios"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cargos_extra" ADD CONSTRAINT "cargos_extra_created_by_usuarios_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."usuarios"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cobros" ADD CONSTRAINT "cobros_venta_id_ventas_id_fk" FOREIGN KEY ("venta_id") REFERENCES "public"."ventas"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cobros" ADD CONSTRAINT "cobros_cliente_id_clientes_id_fk" FOREIGN KEY ("cliente_id") REFERENCES "public"."clientes"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cobros" ADD CONSTRAINT "cobros_cuota_id_cuotas_id_fk" FOREIGN KEY ("cuota_id") REFERENCES "public"."cuotas"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cobros" ADD CONSTRAINT "cobros_created_by_usuarios_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."usuarios"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cuentas_bancarias" ADD CONSTRAINT "cuentas_bancarias_desarrollo_id_desarrollos_id_fk" FOREIGN KEY ("desarrollo_id") REFERENCES "public"."desarrollos"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cuentas_bancarias" ADD CONSTRAINT "cuentas_bancarias_created_by_usuarios_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."usuarios"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pagos" ADD CONSTRAINT "pagos_venta_id_ventas_id_fk" FOREIGN KEY ("venta_id") REFERENCES "public"."ventas"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pagos" ADD CONSTRAINT "pagos_cliente_id_clientes_id_fk" FOREIGN KEY ("cliente_id") REFERENCES "public"."clientes"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pagos" ADD CONSTRAINT "pagos_cobro_id_cobros_id_fk" FOREIGN KEY ("cobro_id") REFERENCES "public"."cobros"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pagos" ADD CONSTRAINT "pagos_cuenta_bancaria_id_cuentas_bancarias_id_fk" FOREIGN KEY ("cuenta_bancaria_id") REFERENCES "public"."cuentas_bancarias"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pagos" ADD CONSTRAINT "pagos_cobrador_usuario_id_usuarios_id_fk" FOREIGN KEY ("cobrador_usuario_id") REFERENCES "public"."usuarios"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pagos" ADD CONSTRAINT "pagos_cancelado_por_usuarios_id_fk" FOREIGN KEY ("cancelado_por") REFERENCES "public"."usuarios"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pagos" ADD CONSTRAINT "pagos_registrado_por_usuarios_id_fk" FOREIGN KEY ("registrado_por") REFERENCES "public"."usuarios"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "devolucion_parcialidades" ADD CONSTRAINT "devolucion_parcialidades_devolucion_id_devoluciones_id_fk" FOREIGN KEY ("devolucion_id") REFERENCES "public"."devoluciones"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "devolucion_parcialidades" ADD CONSTRAINT "devolucion_parcialidades_pagada_por_usuarios_id_fk" FOREIGN KEY ("pagada_por") REFERENCES "public"."usuarios"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "devoluciones" ADD CONSTRAINT "devoluciones_venta_id_ventas_id_fk" FOREIGN KEY ("venta_id") REFERENCES "public"."ventas"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "devoluciones" ADD CONSTRAINT "devoluciones_autorizado_por_usuarios_id_fk" FOREIGN KEY ("autorizado_por") REFERENCES "public"."usuarios"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "traspasos" ADD CONSTRAINT "traspasos_venta_id_ventas_id_fk" FOREIGN KEY ("venta_id") REFERENCES "public"."ventas"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "traspasos" ADD CONSTRAINT "traspasos_cliente_anterior_id_clientes_id_fk" FOREIGN KEY ("cliente_anterior_id") REFERENCES "public"."clientes"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "traspasos" ADD CONSTRAINT "traspasos_cliente_nuevo_id_clientes_id_fk" FOREIGN KEY ("cliente_nuevo_id") REFERENCES "public"."clientes"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "traspasos" ADD CONSTRAINT "traspasos_registrado_por_usuarios_id_fk" FOREIGN KEY ("registrado_por") REFERENCES "public"."usuarios"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "contratos" ADD CONSTRAINT "contratos_venta_id_ventas_id_fk" FOREIGN KEY ("venta_id") REFERENCES "public"."ventas"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "contratos" ADD CONSTRAINT "contratos_plantilla_id_plantillas_contrato_id_fk" FOREIGN KEY ("plantilla_id") REFERENCES "public"."plantillas_contrato"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "contratos" ADD CONSTRAINT "contratos_firmado_documento_id_documentos_id_fk" FOREIGN KEY ("firmado_documento_id") REFERENCES "public"."documentos"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "contratos" ADD CONSTRAINT "contratos_generado_por_usuarios_id_fk" FOREIGN KEY ("generado_por") REFERENCES "public"."usuarios"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "contratos" ADD CONSTRAINT "contratos_cancelado_por_usuarios_id_fk" FOREIGN KEY ("cancelado_por") REFERENCES "public"."usuarios"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "documentos" ADD CONSTRAINT "documentos_subido_por_usuarios_id_fk" FOREIGN KEY ("subido_por") REFERENCES "public"."usuarios"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "plantillas_contrato" ADD CONSTRAINT "plantillas_contrato_desarrollo_id_desarrollos_id_fk" FOREIGN KEY ("desarrollo_id") REFERENCES "public"."desarrollos"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "plantillas_contrato" ADD CONSTRAINT "plantillas_contrato_created_by_usuarios_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."usuarios"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "consentimientos" ADD CONSTRAINT "consentimientos_cliente_id_clientes_id_fk" FOREIGN KEY ("cliente_id") REFERENCES "public"."clientes"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "consentimientos" ADD CONSTRAINT "consentimientos_usuario_id_usuarios_id_fk" FOREIGN KEY ("usuario_id") REFERENCES "public"."usuarios"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invitaciones_portal" ADD CONSTRAINT "invitaciones_portal_cliente_id_clientes_id_fk" FOREIGN KEY ("cliente_id") REFERENCES "public"."clientes"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invitaciones_portal" ADD CONSTRAINT "invitaciones_portal_creada_por_usuarios_id_fk" FOREIGN KEY ("creada_por") REFERENCES "public"."usuarios"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "solicitudes_arco" ADD CONSTRAINT "solicitudes_arco_cliente_id_clientes_id_fk" FOREIGN KEY ("cliente_id") REFERENCES "public"."clientes"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "solicitudes_arco" ADD CONSTRAINT "solicitudes_arco_atendida_por_usuarios_id_fk" FOREIGN KEY ("atendida_por") REFERENCES "public"."usuarios"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "solicitudes_arco" ADD CONSTRAINT "solicitudes_arco_created_by_usuarios_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."usuarios"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "convenios_venta_idx" ON "convenios" USING btree ("venta_id");--> statement-breakpoint
CREATE INDEX "convenios_estado_idx" ON "convenios" USING btree ("estado");--> statement-breakpoint
CREATE INDEX "ajustes_venta_idx" ON "ajustes" USING btree ("venta_id");--> statement-breakpoint
CREATE INDEX "ajustes_cuota_idx" ON "ajustes" USING btree ("cuota_id");--> statement-breakpoint
CREATE INDEX "aplicaciones_pago_idx" ON "aplicaciones_pago" USING btree ("pago_id");--> statement-breakpoint
CREATE INDEX "aplicaciones_cuota_idx" ON "aplicaciones_pago" USING btree ("cuota_id");--> statement-breakpoint
CREATE INDEX "cargos_extra_lote_idx" ON "cargos_extra" USING btree ("lote_id");--> statement-breakpoint
CREATE INDEX "cargos_extra_venta_idx" ON "cargos_extra" USING btree ("venta_id");--> statement-breakpoint
CREATE UNIQUE INDEX "cobros_objeto_unico" ON "cobros" USING btree ("pasarela","pasarela_objeto_id") WHERE "cobros"."pasarela_objeto_id" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "cobros_venta_idx" ON "cobros" USING btree ("venta_id");--> statement-breakpoint
CREATE INDEX "cobros_cuota_idx" ON "cobros" USING btree ("cuota_id");--> statement-breakpoint
CREATE INDEX "cobros_cliente_idx" ON "cobros" USING btree ("cliente_id");--> statement-breakpoint
CREATE INDEX "cobros_estado_idx" ON "cobros" USING btree ("estado");--> statement-breakpoint
CREATE UNIQUE INDEX "cuentas_bancarias_clabe_unica" ON "cuentas_bancarias" USING btree ("clabe");--> statement-breakpoint
CREATE INDEX "cuentas_bancarias_desarrollo_idx" ON "cuentas_bancarias" USING btree ("desarrollo_id");--> statement-breakpoint
CREATE UNIQUE INDEX "eventos_unicos" ON "eventos_pasarela" USING btree ("pasarela","evento_id");--> statement-breakpoint
CREATE INDEX "eventos_pendientes_idx" ON "eventos_pasarela" USING btree ("procesado_at");--> statement-breakpoint
CREATE UNIQUE INDEX "pagos_un_cobro" ON "pagos" USING btree ("cobro_id") WHERE "pagos"."cobro_id" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "pagos_venta_idx" ON "pagos" USING btree ("venta_id");--> statement-breakpoint
CREATE INDEX "pagos_cliente_idx" ON "pagos" USING btree ("cliente_id");--> statement-breakpoint
CREATE INDEX "pagos_fecha_idx" ON "pagos" USING btree ("fecha_pago");--> statement-breakpoint
CREATE UNIQUE INDEX "devolucion_parcialidades_numero_unico" ON "devolucion_parcialidades" USING btree ("devolucion_id","numero");--> statement-breakpoint
CREATE INDEX "devolucion_parcialidades_dev_idx" ON "devolucion_parcialidades" USING btree ("devolucion_id");--> statement-breakpoint
CREATE UNIQUE INDEX "devoluciones_venta_unica" ON "devoluciones" USING btree ("venta_id");--> statement-breakpoint
CREATE INDEX "traspasos_venta_idx" ON "traspasos" USING btree ("venta_id");--> statement-breakpoint
CREATE INDEX "contratos_venta_idx" ON "contratos" USING btree ("venta_id");--> statement-breakpoint
CREATE UNIQUE INDEX "documentos_storage_key_unico" ON "documentos" USING btree ("storage_key");--> statement-breakpoint
CREATE INDEX "documentos_entidad_idx" ON "documentos" USING btree ("entidad","entidad_id");--> statement-breakpoint
CREATE UNIQUE INDEX "plantillas_contrato_nombre_version_unico" ON "plantillas_contrato" USING btree ("nombre","version");--> statement-breakpoint
CREATE INDEX "consentimientos_cliente_idx" ON "consentimientos" USING btree ("cliente_id","aceptado_at");--> statement-breakpoint
CREATE UNIQUE INDEX "invitaciones_portal_token_unico" ON "invitaciones_portal" USING btree ("token_hash");--> statement-breakpoint
CREATE INDEX "invitaciones_portal_cliente_idx" ON "invitaciones_portal" USING btree ("cliente_id");--> statement-breakpoint
CREATE INDEX "solicitudes_arco_cliente_idx" ON "solicitudes_arco" USING btree ("cliente_id");--> statement-breakpoint
CREATE INDEX "solicitudes_arco_estado_idx" ON "solicitudes_arco" USING btree ("estado");--> statement-breakpoint
CREATE INDEX "migracion_ids_nuevo_idx" ON "migracion_ids" USING btree ("tabla","id_nuevo");--> statement-breakpoint
CREATE INDEX "migracion_incidencias_corrida_idx" ON "migracion_incidencias" USING btree ("corrida_id");--> statement-breakpoint
CREATE INDEX "migracion_incidencias_tabla_idx" ON "migracion_incidencias" USING btree ("tabla","severidad");--> statement-breakpoint
ALTER TABLE "cuotas" ADD CONSTRAINT "cuotas_convenio_id_convenios_id_fk" FOREIGN KEY ("convenio_id") REFERENCES "public"."convenios"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "cuotas_convenio_numero_unico" ON "cuotas" USING btree ("convenio_id","numero") WHERE "cuotas"."convenio_id" IS NOT NULL AND "cuotas"."estado" = 'vigente';--> statement-breakpoint
CREATE INDEX "cuotas_convenio_idx" ON "cuotas" USING btree ("convenio_id");--> statement-breakpoint
CREATE UNIQUE INDEX "cuotas_numero_unico" ON "cuotas" USING btree ("venta_id","tipo","numero") WHERE "cuotas"."estado" = 'vigente' AND "cuotas"."convenio_id" IS NULL;