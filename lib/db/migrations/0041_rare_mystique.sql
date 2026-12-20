CREATE TABLE "case_status_changes" (
	"id" serial PRIMARY KEY NOT NULL,
	"case_name" text NOT NULL,
	"status" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
