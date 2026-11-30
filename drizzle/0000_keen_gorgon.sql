CREATE TABLE `attempts` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`question_id` integer NOT NULL,
	`selected_option` text,
	`confidence` text NOT NULL,
	`result` text NOT NULL,
	`is_correct` integer,
	`answered_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`question_id`) REFERENCES `questions`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `idx_attempts_question_answered` ON `attempts` (`question_id`,`answered_at`);--> statement-breakpoint
CREATE INDEX `idx_attempts_answered_at` ON `attempts` (`answered_at`);--> statement-breakpoint
CREATE TABLE `base_texts` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`title` text,
	`content` text NOT NULL,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL
);
--> statement-breakpoint
CREATE TABLE `disciplines` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`name` text NOT NULL,
	`slug` text NOT NULL,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `idx_disciplines_slug` ON `disciplines` (`slug`);--> statement-breakpoint
CREATE TABLE `question_options` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`question_id` integer NOT NULL,
	`label` text NOT NULL,
	`content` text NOT NULL,
	`position` integer NOT NULL,
	FOREIGN KEY (`question_id`) REFERENCES `questions`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `idx_question_options_label` ON `question_options` (`question_id`,`label`);--> statement-breakpoint
CREATE TABLE `questions` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`statement` text NOT NULL,
	`base_text_id` integer,
	`discipline_id` integer NOT NULL,
	`topic_id` integer,
	`subtopic` text,
	`answer_key` text,
	`explanation` text,
	`difficulty` text DEFAULT 'Média' NOT NULL,
	`board` text,
	`organization` text,
	`contest` text,
	`role` text,
	`year` integer,
	`original_number` text,
	`source_type` text DEFAULT 'Manual' NOT NULL,
	`source_name` text,
	`notes` text,
	`status` text DEFAULT 'Ativa' NOT NULL,
	`transcription_corrected` integer DEFAULT false NOT NULL,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	`updated_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`base_text_id`) REFERENCES `base_texts`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`discipline_id`) REFERENCES `disciplines`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`topic_id`) REFERENCES `topics`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `idx_questions_discipline_status` ON `questions` (`discipline_id`,`status`);--> statement-breakpoint
CREATE INDEX `idx_questions_topic` ON `questions` (`topic_id`);--> statement-breakpoint
CREATE INDEX `idx_questions_source_type` ON `questions` (`source_type`);--> statement-breakpoint
CREATE TABLE `topics` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`discipline_id` integer NOT NULL,
	`name` text NOT NULL,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`discipline_id`) REFERENCES `disciplines`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `idx_topics_discipline_name` ON `topics` (`discipline_id`,`name`);
--> statement-breakpoint
PRAGMA optimize;
