ALTER TABLE `import_candidates` ADD `comment` text;--> statement-breakpoint
ALTER TABLE `import_candidates` ADD `comment_origin` text DEFAULT 'Não informada' NOT NULL;--> statement-breakpoint
ALTER TABLE `import_candidates` ADD `comment_review_status` text DEFAULT 'Não revisado' NOT NULL;--> statement-breakpoint
ALTER TABLE `questions` ADD `comment` text;--> statement-breakpoint
ALTER TABLE `questions` ADD `comment_origin` text DEFAULT 'Não informada' NOT NULL;--> statement-breakpoint
ALTER TABLE `questions` ADD `comment_review_status` text DEFAULT 'Não revisado' NOT NULL;