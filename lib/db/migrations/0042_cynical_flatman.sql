CREATE TABLE "relation_near" (
	"id" serial PRIMARY KEY NOT NULL,
	"date" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "relation_near_date_unique" UNIQUE("date")
);
