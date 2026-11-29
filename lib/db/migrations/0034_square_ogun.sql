CREATE TABLE "play_works" (
	"id" serial PRIMARY KEY NOT NULL,
	"date" text NOT NULL,
	"title" text NOT NULL,
	"kind" text NOT NULL,
	"stars" smallint NOT NULL,
	"note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "play_wishes" (
	"id" serial PRIMARY KEY NOT NULL,
	"title" text NOT NULL,
	"kind" text NOT NULL,
	"release_date" text,
	"done_work_id" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "relation_contacts" (
	"id" serial PRIMARY KEY NOT NULL,
	"date" text NOT NULL,
	"name" text NOT NULL,
	"type" text NOT NULL,
	"quality" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "relation_marks" (
	"name" text PRIMARY KEY NOT NULL,
	"pinned" boolean DEFAULT false NOT NULL,
	"daily" boolean DEFAULT false NOT NULL,
	"removed" boolean DEFAULT false NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "portal_settings" (
	"key" text PRIMARY KEY NOT NULL,
	"value" jsonb NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "happiness_index_history" ADD COLUMN "relation_core" jsonb;--> statement-breakpoint
ALTER TABLE "happiness_index_history" ADD COLUMN "formula" text;--> statement-breakpoint
ALTER TABLE "happiness_index_history" ADD COLUMN "v4_score" smallint;--> statement-breakpoint
ALTER TABLE "happiness_index_history" ADD COLUMN "v4_dims" jsonb;--> statement-breakpoint
CREATE INDEX "play_works_date_idx" ON "play_works" USING btree ("date");--> statement-breakpoint
CREATE INDEX "relation_contacts_date_idx" ON "relation_contacts" USING btree ("date");