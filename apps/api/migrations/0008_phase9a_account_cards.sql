ALTER TABLE `accounts` ADD `cards_json` text DEFAULT '[]' NOT NULL;--> statement-breakpoint
ALTER TABLE `accounts` ADD `holder_names_json` text DEFAULT '[]' NOT NULL;