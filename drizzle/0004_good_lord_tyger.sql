CREATE TABLE `question_review_marks` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`question_id` integer NOT NULL,
	`marked_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	`updated_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`question_id`) REFERENCES `questions`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `idx_question_review_marks_question` ON `question_review_marks` (`question_id`);--> statement-breakpoint
CREATE TABLE `simulation_questions` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`simulation_id` integer NOT NULL,
	`question_id` integer NOT NULL,
	`position` integer NOT NULL,
	`selected_option` text,
	`confidence` text DEFAULT 'Branco' NOT NULL,
	`result` text,
	`is_correct` integer,
	`answered_at` text,
	FOREIGN KEY (`simulation_id`) REFERENCES `simulations`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`question_id`) REFERENCES `questions`(`id`) ON UPDATE no action ON DELETE restrict
);
--> statement-breakpoint
CREATE UNIQUE INDEX `idx_simulation_questions_position` ON `simulation_questions` (`simulation_id`,`position`);--> statement-breakpoint
CREATE UNIQUE INDEX `idx_simulation_questions_question` ON `simulation_questions` (`simulation_id`,`question_id`);--> statement-breakpoint
CREATE INDEX `idx_simulation_questions_question_id` ON `simulation_questions` (`question_id`);--> statement-breakpoint
CREATE TABLE `simulations` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`title` text,
	`status` text DEFAULT 'Em andamento' NOT NULL,
	`config_json` text DEFAULT '{}' NOT NULL,
	`timer_mode` text DEFAULT 'Sem cronômetro' NOT NULL,
	`time_limit_seconds` integer,
	`started_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	`finished_at` text,
	`elapsed_seconds` integer DEFAULT 0 NOT NULL,
	`current_position` integer DEFAULT 0 NOT NULL,
	`total_questions` integer DEFAULT 0 NOT NULL,
	`correct_count` integer DEFAULT 0 NOT NULL,
	`error_count` integer DEFAULT 0 NOT NULL,
	`blank_count` integer DEFAULT 0 NOT NULL,
	`safe_correct_count` integer DEFAULT 0 NOT NULL,
	`doubt_correct_count` integer DEFAULT 0 NOT NULL,
	`guess_correct_count` integer DEFAULT 0 NOT NULL,
	`gross_percent` integer DEFAULT 0 NOT NULL,
	`mastery_percent` integer DEFAULT 0 NOT NULL,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	`updated_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL
);
--> statement-breakpoint
CREATE INDEX `idx_simulations_status_created` ON `simulations` (`status`,`created_at`);--> statement-breakpoint
ALTER TABLE `attempts` ADD `session_type` text DEFAULT 'Estudo' NOT NULL;--> statement-breakpoint
ALTER TABLE `attempts` ADD `simulation_id` integer REFERENCES simulations(id);--> statement-breakpoint
CREATE INDEX `idx_attempts_session_type` ON `attempts` (`session_type`);--> statement-breakpoint
CREATE INDEX `idx_attempts_simulation_id` ON `attempts` (`simulation_id`);