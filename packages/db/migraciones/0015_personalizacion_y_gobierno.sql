CREATE TYPE "public"."entidad_medio_publico" AS ENUM('desarrollo', 'sitio', 'noticia', 'banner', 'etapa', 'tipologia');--> statement-breakpoint
CREATE TYPE "public"."estado_medio_publico" AS ENUM('activo', 'archivado');--> statement-breakpoint
CREATE TYPE "public"."estado_noticia_portal" AS ENUM('borrador', 'publicada', 'archivada');--> statement-breakpoint
CREATE TYPE "public"."rol_medio_publico" AS ENUM('hero', 'galeria', 'amenidad', 'portada', 'logo');--> statement-breakpoint
CREATE TYPE "public"."tipo_bloque_portal" AS ENUM('banner', 'faq', 'etapa_consolidada', 'tipologia', 'hero_slide');--> statement-breakpoint
ALTER TYPE "public"."estado_desarrollo" ADD VALUE 'borrador' BEFORE 'activo';--> statement-breakpoint
CREATE TABLE "avisos_privacidad" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "avisos_privacidad_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"version" text NOT NULL,
	"responsable" text NOT NULL,
	"domicilio" text NOT NULL,
	"correo_arco" text NOT NULL,
	"finalidades_primarias" jsonb NOT NULL,
	"finalidades_secundarias" jsonb NOT NULL,
	"transferencias" jsonb NOT NULL,
	"vigente" boolean DEFAULT true NOT NULL,
	"publicado_por" text,
	"publicado_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "bloques_portal" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "bloques_portal_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"tipo" "tipo_bloque_portal" NOT NULL,
	"clave" text NOT NULL,
	"orden" integer DEFAULT 0 NOT NULL,
	"activo" boolean DEFAULT true NOT NULL,
	"datos" jsonb NOT NULL,
	"medio_id" bigint,
	"created_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "bloques_portal_orden_no_negativo" CHECK ("bloques_portal"."orden" >= 0)
);
--> statement-breakpoint
CREATE TABLE "configuracion_sistema" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "configuracion_sistema_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"clave" text NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"datos" jsonb NOT NULL,
	"motivo_ultimo_cambio" text,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_by" text,
	CONSTRAINT "configuracion_sistema_version_positiva" CHECK ("configuracion_sistema"."version" >= 1)
);
--> statement-breakpoint
CREATE TABLE "medios_publicos" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "medios_publicos_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"entidad" "entidad_medio_publico" NOT NULL,
	"entidad_id" bigint,
	"rol" "rol_medio_publico" DEFAULT 'galeria' NOT NULL,
	"orden" integer DEFAULT 0 NOT NULL,
	"titulo" text,
	"subtitulo" text,
	"alt_text" text NOT NULL,
	"storage_key" text NOT NULL,
	"nombre_original" text NOT NULL,
	"mime" text NOT NULL,
	"tamano_bytes" bigint NOT NULL,
	"sha256" text NOT NULL,
	"estado" "estado_medio_publico" DEFAULT 'activo' NOT NULL,
	"subido_por" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "medios_publicos_tamano_positivo" CHECK ("medios_publicos"."tamano_bytes" > 0),
	CONSTRAINT "medios_publicos_orden_no_negativo" CHECK ("medios_publicos"."orden" >= 0)
);
--> statement-breakpoint
CREATE TABLE "noticias_portal" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "noticias_portal_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"slug" text NOT NULL,
	"categoria" text NOT NULL,
	"medio" text NOT NULL,
	"fecha_publicacion" date NOT NULL,
	"titulo" text NOT NULL,
	"resumen" text NOT NULL,
	"contenido" jsonb NOT NULL,
	"medio_id" bigint,
	"imagen_fallback" text,
	"estado" "estado_noticia_portal" DEFAULT 'borrador' NOT NULL,
	"destacada" boolean DEFAULT false NOT NULL,
	"created_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "desarrollos" ADD COLUMN "orden_catalogo" integer DEFAULT 100 NOT NULL;--> statement-breakpoint
ALTER TABLE "desarrollos" ADD COLUMN "destacado" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "desarrollos" ADD COLUMN "editorial" jsonb;--> statement-breakpoint
ALTER TABLE "desarrollos" ADD COLUMN "simulador_config" jsonb;--> statement-breakpoint
ALTER TABLE "desarrollos" ADD COLUMN "politica_override" jsonb;--> statement-breakpoint
ALTER TABLE "ventas" ADD COLUMN "politica_snapshot" jsonb;--> statement-breakpoint
ALTER TABLE "avisos_privacidad" ADD CONSTRAINT "avisos_privacidad_publicado_por_usuarios_id_fk" FOREIGN KEY ("publicado_por") REFERENCES "public"."usuarios"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bloques_portal" ADD CONSTRAINT "bloques_portal_medio_id_medios_publicos_id_fk" FOREIGN KEY ("medio_id") REFERENCES "public"."medios_publicos"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bloques_portal" ADD CONSTRAINT "bloques_portal_created_by_usuarios_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."usuarios"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "configuracion_sistema" ADD CONSTRAINT "configuracion_sistema_updated_by_usuarios_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."usuarios"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "medios_publicos" ADD CONSTRAINT "medios_publicos_subido_por_usuarios_id_fk" FOREIGN KEY ("subido_por") REFERENCES "public"."usuarios"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "noticias_portal" ADD CONSTRAINT "noticias_portal_medio_id_medios_publicos_id_fk" FOREIGN KEY ("medio_id") REFERENCES "public"."medios_publicos"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "noticias_portal" ADD CONSTRAINT "noticias_portal_created_by_usuarios_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."usuarios"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "avisos_privacidad_version_unica" ON "avisos_privacidad" USING btree ("version");--> statement-breakpoint
CREATE UNIQUE INDEX "avisos_privacidad_un_vigente" ON "avisos_privacidad" USING btree ("vigente") WHERE "avisos_privacidad"."vigente" = true;--> statement-breakpoint
CREATE UNIQUE INDEX "bloques_portal_tipo_clave_unico" ON "bloques_portal" USING btree ("tipo","clave");--> statement-breakpoint
CREATE INDEX "bloques_portal_tipo_activo_orden_idx" ON "bloques_portal" USING btree ("tipo","activo","orden");--> statement-breakpoint
CREATE UNIQUE INDEX "configuracion_sistema_clave_unica" ON "configuracion_sistema" USING btree ("clave");--> statement-breakpoint
CREATE UNIQUE INDEX "medios_publicos_storage_key_unico" ON "medios_publicos" USING btree ("storage_key");--> statement-breakpoint
CREATE INDEX "medios_publicos_entidad_idx" ON "medios_publicos" USING btree ("entidad","entidad_id","estado","orden");--> statement-breakpoint
CREATE UNIQUE INDEX "noticias_portal_slug_unico" ON "noticias_portal" USING btree ("slug");--> statement-breakpoint
CREATE INDEX "noticias_portal_estado_fecha_idx" ON "noticias_portal" USING btree ("estado","fecha_publicacion");--> statement-breakpoint
CREATE OR REPLACE FUNCTION avisos_privacidad_texto_inmutable_fn() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.version IS DISTINCT FROM OLD.version
    OR NEW.responsable IS DISTINCT FROM OLD.responsable
    OR NEW.domicilio IS DISTINCT FROM OLD.domicilio
    OR NEW.correo_arco IS DISTINCT FROM OLD.correo_arco
    OR NEW.finalidades_primarias IS DISTINCT FROM OLD.finalidades_primarias
    OR NEW.finalidades_secundarias IS DISTINCT FROM OLD.finalidades_secundarias
    OR NEW.transferencias IS DISTINCT FROM OLD.transferencias
    OR NEW.publicado_por IS DISTINCT FROM OLD.publicado_por
    OR NEW.publicado_at IS DISTINCT FROM OLD.publicado_at
  THEN
    RAISE EXCEPTION 'Un aviso de privacidad publicado es inmutable: publica una nueva versión en lugar de editar %', OLD.version;
  END IF;
  RETURN NEW;
END;
$$;--> statement-breakpoint
CREATE TRIGGER avisos_privacidad_texto_inmutable BEFORE UPDATE ON avisos_privacidad
  FOR EACH ROW EXECUTE FUNCTION avisos_privacidad_texto_inmutable_fn();--> statement-breakpoint
CREATE TRIGGER avisos_privacidad_sin_borrado BEFORE DELETE ON avisos_privacidad
  FOR EACH ROW EXECUTE FUNCTION sin_borrado();--> statement-breakpoint
CREATE TRIGGER medios_publicos_sin_borrado BEFORE DELETE ON medios_publicos
  FOR EACH ROW EXECUTE FUNCTION sin_borrado();--> statement-breakpoint
CREATE TRIGGER configuracion_sistema_sin_borrado BEFORE DELETE ON configuracion_sistema
  FOR EACH ROW EXECUTE FUNCTION sin_borrado();--> statement-breakpoint
CREATE TRIGGER medios_publicos_auditar AFTER INSERT OR UPDATE OR DELETE ON medios_publicos
  FOR EACH ROW EXECUTE FUNCTION auditar();--> statement-breakpoint
CREATE TRIGGER configuracion_sistema_auditar AFTER INSERT OR UPDATE OR DELETE ON configuracion_sistema
  FOR EACH ROW EXECUTE FUNCTION auditar();--> statement-breakpoint
CREATE TRIGGER noticias_portal_auditar AFTER INSERT OR UPDATE OR DELETE ON noticias_portal
  FOR EACH ROW EXECUTE FUNCTION auditar();--> statement-breakpoint
CREATE TRIGGER bloques_portal_auditar AFTER INSERT OR UPDATE OR DELETE ON bloques_portal
  FOR EACH ROW EXECUTE FUNCTION auditar();--> statement-breakpoint
CREATE TRIGGER avisos_privacidad_auditar AFTER INSERT OR UPDATE OR DELETE ON avisos_privacidad
  FOR EACH ROW EXECUTE FUNCTION auditar();
