CREATE TABLE `statement_imports` (
	`id` text PRIMARY KEY NOT NULL,
	`account_id` text NOT NULL,
	`parser` text NOT NULL,
	`parser_version` integer NOT NULL,
	`file_hash` text NOT NULL,
	`period_from` text NOT NULL,
	`period_to` text NOT NULL,
	`opening_balance` integer NOT NULL,
	`closing_balance` integer NOT NULL,
	`row_count` integer NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`deleted_at` text,
	FOREIGN KEY (`account_id`) REFERENCES `accounts`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `statement_imports_account_idx` ON `statement_imports` (`account_id`);--> statement-breakpoint
CREATE TABLE `statement_lines` (
	`id` text PRIMARY KEY NOT NULL,
	`import_id` text NOT NULL,
	`account_id` text NOT NULL,
	`fingerprint` text NOT NULL,
	`date` text NOT NULL,
	`amount` integer NOT NULL,
	`balance` integer,
	`description` text NOT NULL,
	`ref_no` text,
	`status` text NOT NULL,
	`transaction_id` text NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`deleted_at` text,
	FOREIGN KEY (`import_id`) REFERENCES `statement_imports`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`account_id`) REFERENCES `accounts`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`transaction_id`) REFERENCES `transactions`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "statement_lines_status_check" CHECK("statement_lines"."status" IN ('added','matched'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `statement_lines_account_fingerprint_idx` ON `statement_lines` (`account_id`,`fingerprint`);--> statement-breakpoint
CREATE INDEX `statement_lines_import_idx` ON `statement_lines` (`import_id`);--> statement-breakpoint
CREATE INDEX `statement_lines_transaction_idx` ON `statement_lines` (`transaction_id`);