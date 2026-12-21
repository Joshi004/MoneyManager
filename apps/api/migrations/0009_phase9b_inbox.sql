CREATE TABLE `raw_messages` (
	`id` text PRIMARY KEY NOT NULL,
	`channel` text NOT NULL,
	`sender` text,
	`body` text NOT NULL,
	`body_hash` text NOT NULL,
	`received_at` text NOT NULL,
	`utc_offset` integer,
	`latitude` real,
	`longitude` real,
	`status` text DEFAULT 'pending' NOT NULL,
	`transaction_id` text,
	`decided_at` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`deleted_at` text,
	FOREIGN KEY (`transaction_id`) REFERENCES `transactions`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "raw_messages_channel_check" CHECK("raw_messages"."channel" IN ('paste','shortcut','mac')),
	CONSTRAINT "raw_messages_status_check" CHECK("raw_messages"."status" IN ('pending','confirmed','merged','ignored'))
);
--> statement-breakpoint
CREATE INDEX `raw_messages_hash_idx` ON `raw_messages` (`body_hash`);--> statement-breakpoint
CREATE INDEX `raw_messages_status_idx` ON `raw_messages` (`status`);--> statement-breakpoint
CREATE INDEX `raw_messages_transaction_idx` ON `raw_messages` (`transaction_id`);--> statement-breakpoint
ALTER TABLE `transactions` ADD `occurred_at` text;--> statement-breakpoint
ALTER TABLE `transactions` ADD `utc_offset` integer;--> statement-breakpoint
ALTER TABLE `transactions` ADD `latitude` real;--> statement-breakpoint
ALTER TABLE `transactions` ADD `longitude` real;