ALTER TABLE `import_candidates` ADD `classification_method` text DEFAULT 'Automática' NOT NULL;--> statement-breakpoint
ALTER TABLE `import_candidates` ADD `classification_confidence` text DEFAULT 'Baixa' NOT NULL;--> statement-breakpoint
ALTER TABLE `import_candidates` ADD `classification_review_required` integer DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE `questions` ADD `classification_method` text DEFAULT 'Manual' NOT NULL;--> statement-breakpoint
ALTER TABLE `questions` ADD `classification_confidence` text DEFAULT 'Alta' NOT NULL;--> statement-breakpoint
ALTER TABLE `questions` ADD `classification_review_required` integer DEFAULT false NOT NULL;--> statement-breakpoint
CREATE INDEX `idx_questions_classification_review` ON `questions` (`classification_review_required`,`classification_method`);