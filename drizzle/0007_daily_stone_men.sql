ALTER TABLE `course_quizzes` ADD `is_archived` integer DEFAULT false NOT NULL;--> statement-breakpoint
UPDATE `course_quizzes`
SET `is_archived` = 1
WHERE `kind` = 'full'
  AND `source_document_id` IS NOT NULL
  AND EXISTS (
    SELECT 1 FROM `quiz_import_jobs` successful
    WHERE successful.`document_id` = `course_quizzes`.`source_document_id`
      AND successful.`status` = 'review'
  )
  AND `id` != (
    SELECT latest.`quiz_id` FROM `quiz_import_jobs` latest
    WHERE latest.`document_id` = `course_quizzes`.`source_document_id`
      AND latest.`status` = 'review'
    ORDER BY latest.`created_at` DESC, latest.`quiz_id` DESC
    LIMIT 1
  );--> statement-breakpoint
UPDATE `course_questions`
SET `bank_question_id` = NULL
WHERE `bank_question_id` IN (
  SELECT bank.`id` FROM `question_bank_items` bank
  WHERE bank.`source_document_id` IS NOT NULL
    AND bank.`import_job_id` IN (SELECT `id` FROM `quiz_import_jobs`)
    AND EXISTS (
      SELECT 1 FROM `quiz_import_jobs` successful
      WHERE successful.`document_id` = bank.`source_document_id`
        AND successful.`status` = 'review'
    )
    AND bank.`import_job_id` != (
      SELECT latest.`id` FROM `quiz_import_jobs` latest
      WHERE latest.`document_id` = bank.`source_document_id`
        AND latest.`status` = 'review'
      ORDER BY latest.`created_at` DESC, latest.`quiz_id` DESC
      LIMIT 1
    )
);--> statement-breakpoint
DELETE FROM `question_bank_items`
WHERE `source_document_id` IS NOT NULL
  AND `import_job_id` IN (SELECT `id` FROM `quiz_import_jobs`)
  AND EXISTS (
    SELECT 1 FROM `quiz_import_jobs` successful
    WHERE successful.`document_id` = `question_bank_items`.`source_document_id`
      AND successful.`status` = 'review'
  )
  AND `import_job_id` != (
    SELECT latest.`id` FROM `quiz_import_jobs` latest
    WHERE latest.`document_id` = `question_bank_items`.`source_document_id`
      AND latest.`status` = 'review'
    ORDER BY latest.`created_at` DESC, latest.`quiz_id` DESC
    LIMIT 1
  );
