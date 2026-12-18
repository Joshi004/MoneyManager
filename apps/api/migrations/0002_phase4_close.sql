CREATE TABLE `account_snapshots` (
	`id` text PRIMARY KEY NOT NULL,
	`month` text NOT NULL,
	`account_id` text NOT NULL,
	`balance` integer NOT NULL,
	`source` text DEFAULT 'manual' NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`deleted_at` text,
	FOREIGN KEY (`account_id`) REFERENCES `accounts`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "account_snapshots_source_check" CHECK("account_snapshots"."source" IN ('manual','statement','import'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `account_snapshots_month_account_idx` ON `account_snapshots` (`month`,`account_id`);--> statement-breakpoint
CREATE TABLE `month_closes` (
	`id` text PRIMARY KEY NOT NULL,
	`month` text NOT NULL,
	`status` text DEFAULT 'open' NOT NULL,
	`kind` text DEFAULT 'full' NOT NULL,
	`figures_json` text,
	`total_cash` integer,
	`income` integer,
	`counted_expense` integer,
	`net_invested` integer,
	`fx_effect` integer,
	`unaccounted_spend` integer,
	`legacy_total_cash` integer,
	`total_reduction` integer,
	`deficit` integer,
	`asset_value` integer,
	`notes` text,
	`locked_at` text,
	`unlock_log_json` text DEFAULT '[]' NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`deleted_at` text,
	CONSTRAINT "month_closes_status_check" CHECK("month_closes"."status" IN ('open','locked')),
	CONSTRAINT "month_closes_kind_check" CHECK("month_closes"."kind" IN ('full','snapshot_only'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `month_closes_month_unique` ON `month_closes` (`month`);--> statement-breakpoint
CREATE TABLE `month_rates` (
	`id` text PRIMARY KEY NOT NULL,
	`month` text NOT NULL,
	`currency` text NOT NULL,
	`closing_rate` integer NOT NULL,
	`closing_source` text NOT NULL,
	`rate_date` text,
	`opening_rate` integer,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`deleted_at` text,
	CONSTRAINT "month_rates_closing_check" CHECK("month_rates"."closing_rate" > 0),
	CONSTRAINT "month_rates_source_check" CHECK("month_rates"."closing_source" IN ('fetched','latest','owner'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `month_rates_month_currency_idx` ON `month_rates` (`month`,`currency`);