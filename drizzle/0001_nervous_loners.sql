CREATE TABLE `import_base_texts` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`import_id` integer NOT NULL,
	`title` text,
	`content` text NOT NULL,
	`question_range` text,
	`confirmed_base_text_id` integer,
	FOREIGN KEY (`import_id`) REFERENCES `imports`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`confirmed_base_text_id`) REFERENCES `base_texts`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `idx_import_base_texts_import` ON `import_base_texts` (`import_id`);--> statement-breakpoint
CREATE TABLE `import_candidate_options` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`candidate_id` integer NOT NULL,
	`label` text NOT NULL,
	`content` text NOT NULL,
	`position` integer NOT NULL,
	FOREIGN KEY (`candidate_id`) REFERENCES `import_candidates`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `idx_import_candidate_options_label` ON `import_candidate_options` (`candidate_id`,`label`);--> statement-breakpoint
CREATE TABLE `import_candidates` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`import_id` integer NOT NULL,
	`base_text_candidate_id` integer,
	`detected_number` text,
	`raw_text` text,
	`statement` text NOT NULL,
	`answer_key` text,
	`discipline_id` integer,
	`topic_name` text,
	`subtopic` text,
	`board` text,
	`organization` text,
	`contest` text,
	`role` text,
	`year` integer,
	`confidence` integer DEFAULT 0 NOT NULL,
	`warnings` text DEFAULT '[]' NOT NULL,
	`duplicate_question_ids` text DEFAULT '[]' NOT NULL,
	`duplicate_decision` text,
	`source_type` text DEFAULT 'Material externo' NOT NULL,
	`review_state` text DEFAULT 'Pendente' NOT NULL,
	`transcription_corrected` integer DEFAULT false NOT NULL,
	`confirmed_question_id` integer,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	`updated_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`import_id`) REFERENCES `imports`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`base_text_candidate_id`) REFERENCES `import_base_texts`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`discipline_id`) REFERENCES `disciplines`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`confirmed_question_id`) REFERENCES `questions`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `idx_import_candidates_import_review` ON `import_candidates` (`import_id`,`review_state`);--> statement-breakpoint
CREATE INDEX `idx_import_candidates_confirmed` ON `import_candidates` (`confirmed_question_id`);--> statement-breakpoint
CREATE TABLE `imports` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`parent_import_id` integer,
	`original_name` text NOT NULL,
	`file_type` text NOT NULL,
	`source_kind` text DEFAULT 'Arquivo' NOT NULL,
	`size` integer DEFAULT 0 NOT NULL,
	`content_hash` text,
	`status` text DEFAULT 'Aguardando' NOT NULL,
	`detected_question_count` integer DEFAULT 0 NOT NULL,
	`notes` text,
	`error_message` text,
	`extracted_text` text,
	`normalized_text` text,
	`imported_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	`updated_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL
);
--> statement-breakpoint
CREATE INDEX `idx_imports_status_date` ON `imports` (`status`,`imported_at`);--> statement-breakpoint
CREATE INDEX `idx_imports_hash` ON `imports` (`content_hash`);