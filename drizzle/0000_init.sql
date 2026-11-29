CREATE TABLE `actions` (
	`id` text PRIMARY KEY NOT NULL,
	`rule_id` text NOT NULL,
	`title` text NOT NULL,
	`detail` text NOT NULL,
	`owner_role` text NOT NULL,
	`priority` text NOT NULL,
	`due_date` text NOT NULL,
	`status` text DEFAULT 'open' NOT NULL,
	`linked_metric` text NOT NULL,
	`linked_scope` text NOT NULL,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	`updated_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL
);
--> statement-breakpoint
CREATE TABLE `budget_line_months` (
	`grant_id` text NOT NULL,
	`month` text NOT NULL,
	`budget_line` text NOT NULL,
	`approved_units` integer NOT NULL,
	`monthly_utilised_units` integer NOT NULL,
	`cumulative_utilised_units_reported` integer NOT NULL,
	`cumulative_utilisation_rate_reported` real NOT NULL,
	`finance_note` text NOT NULL,
	PRIMARY KEY(`grant_id`, `month`, `budget_line`),
	FOREIGN KEY (`grant_id`) REFERENCES `grants`(`grant_id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `data_quality_issues` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`run_id` integer NOT NULL,
	`code` text NOT NULL,
	`severity` text NOT NULL,
	`entity` text NOT NULL,
	`month` text,
	`message` text NOT NULL,
	`source` text,
	FOREIGN KEY (`run_id`) REFERENCES `ingest_runs`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `dq_run_code` ON `data_quality_issues` (`run_id`,`code`);--> statement-breakpoint
CREATE TABLE `evidence_assets` (
	`record_id` text PRIMARY KEY NOT NULL,
	`record_type` text NOT NULL,
	`grant_id` text NOT NULL,
	`donor` text NOT NULL,
	`month` text NOT NULL,
	`district` text NOT NULL,
	`title` text NOT NULL,
	`caption` text NOT NULL,
	`file_name` text NOT NULL,
	`relative_path` text NOT NULL,
	`usage_note` text NOT NULL,
	FOREIGN KEY (`grant_id`) REFERENCES `grants`(`grant_id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `grant_districts` (
	`grant_id` text NOT NULL,
	`district` text NOT NULL,
	`position` integer NOT NULL,
	PRIMARY KEY(`grant_id`, `district`),
	FOREIGN KEY (`grant_id`) REFERENCES `grants`(`grant_id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `grant_month_reports` (
	`grant_id` text NOT NULL,
	`month` text NOT NULL,
	`period_end_date` text NOT NULL,
	`report_due_date` text NOT NULL,
	`report_status` text NOT NULL,
	`reported` text NOT NULL,
	`milestone_summary_raw` text NOT NULL,
	`draft_report_text` text NOT NULL,
	PRIMARY KEY(`grant_id`, `month`),
	FOREIGN KEY (`grant_id`) REFERENCES `grants`(`grant_id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `grants` (
	`grant_id` text PRIMARY KEY NOT NULL,
	`donor` text NOT NULL,
	`grant_name` text NOT NULL,
	`period_start` text NOT NULL,
	`period_end` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `ingest_runs` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`started_at` text NOT NULL,
	`finished_at` text,
	`files` text NOT NULL,
	`counts` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `milestones` (
	`grant_id` text NOT NULL,
	`month` text NOT NULL,
	`name` text NOT NULL,
	`status` text NOT NULL,
	`owner_role` text NOT NULL,
	PRIMARY KEY(`grant_id`, `month`, `name`)
);
--> statement-breakpoint
CREATE TABLE `report_snapshots` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`grant_id` text NOT NULL,
	`month` text NOT NULL,
	`fact_sheet` text NOT NULL,
	`narrative` text NOT NULL,
	`provider` text NOT NULL,
	`validation` text NOT NULL,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL
);
--> statement-breakpoint
CREATE TABLE `school_months` (
	`school_code` text NOT NULL,
	`month` text NOT NULL,
	`submitted_at` text NOT NULL,
	`conducted` integer NOT NULL,
	`evidence_submitted` integer NOT NULL,
	`declared_grades` text NOT NULL,
	`declared_subjects` text NOT NULL,
	`provided_total_enrolment` integer NOT NULL,
	`provided_total_attendance` integer NOT NULL,
	`provided_attendance_rate` real NOT NULL,
	`provided_risk_status` text NOT NULL,
	`source_file` text NOT NULL,
	`source_row` integer NOT NULL,
	PRIMARY KEY(`school_code`, `month`),
	FOREIGN KEY (`school_code`) REFERENCES `schools`(`code`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `school_months_month` ON `school_months` (`month`);--> statement-breakpoint
CREATE TABLE `schools` (
	`code` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`district` text NOT NULL,
	`block` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `schools_district_block` ON `schools` (`district`,`block`);--> statement-breakpoint
CREATE TABLE `session_cells` (
	`school_code` text NOT NULL,
	`month` text NOT NULL,
	`grade` integer NOT NULL,
	`subject` text NOT NULL,
	`enrolled` integer NOT NULL,
	`attended` integer NOT NULL,
	PRIMARY KEY(`school_code`, `month`, `grade`, `subject`)
);
