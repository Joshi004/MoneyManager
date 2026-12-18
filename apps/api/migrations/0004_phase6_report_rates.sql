CREATE TABLE `report_rates` (
	`id` text PRIMARY KEY NOT NULL,
	`month` text NOT NULL,
	`currency` text NOT NULL,
	`rate` integer NOT NULL,
	`rate_date` text NOT NULL,
	`source` text NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	CONSTRAINT "report_rates_rate_check" CHECK("report_rates"."rate" > 0),
	CONSTRAINT "report_rates_source_check" CHECK("report_rates"."source" IN ('frankfurter','peg','fixture'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `report_rates_month_currency_idx` ON `report_rates` (`month`,`currency`);