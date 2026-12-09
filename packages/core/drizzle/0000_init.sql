CREATE TABLE "attachments" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "attachments_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"attempt_id" bigint NOT NULL,
	"name" text NOT NULL,
	"content_type" text NOT NULL,
	"storage_key" text NOT NULL,
	"size_bytes" integer
);
--> statement-breakpoint
CREATE TABLE "issues" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "issues_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"tracker_type" text NOT NULL,
	"external_id" text NOT NULL,
	"project_slug" text,
	"title" text,
	"raw_status" text,
	"status_category" text DEFAULT 'todo' NOT NULL,
	"priority" text,
	"url" text NOT NULL,
	"is_bug" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone,
	"resolved_at" timestamp with time zone,
	"synced_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "issues_tracker_ck" CHECK (tracker_type IN ('github', 'gitlab', 'jira', 'linear', 'azure-boards', 'trello', 'asana', 'clickup', 'youtrack', 'shortcut', 'redmine', 'mantis', 'gitea', 'monday', 'notion', 'zendesk', 'internal', 'none')),
	CONSTRAINT "issues_status_ck" CHECK (status_category IN ('todo', 'in_progress', 'done'))
);
--> statement-breakpoint
CREATE TABLE "projects" (
	"slug" text PRIMARY KEY NOT NULL,
	"label" text NOT NULL,
	"repo" text,
	"archived_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "quality_snapshots" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "quality_snapshots_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"project_slug" text NOT NULL,
	"report_type" text NOT NULL,
	"measured_at" timestamp with time zone NOT NULL,
	"branch" text,
	"commit_sha" text,
	"errors" integer,
	"warnings" integer,
	"coverage_pct" numeric(5, 2),
	"vuln_critical" integer,
	"vuln_high" integer,
	"vuln_moderate" integer,
	"vuln_low" integer,
	"details" jsonb,
	CONSTRAINT "quality_snapshots_type_ck" CHECK (report_type IN ('coverage', 'lint', 'audit', 'typecheck')),
	CONSTRAINT "quality_snapshots_coverage_ck" CHECK (coverage_pct IS NULL OR coverage_pct BETWEEN 0 AND 100)
);
--> statement-breakpoint
CREATE TABLE "sync_state" (
	"source" text PRIMARY KEY NOT NULL,
	"cursor" text,
	"last_synced_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "test_attempts" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "test_attempts_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"result_id" bigint NOT NULL,
	"attempt" integer NOT NULL,
	"status" text NOT NULL,
	"duration_ms" integer DEFAULT 0 NOT NULL,
	"error_message" text,
	"error_stack" text,
	CONSTRAINT "test_attempts_status_ck" CHECK (status IN ('passed', 'failed', 'flaky', 'skipped', 'timed_out', 'interrupted'))
);
--> statement-breakpoint
CREATE TABLE "test_cases" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "test_cases_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"project_slug" text NOT NULL,
	"file" text NOT NULL,
	"title" text NOT NULL,
	"suite" text,
	"category" text,
	"first_seen_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_seen_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "test_issue_links" (
	"test_case_id" bigint NOT NULL,
	"issue_id" bigint NOT NULL,
	"kind" text DEFAULT 'bug' NOT NULL,
	"source" text DEFAULT 'tag' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "test_issue_links_test_case_id_issue_id_pk" PRIMARY KEY("test_case_id","issue_id"),
	CONSTRAINT "test_issue_links_kind_ck" CHECK (kind IN ('bug', 'story', 'epic')),
	CONSTRAINT "test_issue_links_source_ck" CHECK (source IN ('tag', 'manual'))
);
--> statement-breakpoint
CREATE TABLE "test_results" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "test_results_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"run_id" bigint NOT NULL,
	"test_case_id" bigint NOT NULL,
	"browser_project" text DEFAULT '' NOT NULL,
	"status" text NOT NULL,
	"duration_ms" integer DEFAULT 0 NOT NULL,
	"retries" integer DEFAULT 0 NOT NULL,
	"tags" text[] DEFAULT '{}'::text[] NOT NULL,
	CONSTRAINT "test_results_status_ck" CHECK (status IN ('passed', 'failed', 'flaky', 'skipped', 'timed_out', 'interrupted'))
);
--> statement-breakpoint
CREATE TABLE "test_runs" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "test_runs_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"project_slug" text NOT NULL,
	"provider" text NOT NULL,
	"external_run_id" text NOT NULL,
	"run_url" text,
	"branch" text,
	"commit_sha" text,
	"environment" text,
	"source" text DEFAULT 'ci' NOT NULL,
	"started_at" timestamp with time zone NOT NULL,
	"duration_ms" integer DEFAULT 0 NOT NULL,
	"total" integer DEFAULT 0 NOT NULL,
	"passed" integer DEFAULT 0 NOT NULL,
	"failed" integer DEFAULT 0 NOT NULL,
	"flaky" integer DEFAULT 0 NOT NULL,
	"skipped" integer DEFAULT 0 NOT NULL,
	"ingested_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "test_runs_source_ck" CHECK (source IN ('ci', 'local', 'schedule')),
	CONSTRAINT "test_runs_provider_ck" CHECK (length(provider) > 0)
);
--> statement-breakpoint
CREATE TABLE "test_steps" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "test_steps_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"attempt_id" bigint NOT NULL,
	"position" integer NOT NULL,
	"depth" integer DEFAULT 0 NOT NULL,
	"title" text NOT NULL,
	"duration_ms" integer DEFAULT 0 NOT NULL,
	"error" text
);
--> statement-breakpoint
ALTER TABLE "attachments" ADD CONSTRAINT "attachments_attempt_id_test_attempts_id_fk" FOREIGN KEY ("attempt_id") REFERENCES "public"."test_attempts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "issues" ADD CONSTRAINT "issues_project_slug_projects_slug_fk" FOREIGN KEY ("project_slug") REFERENCES "public"."projects"("slug") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "quality_snapshots" ADD CONSTRAINT "quality_snapshots_project_slug_projects_slug_fk" FOREIGN KEY ("project_slug") REFERENCES "public"."projects"("slug") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "test_attempts" ADD CONSTRAINT "test_attempts_result_id_test_results_id_fk" FOREIGN KEY ("result_id") REFERENCES "public"."test_results"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "test_cases" ADD CONSTRAINT "test_cases_project_slug_projects_slug_fk" FOREIGN KEY ("project_slug") REFERENCES "public"."projects"("slug") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "test_issue_links" ADD CONSTRAINT "test_issue_links_test_case_id_test_cases_id_fk" FOREIGN KEY ("test_case_id") REFERENCES "public"."test_cases"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "test_issue_links" ADD CONSTRAINT "test_issue_links_issue_id_issues_id_fk" FOREIGN KEY ("issue_id") REFERENCES "public"."issues"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "test_results" ADD CONSTRAINT "test_results_run_id_test_runs_id_fk" FOREIGN KEY ("run_id") REFERENCES "public"."test_runs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "test_results" ADD CONSTRAINT "test_results_test_case_id_test_cases_id_fk" FOREIGN KEY ("test_case_id") REFERENCES "public"."test_cases"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "test_runs" ADD CONSTRAINT "test_runs_project_slug_projects_slug_fk" FOREIGN KEY ("project_slug") REFERENCES "public"."projects"("slug") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "test_steps" ADD CONSTRAINT "test_steps_attempt_id_test_attempts_id_fk" FOREIGN KEY ("attempt_id") REFERENCES "public"."test_attempts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "attachments_attempt_idx" ON "attachments" USING btree ("attempt_id");--> statement-breakpoint
CREATE UNIQUE INDEX "issues_external_uq" ON "issues" USING btree ("tracker_type","external_id");--> statement-breakpoint
CREATE INDEX "issues_project_status_idx" ON "issues" USING btree ("project_slug","status_category");--> statement-breakpoint
CREATE UNIQUE INDEX "quality_snapshots_point_uq" ON "quality_snapshots" USING btree ("project_slug","report_type","measured_at");--> statement-breakpoint
CREATE UNIQUE INDEX "test_attempts_result_attempt_uq" ON "test_attempts" USING btree ("result_id","attempt");--> statement-breakpoint
CREATE UNIQUE INDEX "test_cases_identity_uq" ON "test_cases" USING btree ("project_slug","file","title");--> statement-breakpoint
CREATE INDEX "test_issue_links_issue_idx" ON "test_issue_links" USING btree ("issue_id");--> statement-breakpoint
CREATE UNIQUE INDEX "test_results_run_case_uq" ON "test_results" USING btree ("run_id","test_case_id","browser_project");--> statement-breakpoint
CREATE INDEX "test_results_case_run_idx" ON "test_results" USING btree ("test_case_id","run_id" DESC NULLS LAST);--> statement-breakpoint
CREATE UNIQUE INDEX "test_runs_natural_key_uq" ON "test_runs" USING btree ("project_slug","provider","external_run_id");--> statement-breakpoint
CREATE INDEX "test_runs_project_started_idx" ON "test_runs" USING btree ("project_slug","started_at" DESC NULLS LAST,"id" DESC NULLS LAST);--> statement-breakpoint
CREATE UNIQUE INDEX "test_steps_attempt_position_uq" ON "test_steps" USING btree ("attempt_id","position");