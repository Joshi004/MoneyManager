CREATE TABLE `category_limits` (
	`id` text PRIMARY KEY NOT NULL,
	`category_id` text NOT NULL,
	`start_month` text NOT NULL,
	`amount` integer,
	`currency` text NOT NULL,
	`base_amount` integer,
	`base_rate` integer,
	`pacing` text NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`deleted_at` text,
	FOREIGN KEY (`category_id`) REFERENCES `categories`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "category_limits_amount_check" CHECK("category_limits"."amount" IS NULL OR "category_limits"."amount" > 0),
	CONSTRAINT "category_limits_pacing_check" CHECK("category_limits"."pacing" IN ('linear','upfront'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `category_limits_category_month_idx` ON `category_limits` (`category_id`,`start_month`) WHERE "category_limits"."deleted_at" IS NULL;