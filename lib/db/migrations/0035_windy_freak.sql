CREATE TABLE "insight_principle_notes" (
	"id" serial PRIMARY KEY NOT NULL,
	"principle_id" text NOT NULL,
	"text" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
