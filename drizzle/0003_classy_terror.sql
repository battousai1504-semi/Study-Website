CREATE INDEX `idx_course_questions_quiz_id` ON `course_questions` (`quiz_id`);--> statement-breakpoint
CREATE INDEX `idx_course_attempts_user_id` ON `course_quiz_attempts` (`user_id`,`submitted_at`);--> statement-breakpoint
CREATE INDEX `idx_course_quizzes_course_id` ON `course_quizzes` (`course_id`);--> statement-breakpoint
CREATE INDEX `idx_documents_course_id` ON `documents` (`course_id`);