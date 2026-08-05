CREATE TABLE `quiz_import_jobs` (
	`id` text PRIMARY KEY NOT NULL,
	`course_id` integer NOT NULL,
	`document_id` text NOT NULL,
	`quiz_id` integer NOT NULL,
	`status` text DEFAULT 'processing' NOT NULL,
	`progress` integer DEFAULT 0 NOT NULL,
	`total_pages` integer DEFAULT 0 NOT NULL,
	`processed_pages` integer DEFAULT 0 NOT NULL,
	`detected_questions` integer DEFAULT 0 NOT NULL,
	`warning_count` integer DEFAULT 0 NOT NULL,
	`error_message` text DEFAULT '' NOT NULL,
	`created_by` text NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`course_id`) REFERENCES `courses`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`document_id`) REFERENCES `documents`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`quiz_id`) REFERENCES `course_quizzes`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`created_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `idx_quiz_import_jobs_document_id` ON `quiz_import_jobs` (`document_id`);--> statement-breakpoint
CREATE INDEX `idx_quiz_import_jobs_quiz_id` ON `quiz_import_jobs` (`quiz_id`);--> statement-breakpoint
PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_course_quizzes` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`course_id` integer NOT NULL,
	`title` text NOT NULL,
	`status` text DEFAULT 'draft' NOT NULL,
	`source_document_id` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`course_id`) REFERENCES `courses`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`source_document_id`) REFERENCES `documents`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
INSERT INTO `__new_course_quizzes`("id", "course_id", "title", "status", "source_document_id", "created_at", "updated_at") SELECT "id", "course_id", "title", "status", NULL, "created_at", "updated_at" FROM `course_quizzes`;--> statement-breakpoint
DROP TABLE `course_quizzes`;--> statement-breakpoint
ALTER TABLE `__new_course_quizzes` RENAME TO `course_quizzes`;--> statement-breakpoint
PRAGMA foreign_keys=ON;--> statement-breakpoint
CREATE INDEX `idx_course_quizzes_course_id` ON `course_quizzes` (`course_id`);--> statement-breakpoint
ALTER TABLE `course_questions` ADD `source_document_id` text REFERENCES documents(id) ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE `course_questions` ADD `source_page` integer;--> statement-breakpoint
ALTER TABLE `course_questions` ADD `source_number` integer;--> statement-breakpoint
ALTER TABLE `course_questions` ADD `confidence` integer DEFAULT 100 NOT NULL;--> statement-breakpoint
ALTER TABLE `course_questions` ADD `review_status` text DEFAULT 'ready' NOT NULL;--> statement-breakpoint
ALTER TABLE `course_questions` ADD `warnings` text DEFAULT '[]' NOT NULL;
