CREATE TABLE `quiz_import_ai_batches` (
	`id` text PRIMARY KEY NOT NULL,
	`document_id` text NOT NULL,
	`course_id` integer NOT NULL,
	`requested_by` text NOT NULL,
	`status` text DEFAULT 'processing' NOT NULL,
	`pages_json` text NOT NULL,
	`model` text NOT NULL,
	`result_json` text DEFAULT '{}' NOT NULL,
	`error_message` text DEFAULT '' NOT NULL,
	`input_tokens` integer DEFAULT 0 NOT NULL,
	`output_tokens` integer DEFAULT 0 NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`document_id`) REFERENCES `documents`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`course_id`) REFERENCES `courses`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`requested_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `idx_quiz_import_ai_document` ON `quiz_import_ai_batches` (`document_id`);
