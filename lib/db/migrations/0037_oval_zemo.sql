CREATE TABLE "repo_tree_overrides" (
	"repo_name" text PRIMARY KEY NOT NULL,
	"domain" text NOT NULL,
	"sub" text NOT NULL,
	"confirmed" boolean DEFAULT true NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
