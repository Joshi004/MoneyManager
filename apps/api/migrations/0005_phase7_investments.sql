-- Phase 7 (SPEC §6.6): instruments, folios, trades, prices; `investment`/`redemption` and
-- `instrument_id` on transactions; the `portfolio` import-batch kind.
-- Edited by hand after `drizzle-kit generate` (before it was ever applied):
--  * D1 ignores `PRAGMA foreign_keys=OFF`, so both table rebuilds run under
--    `PRAGMA defer_foreign_keys = on` (foreign keys are checked at commit, after the rename),
--    which keeps `transaction_labels` → `transactions` valid across the rebuild.
--  * The copy into `__new_transactions` no longer reads `instrument_id` from the old table,
--    which doesn't have it (it starts NULL).
CREATE TABLE `folios` (
	`id` text PRIMARY KEY NOT NULL,
	`instrument_id` text NOT NULL,
	`platform` text NOT NULL,
	`folio_number` text,
	`status` text DEFAULT 'active' NOT NULL,
	`notes` text,
	`import_batch_id` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`deleted_at` text,
	FOREIGN KEY (`instrument_id`) REFERENCES `instruments`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "folios_status_check" CHECK("folios"."status" IN ('active','inactive'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `folios_instrument_platform_idx` ON `folios` (`instrument_id`,lower("platform")) WHERE "folios"."deleted_at" IS NULL;--> statement-breakpoint
CREATE TABLE `instruments` (
	`id` text PRIMARY KEY NOT NULL,
	`type` text NOT NULL,
	`name` text NOT NULL,
	`symbol` text,
	`amfi_code` text,
	`isin` text,
	`sector` text,
	`currency` text DEFAULT 'INR' NOT NULL,
	`archived_at` text,
	`notes` text,
	`import_batch_id` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`deleted_at` text,
	CONSTRAINT "instruments_type_check" CHECK("instruments"."type" IN ('equity','mf')),
	CONSTRAINT "instruments_identifier_check" CHECK(("instruments"."type" = 'equity' AND "instruments"."symbol" IS NOT NULL) OR ("instruments"."type" = 'mf' AND "instruments"."amfi_code" IS NOT NULL))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `instruments_symbol_idx` ON `instruments` (`symbol`) WHERE "instruments"."type" = 'equity' AND "instruments"."deleted_at" IS NULL;--> statement-breakpoint
CREATE UNIQUE INDEX `instruments_amfi_code_idx` ON `instruments` (`amfi_code`) WHERE "instruments"."amfi_code" IS NOT NULL AND "instruments"."deleted_at" IS NULL;--> statement-breakpoint
CREATE TABLE `prices` (
	`id` text PRIMARY KEY NOT NULL,
	`instrument_id` text NOT NULL,
	`date` text NOT NULL,
	`price` integer NOT NULL,
	`source` text NOT NULL,
	`import_batch_id` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`deleted_at` text,
	FOREIGN KEY (`instrument_id`) REFERENCES `instruments`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "prices_price_check" CHECK("prices"."price" > 0),
	CONSTRAINT "prices_source_check" CHECK("prices"."source" IN ('manual','sheet','api'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `prices_instrument_date_idx` ON `prices` (`instrument_id`,`date`);--> statement-breakpoint
CREATE TABLE `trades` (
	`id` text PRIMARY KEY NOT NULL,
	`folio_id` text NOT NULL,
	`date` text NOT NULL,
	`kind` text NOT NULL,
	`adjustment_kind` text,
	`quantity` integer,
	`price` integer,
	`amount` integer NOT NULL,
	`charges` integer,
	`transaction_id` text,
	`notes` text,
	`import_batch_id` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`deleted_at` text,
	FOREIGN KEY (`folio_id`) REFERENCES `folios`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`transaction_id`) REFERENCES `transactions`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "trades_kind_check" CHECK("trades"."kind" IN ('buy','sell','opening','adjustment')),
	CONSTRAINT "trades_adjustment_kind_check" CHECK(("trades"."kind" = 'adjustment') = ("trades"."adjustment_kind" IS NOT NULL) AND ("trades"."adjustment_kind" IS NULL OR "trades"."adjustment_kind" IN ('split','bonus','demerger','correction'))),
	CONSTRAINT "trades_quantity_check" CHECK(CASE "trades"."kind"
        WHEN 'buy' THEN "trades"."quantity" IS NULL OR "trades"."quantity" > 0
        WHEN 'adjustment' THEN "trades"."quantity" IS NOT NULL AND ("trades"."quantity" <> 0 OR "trades"."amount" <> 0)
        ELSE "trades"."quantity" IS NOT NULL AND "trades"."quantity" > 0
      END),
	CONSTRAINT "trades_amount_check" CHECK("trades"."kind" = 'adjustment' OR "trades"."amount" > 0),
	CONSTRAINT "trades_price_check" CHECK("trades"."price" IS NULL OR "trades"."price" > 0),
	CONSTRAINT "trades_charges_check" CHECK("trades"."charges" IS NULL OR "trades"."charges" >= 0)
);
--> statement-breakpoint
CREATE INDEX `trades_folio_date_idx` ON `trades` (`folio_id`,`date`);--> statement-breakpoint
CREATE INDEX `trades_transaction_idx` ON `trades` (`transaction_id`);--> statement-breakpoint
PRAGMA defer_foreign_keys = on;--> statement-breakpoint
CREATE TABLE `__new_import_batches` (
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
	CONSTRAINT "import_batches_kind_check" CHECK("__new_import_batches"."kind" IN ('history','portfolio')),
	CONSTRAINT "import_batches_status_check" CHECK("__new_import_batches"."status" IN ('applied','failed'))
);
--> statement-breakpoint
INSERT INTO `__new_import_batches`("id", "kind", "source_hashes_json", "started_at", "finished_at", "counts_json", "status", "created_at", "updated_at", "deleted_at") SELECT "id", "kind", "source_hashes_json", "started_at", "finished_at", "counts_json", "status", "created_at", "updated_at", "deleted_at" FROM `import_batches`;--> statement-breakpoint
DROP TABLE `import_batches`;--> statement-breakpoint
ALTER TABLE `__new_import_batches` RENAME TO `import_batches`;--> statement-breakpoint
CREATE TABLE `__new_transactions` (
	`id` text PRIMARY KEY NOT NULL,
	`date` text NOT NULL,
	`type` text NOT NULL,
	`status` text DEFAULT 'confirmed' NOT NULL,
	`source` text DEFAULT 'manual' NOT NULL,
	`account_id` text NOT NULL,
	`currency` text NOT NULL,
	`amount` integer NOT NULL,
	`counter_account_id` text,
	`counter_amount` integer,
	`category_id` text,
	`merchant` text,
	`note` text,
	`ref_no` text,
	`location` text,
	`original_amount` integer,
	`original_currency` text,
	`base_amount` integer,
	`fx_rate` real,
	`base_rate` integer,
	`counter_base_amount` integer,
	`amount_is_estimate` integer DEFAULT false NOT NULL,
	`is_adjustment` integer DEFAULT false NOT NULL,
	`import_batch_id` text,
	`instrument_id` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`deleted_at` text,
	FOREIGN KEY (`account_id`) REFERENCES `accounts`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`counter_account_id`) REFERENCES `accounts`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`category_id`) REFERENCES `categories`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`instrument_id`) REFERENCES `instruments`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "transactions_amount_check" CHECK("__new_transactions"."amount" > 0),
	CONSTRAINT "transactions_type_check" CHECK("__new_transactions"."type" IN ('expense','income','transfer','refund','investment','redemption')),
	CONSTRAINT "transactions_instrument_check" CHECK("__new_transactions"."type" NOT IN ('investment','redemption') OR "__new_transactions"."instrument_id" IS NOT NULL),
	CONSTRAINT "transactions_status_check" CHECK("__new_transactions"."status" IN ('pending','confirmed','ignored')),
	CONSTRAINT "transactions_source_check" CHECK("__new_transactions"."source" IN ('manual','sms','email','statement','import'))
);
--> statement-breakpoint
INSERT INTO `__new_transactions`("id", "date", "type", "status", "source", "account_id", "currency", "amount", "counter_account_id", "counter_amount", "category_id", "merchant", "note", "ref_no", "location", "original_amount", "original_currency", "base_amount", "fx_rate", "base_rate", "counter_base_amount", "amount_is_estimate", "is_adjustment", "import_batch_id", "created_at", "updated_at", "deleted_at") SELECT "id", "date", "type", "status", "source", "account_id", "currency", "amount", "counter_account_id", "counter_amount", "category_id", "merchant", "note", "ref_no", "location", "original_amount", "original_currency", "base_amount", "fx_rate", "base_rate", "counter_base_amount", "amount_is_estimate", "is_adjustment", "import_batch_id", "created_at", "updated_at", "deleted_at" FROM `transactions`;--> statement-breakpoint
DROP TABLE `transactions`;--> statement-breakpoint
ALTER TABLE `__new_transactions` RENAME TO `transactions`;--> statement-breakpoint
CREATE INDEX `transactions_date_idx` ON `transactions` (`date`);--> statement-breakpoint
CREATE INDEX `transactions_instrument_idx` ON `transactions` (`instrument_id`);--> statement-breakpoint
CREATE INDEX `transactions_import_batch_idx` ON `transactions` (`import_batch_id`);--> statement-breakpoint
CREATE INDEX `transactions_account_idx` ON `transactions` (`account_id`);--> statement-breakpoint
CREATE INDEX `transactions_counter_account_idx` ON `transactions` (`counter_account_id`);--> statement-breakpoint
CREATE INDEX `transactions_category_idx` ON `transactions` (`category_id`);--> statement-breakpoint
PRAGMA defer_foreign_keys = off;
