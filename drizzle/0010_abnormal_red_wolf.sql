CREATE TABLE `course_flashcard_reviews` (
	`user_id` text NOT NULL,
	`flashcard_id` integer NOT NULL,
	`difficulty` text NOT NULL,
	`next_review_at` text NOT NULL,
	`last_reviewed_at` text NOT NULL,
	`interval_days` integer DEFAULT 0 NOT NULL,
	`ease_factor` integer DEFAULT 250 NOT NULL,
	PRIMARY KEY(`user_id`, `flashcard_id`),
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`flashcard_id`) REFERENCES `course_flashcards`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `idx_course_flashcard_reviews_next` ON `course_flashcard_reviews` (`user_id`,`next_review_at`);--> statement-breakpoint
CREATE TABLE `course_flashcards` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`course_id` integer NOT NULL,
	`front` text NOT NULL,
	`back` text NOT NULL,
	`status` text DEFAULT 'published' NOT NULL,
	`position` integer DEFAULT 0 NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`course_id`) REFERENCES `courses`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `idx_course_flashcards_course_id` ON `course_flashcards` (`course_id`);