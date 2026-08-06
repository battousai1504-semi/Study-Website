ALTER TABLE `documents` ADD `is_visible_to_learners` integer DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE `enrollments` ADD `expires_at` text;--> statement-breakpoint
INSERT OR IGNORE INTO `enrollments` (`user_id`, `course_id`, `enrolled_at`, `expires_at`)
SELECT u.`id`, c.`id`, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), NULL
FROM `users` u CROSS JOIN `courses` c
WHERE u.`role` = 'learner';
