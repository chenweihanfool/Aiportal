CREATE TABLE "push_receipt" (
	"feed" text PRIMARY KEY NOT NULL,
	"digest" text NOT NULL,
	"build" text NOT NULL,
	"checked_at" timestamp with time zone NOT NULL,
	"sent_at" timestamp with time zone NOT NULL,
	"changed_at" timestamp with time zone NOT NULL
);
