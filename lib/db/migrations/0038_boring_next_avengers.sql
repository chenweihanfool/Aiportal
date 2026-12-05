CREATE TABLE "repo_tree_ai" (
	"repo_name" text PRIMARY KEY NOT NULL,
	"domain" text,
	"sub" text,
	"why" text DEFAULT '' NOT NULL,
	"unsure" boolean DEFAULT true NOT NULL,
	"model" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
