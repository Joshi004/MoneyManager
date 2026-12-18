CREATE TABLE `import_batches` (
	`id` text PRIMARY KEY NOT NULL,
	`kind` text NOT NULL,
	`source_hashes_json` text NOT NULL,
	`started_at` text NOT NULL,
	`finished_at` text,
	`counts_json` text DEFAULT '{}' NOT NULL,
	`status` text NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`deleted_at` text,
	CONSTRAINT "import_batches_kind_check" CHECK("import_batches"."kind" IN ('history')),
	CONSTRAINT "import_batches_status_check" CHECK("import_batches"."status" IN ('applied','failed'))
);
--> statement-breakpoint
CREATE TABLE `labels` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`import_batch_id` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`deleted_at` text
);
--> statement-breakpoint
CREATE UNIQUE INDEX `labels_name_idx` ON `labels` (lower("name")) WHERE "labels"."deleted_at" IS NULL;--> statement-breakpoint
CREATE TABLE `transaction_labels` (
	`id` text PRIMARY KEY NOT NULL,
	`transaction_id` text NOT NULL,
	`label_id` text NOT NULL,
	`import_batch_id` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`deleted_at` text,
	FOREIGN KEY (`transaction_id`) REFERENCES `transactions`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`label_id`) REFERENCES `labels`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `transaction_labels_pair_idx` ON `transaction_labels` (`transaction_id`,`label_id`);--> statement-breakpoint
CREATE INDEX `transaction_labels_label_idx` ON `transaction_labels` (`label_id`);--> statement-breakpoint
ALTER TABLE `account_snapshots` ADD `import_batch_id` text;--> statement-breakpoint
ALTER TABLE `accounts` ADD `hide_balance` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `accounts` ADD `import_batch_id` text;--> statement-breakpoint
ALTER TABLE `month_closes` ADD `fixed_income` integer;--> statement-breakpoint
ALTER TABLE `month_closes` ADD `other_income` integer;--> statement-breakpoint
ALTER TABLE `month_closes` ADD `invested` integer;--> statement-breakpoint
ALTER TABLE `month_closes` ADD `extracted` integer;--> statement-breakpoint
ALTER TABLE `month_closes` ADD `sheet_counted_expense` integer;--> statement-breakpoint
ALTER TABLE `month_closes` ADD `realized_passive_income` integer;--> statement-breakpoint
ALTER TABLE `month_closes` ADD `market_gain` integer;--> statement-breakpoint
ALTER TABLE `month_closes` ADD `combined_into` text;--> statement-breakpoint
ALTER TABLE `month_closes` ADD `import_batch_id` text;--> statement-breakpoint
ALTER TABLE `month_rates` ADD `import_batch_id` text;--> statement-breakpoint
ALTER TABLE `transactions` ADD `import_batch_id` text;--> statement-breakpoint
CREATE INDEX `transactions_import_batch_idx` ON `transactions` (`import_batch_id`);