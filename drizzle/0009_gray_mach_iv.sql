CREATE TABLE IF NOT EXISTS `course_quiz_drafts` (
	`user_id` text NOT NULL,
	`quiz_id` integer NOT NULL,
	`answers_json` text DEFAULT '{}' NOT NULL,
	`flagged_question_ids_json` text DEFAULT '[]' NOT NULL,
	`current_index` integer DEFAULT 0 NOT NULL,
	`seconds_left` integer,
	`updated_at` text NOT NULL,
	PRIMARY KEY(`user_id`, `quiz_id`),
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`quiz_id`) REFERENCES `course_quizzes`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_course_quiz_drafts_user_updated` ON `course_quiz_drafts` (`user_id`,`updated_at`);
