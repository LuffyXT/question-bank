CREATE TABLE `catalog_entities` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`kind` text NOT NULL,
	`name` text NOT NULL,
	`normalized_name` text NOT NULL,
	`active` integer DEFAULT true NOT NULL,
	`sort_order` integer DEFAULT 0 NOT NULL,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	`updated_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `idx_catalog_kind_normalized` ON `catalog_entities` (`kind`,`normalized_name`);--> statement-breakpoint
CREATE INDEX `idx_catalog_kind_active_order` ON `catalog_entities` (`kind`,`active`,`sort_order`);--> statement-breakpoint
CREATE TABLE `question_transcription_audits` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`question_id` integer NOT NULL,
	`field` text NOT NULL,
	`old_value` text,
	`new_value` text,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`question_id`) REFERENCES `questions`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `idx_transcription_audits_question` ON `question_transcription_audits` (`question_id`,`created_at`);--> statement-breakpoint
CREATE TABLE `subtopics` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`topic_id` integer NOT NULL,
	`name` text NOT NULL,
	`normalized_name` text NOT NULL,
	`active` integer DEFAULT true NOT NULL,
	`sort_order` integer DEFAULT 0 NOT NULL,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	`updated_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`topic_id`) REFERENCES `topics`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `idx_subtopics_topic_normalized` ON `subtopics` (`topic_id`,`normalized_name`);--> statement-breakpoint
CREATE INDEX `idx_subtopics_active_order` ON `subtopics` (`active`,`sort_order`);--> statement-breakpoint
CREATE TABLE `technical_logs` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`category` text NOT NULL,
	`message` text NOT NULL,
	`metadata` text,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL
);
--> statement-breakpoint
CREATE INDEX `idx_technical_logs_created` ON `technical_logs` (`created_at`);--> statement-breakpoint
ALTER TABLE `disciplines` ADD `normalized_name` text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE `disciplines` ADD `active` integer DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE `disciplines` ADD `sort_order` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `disciplines` ADD `updated_at` text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE `import_candidates` ADD `topic_id` integer REFERENCES topics(id);--> statement-breakpoint
ALTER TABLE `import_candidates` ADD `subtopic_id` integer REFERENCES subtopics(id);--> statement-breakpoint
ALTER TABLE `import_candidates` ADD `board_id` integer REFERENCES catalog_entities(id);--> statement-breakpoint
ALTER TABLE `import_candidates` ADD `organization_id` integer REFERENCES catalog_entities(id);--> statement-breakpoint
ALTER TABLE `import_candidates` ADD `contest_id` integer REFERENCES catalog_entities(id);--> statement-breakpoint
ALTER TABLE `import_candidates` ADD `role_id` integer REFERENCES catalog_entities(id);--> statement-breakpoint
ALTER TABLE `import_candidates` ADD `difficulty` text;--> statement-breakpoint
ALTER TABLE `import_candidates` ADD `difficulty_id` integer REFERENCES catalog_entities(id);--> statement-breakpoint
ALTER TABLE `import_candidates` ADD `status` text DEFAULT 'Ativa' NOT NULL;--> statement-breakpoint
ALTER TABLE `import_candidates` ADD `metadata_json` text DEFAULT '{}' NOT NULL;--> statement-breakpoint
ALTER TABLE `import_candidates` ADD `conflicts_json` text DEFAULT '[]' NOT NULL;--> statement-breakpoint
ALTER TABLE `import_candidates` ADD `missing_entities_json` text DEFAULT '[]' NOT NULL;--> statement-breakpoint
ALTER TABLE `import_candidates` ADD `visual_review_required` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `imports` ADD `progress_processed` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `imports` ADD `progress_total` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `imports` ADD `is_finalized` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `imports` ADD `visual_review_required` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `imports` ADD `last_activity_at` text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE `imports` ADD `finalized_at` text;--> statement-breakpoint
ALTER TABLE `questions` ADD `subtopic_id` integer REFERENCES subtopics(id);--> statement-breakpoint
ALTER TABLE `questions` ADD `difficulty_id` integer REFERENCES catalog_entities(id);--> statement-breakpoint
ALTER TABLE `questions` ADD `board_id` integer REFERENCES catalog_entities(id);--> statement-breakpoint
ALTER TABLE `questions` ADD `organization_id` integer REFERENCES catalog_entities(id);--> statement-breakpoint
ALTER TABLE `questions` ADD `contest_id` integer REFERENCES catalog_entities(id);--> statement-breakpoint
ALTER TABLE `questions` ADD `role_id` integer REFERENCES catalog_entities(id);--> statement-breakpoint
ALTER TABLE `topics` ADD `normalized_name` text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE `topics` ADD `active` integer DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE `topics` ADD `sort_order` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `topics` ADD `updated_at` text DEFAULT '' NOT NULL;