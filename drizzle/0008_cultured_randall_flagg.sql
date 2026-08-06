CREATE INDEX `idx_course_answer_options_question_position` ON `course_answer_options` (`question_id`,`position`);--> statement-breakpoint
CREATE INDEX `idx_course_attempts_quiz_id` ON `course_quiz_attempts` (`quiz_id`);--> statement-breakpoint
CREATE INDEX `idx_course_quiz_responses_attempt_id` ON `course_quiz_responses` (`attempt_id`);