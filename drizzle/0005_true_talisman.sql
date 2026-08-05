CREATE TABLE `question_bank_items` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`course_id` integer NOT NULL,
	`chapter_id` integer,
	`prompt` text NOT NULL,
	`explanation` text DEFAULT '' NOT NULL,
	`source_document_id` text,
	`source_page` integer,
	`source_number` integer,
	`confidence` integer DEFAULT 100 NOT NULL,
	`review_status` text DEFAULT 'ready' NOT NULL,
	`warnings` text DEFAULT '[]' NOT NULL,
	`import_job_id` text,
	`import_position` integer,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`course_id`) REFERENCES `courses`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`chapter_id`) REFERENCES `chapters`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`source_document_id`) REFERENCES `documents`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `idx_question_bank_course_chapter` ON `question_bank_items` (`course_id`,`chapter_id`);--> statement-breakpoint
CREATE INDEX `idx_question_bank_import_position` ON `question_bank_items` (`import_job_id`,`import_position`);--> statement-breakpoint
CREATE TABLE `question_bank_options` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`bank_question_id` integer NOT NULL,
	`content` text NOT NULL,
	`is_correct` integer DEFAULT false NOT NULL,
	`position` integer DEFAULT 0 NOT NULL,
	FOREIGN KEY (`bank_question_id`) REFERENCES `question_bank_items`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `idx_question_bank_options_question` ON `question_bank_options` (`bank_question_id`);--> statement-breakpoint
ALTER TABLE `course_questions` ADD `bank_question_id` integer REFERENCES question_bank_items(id);--> statement-breakpoint
ALTER TABLE `course_questions` ADD `chapter_id` integer REFERENCES chapters(id);--> statement-breakpoint
ALTER TABLE `course_quizzes` ADD `kind` text DEFAULT 'manual' NOT NULL;--> statement-breakpoint
ALTER TABLE `course_quizzes` ADD `created_by` text REFERENCES users(id);--> statement-breakpoint
ALTER TABLE `course_quizzes` ADD `duration_minutes` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
INSERT INTO `chapters` (`course_id`, `title`, `position`)
SELECT c.`id`, 'Chưa phân chương', COALESCE((SELECT MAX(ch.`position`) + 1 FROM `chapters` ch WHERE ch.`course_id` = c.`id`), 0)
FROM `courses` c
WHERE EXISTS (
  SELECT 1 FROM `course_questions` cq
  JOIN `course_quizzes` q ON q.`id` = cq.`quiz_id`
  WHERE q.`course_id` = c.`id`
)
AND NOT EXISTS (
  SELECT 1 FROM `chapters` ch WHERE ch.`course_id` = c.`id` AND ch.`title` = 'Chưa phân chương'
);--> statement-breakpoint
INSERT INTO `question_bank_items` (
  `course_id`, `chapter_id`, `prompt`, `explanation`, `source_document_id`, `source_page`,
  `source_number`, `confidence`, `review_status`, `warnings`, `import_job_id`, `import_position`,
  `created_at`, `updated_at`
)
SELECT q.`course_id`, ch.`id`, cq.`prompt`, cq.`explanation`, cq.`source_document_id`, cq.`source_page`,
       cq.`source_number`, cq.`confidence`, cq.`review_status`, cq.`warnings`,
       'legacy-question:' || cq.`id`, cq.`position`, q.`created_at`, q.`updated_at`
FROM `course_questions` cq
JOIN `course_quizzes` q ON q.`id` = cq.`quiz_id`
JOIN `chapters` ch ON ch.`course_id` = q.`course_id` AND ch.`title` = 'Chưa phân chương'
WHERE cq.`bank_question_id` IS NULL;--> statement-breakpoint
INSERT INTO `question_bank_options` (`bank_question_id`, `content`, `is_correct`, `position`)
SELECT b.`id`, o.`content`, o.`is_correct`, o.`position`
FROM `course_questions` cq
JOIN `question_bank_items` b ON b.`import_job_id` = 'legacy-question:' || cq.`id`
JOIN `course_answer_options` o ON o.`question_id` = cq.`id`;--> statement-breakpoint
UPDATE `course_questions`
SET `bank_question_id` = (
      SELECT b.`id` FROM `question_bank_items` b WHERE b.`import_job_id` = 'legacy-question:' || `course_questions`.`id`
    ),
    `chapter_id` = COALESCE(`chapter_id`, (
      SELECT ch.`id` FROM `chapters` ch
      JOIN `course_quizzes` q ON q.`course_id` = ch.`course_id`
      WHERE q.`id` = `course_questions`.`quiz_id` AND ch.`title` = 'Chưa phân chương' LIMIT 1
    ))
WHERE `bank_question_id` IS NULL;--> statement-breakpoint
UPDATE `course_quizzes`
SET `kind` = 'full',
    `created_by` = COALESCE(`created_by`, (SELECT j.`created_by` FROM `quiz_import_jobs` j WHERE j.`quiz_id` = `course_quizzes`.`id` LIMIT 1))
WHERE `source_document_id` IS NOT NULL;
