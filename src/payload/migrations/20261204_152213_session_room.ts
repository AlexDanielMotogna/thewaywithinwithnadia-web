import { MigrateUpArgs, MigrateDownArgs, sql } from "@payloadcms/db-postgres";

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TABLE "bookings_rels" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"order" integer,
  	"parent_id" integer NOT NULL,
  	"path" varchar NOT NULL,
  	"tracks_id" integer
  );
  
  CREATE TABLE "tracks" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"title" varchar NOT NULL,
  	"artist" varchar,
  	"source" varchar,
  	"_objectkey" varchar,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"url" varchar,
  	"thumbnail_u_r_l" varchar,
  	"filename" varchar,
  	"mime_type" varchar,
  	"filesize" numeric,
  	"width" numeric,
  	"height" numeric,
  	"focal_x" numeric,
  	"focal_y" numeric
  );
  
  CREATE TABLE "session_room_settings" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"updated_at" timestamp(3) with time zone,
  	"created_at" timestamp(3) with time zone
  );
  
  CREATE TABLE "session_room_settings_locales" (
  	"welcome" varchar,
  	"id" serial PRIMARY KEY NOT NULL,
  	"_locale" "_locales" NOT NULL,
  	"_parent_id" integer NOT NULL
  );
  
  CREATE TABLE "session_room_settings_rels" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"order" integer,
  	"parent_id" integer NOT NULL,
  	"path" varchar NOT NULL,
  	"tracks_id" integer
  );
  
  ALTER TABLE "bookings" ADD COLUMN "room_notes" varchar;
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "tracks_id" integer;
  ALTER TABLE "bookings_rels" ADD CONSTRAINT "bookings_rels_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."bookings"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "bookings_rels" ADD CONSTRAINT "bookings_rels_tracks_fk" FOREIGN KEY ("tracks_id") REFERENCES "public"."tracks"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "session_room_settings_locales" ADD CONSTRAINT "session_room_settings_locales_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."session_room_settings"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "session_room_settings_rels" ADD CONSTRAINT "session_room_settings_rels_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."session_room_settings"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "session_room_settings_rels" ADD CONSTRAINT "session_room_settings_rels_tracks_fk" FOREIGN KEY ("tracks_id") REFERENCES "public"."tracks"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "bookings_rels_order_idx" ON "bookings_rels" USING btree ("order");
  CREATE INDEX "bookings_rels_parent_idx" ON "bookings_rels" USING btree ("parent_id");
  CREATE INDEX "bookings_rels_path_idx" ON "bookings_rels" USING btree ("path");
  CREATE INDEX "bookings_rels_tracks_id_idx" ON "bookings_rels" USING btree ("tracks_id");
  CREATE INDEX "tracks_updated_at_idx" ON "tracks" USING btree ("updated_at");
  CREATE INDEX "tracks_created_at_idx" ON "tracks" USING btree ("created_at");
  CREATE UNIQUE INDEX "tracks_filename_idx" ON "tracks" USING btree ("filename");
  CREATE UNIQUE INDEX "session_room_settings_locales_locale_parent_id_unique" ON "session_room_settings_locales" USING btree ("_locale","_parent_id");
  CREATE INDEX "session_room_settings_locales_parent_id_idx" ON "session_room_settings_locales" USING btree ("_parent_id");
  CREATE INDEX "session_room_settings_rels_order_idx" ON "session_room_settings_rels" USING btree ("order");
  CREATE INDEX "session_room_settings_rels_parent_idx" ON "session_room_settings_rels" USING btree ("parent_id");
  CREATE INDEX "session_room_settings_rels_path_idx" ON "session_room_settings_rels" USING btree ("path");
  CREATE INDEX "session_room_settings_rels_tracks_id_idx" ON "session_room_settings_rels" USING btree ("tracks_id");
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_tracks_fk" FOREIGN KEY ("tracks_id") REFERENCES "public"."tracks"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "payload_locked_documents_rels_tracks_id_idx" ON "payload_locked_documents_rels" USING btree ("tracks_id");`);
}

export async function down({
  db,
  payload,
  req,
}: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "bookings_rels" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "tracks" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "session_room_settings" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "session_room_settings_locales" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "session_room_settings_rels" DISABLE ROW LEVEL SECURITY;
  DROP TABLE "bookings_rels" CASCADE;
  DROP TABLE "tracks" CASCADE;
  DROP TABLE "session_room_settings" CASCADE;
  DROP TABLE "session_room_settings_locales" CASCADE;
  DROP TABLE "session_room_settings_rels" CASCADE;
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_tracks_fk";
  
  DROP INDEX "payload_locked_documents_rels_tracks_id_idx";
  ALTER TABLE "bookings" DROP COLUMN "room_notes";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "tracks_id";`);
}
