CREATE TABLE `fx_rates` (
	`id` text PRIMARY KEY NOT NULL,
	`currency` text NOT NULL,
	`rate_scaled` integer NOT NULL,
	`rate_date` text NOT NULL,
	`source` text NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	CONSTRAINT "fx_rates_rate_check" CHECK("fx_rates"."rate_scaled" > 0),
	CONSTRAINT "fx_rates_source_check" CHECK("fx_rates"."source" IN ('jsdelivr','frankfurter','peg','fixture'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `fx_rates_currency_unique` ON `fx_rates` (`currency`);--> statement-breakpoint
CREATE TABLE `job_runs` (
	`id` text PRIMARY KEY NOT NULL,
	`job` text NOT NULL,
	`started_at` text NOT NULL,
	`finished_at` text,
	`status` text NOT NULL,
	`message` text,
	`created_at` text NOT NULL,
	CONSTRAINT "job_runs_status_check" CHECK("job_runs"."status" IN ('running','success','failed'))
);
--> statement-breakpoint
CREATE INDEX `job_runs_job_started_idx` ON `job_runs` (`job`,`started_at`);--> statement-breakpoint
ALTER TABLE `transactions` ADD `base_rate` integer;--> statement-breakpoint
ALTER TABLE `transactions` ADD `counter_base_amount` integer;--> statement-breakpoint
ALTER TABLE `transactions` ADD `amount_is_estimate` integer DEFAULT false NOT NULL;