CREATE TABLE "insight_view_verdicts" (
	"id" serial PRIMARY KEY NOT NULL,
	"face_id" text NOT NULL,
	"proposal_id" text NOT NULL,
	"verdict" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
