CREATE TABLE `message_events` (
	`id` text PRIMARY KEY NOT NULL,
	`kind` text NOT NULL,
	`message_ids_json` text NOT NULL,
	`group_kind` text,
	`template_ids_json` text,
	`parser_version` text,
	`proposal_json` text,
	`result_json` text,
	`changed_fields_json` text,
	`editor_opened` integer DEFAULT false NOT NULL,
	`ignore_reason` text,
	`transaction_id` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`deleted_at` text,
	FOREIGN KEY (`transaction_id`) REFERENCES `transactions`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "message_events_kind_check" CHECK("message_events"."kind" IN ('confirmed','merged','ignored','restored','unconfirmed')),
	CONSTRAINT "message_events_ignore_reason_check" CHECK("message_events"."ignore_reason" IN ('not_transaction','duplicate','not_mine','other'))
);
--> statement-breakpoint
CREATE INDEX `message_events_transaction_idx` ON `message_events` (`transaction_id`);--> statement-breakpoint
CREATE INDEX `message_events_created_idx` ON `message_events` (`created_at`);