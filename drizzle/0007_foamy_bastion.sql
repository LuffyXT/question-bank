CREATE TABLE `media_assets` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`question_id` integer,
	`base_text_id` integer,
	`candidate_id` integer,
	`import_base_text_id` integer,
	`object_key` text NOT NULL,
	`original_name` text NOT NULL,
	`mime_type` text NOT NULL,
	`size_bytes` integer NOT NULL,
	`sort_order` integer DEFAULT 0 NOT NULL,
	`alt_text` text DEFAULT '' NOT NULL,
	`state` text DEFAULT 'active' NOT NULL,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	`updated_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`question_id`) REFERENCES `questions`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`base_text_id`) REFERENCES `base_texts`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`candidate_id`) REFERENCES `import_candidates`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`import_base_text_id`) REFERENCES `import_base_texts`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "media_one_owner" CHECK((
      (CASE WHEN "media_assets"."question_id" IS NOT NULL THEN 1 ELSE 0 END) +
      (CASE WHEN "media_assets"."base_text_id" IS NOT NULL THEN 1 ELSE 0 END) +
      (CASE WHEN "media_assets"."candidate_id" IS NOT NULL THEN 1 ELSE 0 END) +
      (CASE WHEN "media_assets"."import_base_text_id" IS NOT NULL THEN 1 ELSE 0 END) = 1
    ))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `media_assets_object_key_unique` ON `media_assets` (`object_key`);--> statement-breakpoint
CREATE INDEX `idx_media_question_order` ON `media_assets` (`question_id`,`sort_order`);--> statement-breakpoint
CREATE INDEX `idx_media_base_order` ON `media_assets` (`base_text_id`,`sort_order`);--> statement-breakpoint
CREATE INDEX `idx_media_candidate_order` ON `media_assets` (`candidate_id`,`sort_order`);--> statement-breakpoint
CREATE INDEX `idx_media_import_base_order` ON `media_assets` (`import_base_text_id`,`sort_order`);