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
ALTER TABLE "happiness_index_history" ADD COLUMN "relation_core" jsonb;--> statement-breakpoint
CREATE INDEX "play_works_date_idx" ON "play_works" USING btree ("date");