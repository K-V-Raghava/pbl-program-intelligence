-- SQLite cannot add a NOT NULL column without a default, so rebuild the table.
-- `actions` held no rows before this migration (nothing wrote to it), so no data is copied.
DROP TABLE `actions`;--> statement-breakpoint
CREATE TABLE `actions` (
	`id` text PRIMARY KEY NOT NULL,
	`month` text NOT NULL,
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
