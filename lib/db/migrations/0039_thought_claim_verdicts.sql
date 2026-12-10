CREATE TABLE "thought_claim_verdicts" (
	"id" serial PRIMARY KEY NOT NULL,
	"claim_id" text NOT NULL,
	"verdict" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
