CREATE INDEX IF NOT EXISTS `idx_course_quiz_drafts_quiz_id` ON `course_quiz_drafts` (`quiz_id`);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_course_quiz_responses_question_id` ON `course_quiz_responses` (`question_id`);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_course_quiz_responses_selected_option_id` ON `course_quiz_responses` (`selected_option_id`);
