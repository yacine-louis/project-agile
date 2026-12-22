CREATE TABLE `project_milestones` (
	`id` text PRIMARY KEY,
	`assignment_id` text NOT NULL,
	`title` text NOT NULL,
	`description` text DEFAULT '' NOT NULL,
	`due_at` integer NOT NULL,
	`status` text DEFAULT 'not_started' NOT NULL,
	`position` integer DEFAULT 0 NOT NULL,
	`created_by` text NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	CONSTRAINT `fk_project_milestones_assignment_id_assignments_id_fk` FOREIGN KEY (`assignment_id`) REFERENCES `assignments`(`id`) ON DELETE CASCADE,
	CONSTRAINT `fk_project_milestones_created_by_users_id_fk` FOREIGN KEY (`created_by`) REFERENCES `users`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE `project_documents` (
	`id` text PRIMARY KEY,
	`assignment_id` text NOT NULL,
	`milestone_id` text,
	`deliverable_type` text NOT NULL,
	`title` text NOT NULL,
	`version` integer NOT NULL,
	`file_name` text NOT NULL,
	`mime_type` text NOT NULL,
	`file_size` integer NOT NULL,
	`storage_key` text NOT NULL,
	`uploaded_by` text NOT NULL,
	`created_at` integer NOT NULL,
	`review_status` text DEFAULT 'pending' NOT NULL,
	`reviewed_by` text,
	`reviewed_at` integer,
	`review_comment` text,
	CONSTRAINT `fk_project_documents_assignment_id_assignments_id_fk` FOREIGN KEY (`assignment_id`) REFERENCES `assignments`(`id`) ON DELETE CASCADE,
	CONSTRAINT `fk_project_documents_milestone_id_project_milestones_id_fk` FOREIGN KEY (`milestone_id`) REFERENCES `project_milestones`(`id`) ON DELETE SET NULL,
	CONSTRAINT `fk_project_documents_uploaded_by_users_id_fk` FOREIGN KEY (`uploaded_by`) REFERENCES `users`(`id`) ON DELETE CASCADE,
	CONSTRAINT `fk_project_documents_reviewed_by_users_id_fk` FOREIGN KEY (`reviewed_by`) REFERENCES `users`(`id`) ON DELETE SET NULL
);
--> statement-breakpoint
CREATE TABLE `project_meetings` (
	`id` text PRIMARY KEY,
	`assignment_id` text NOT NULL,
	`requested_by` text NOT NULL,
	`requested_at` integer NOT NULL,
	`proposed_at` integer NOT NULL,
	`agenda` text NOT NULL,
	`location` text DEFAULT '' NOT NULL,
	`status` text DEFAULT 'pending' NOT NULL,
	`decided_by` text,
	`decided_at` integer,
	`response_note` text,
	CONSTRAINT `fk_project_meetings_assignment_id_assignments_id_fk` FOREIGN KEY (`assignment_id`) REFERENCES `assignments`(`id`) ON DELETE CASCADE,
	CONSTRAINT `fk_project_meetings_requested_by_users_id_fk` FOREIGN KEY (`requested_by`) REFERENCES `users`(`id`) ON DELETE CASCADE,
	CONSTRAINT `fk_project_meetings_decided_by_users_id_fk` FOREIGN KEY (`decided_by`) REFERENCES `users`(`id`) ON DELETE SET NULL
);
--> statement-breakpoint
CREATE TABLE `project_comments` (
	`id` text PRIMARY KEY,
	`assignment_id` text NOT NULL,
	`author_id` text NOT NULL,
	`document_id` text,
	`body` text NOT NULL,
	`addressed` integer DEFAULT false NOT NULL,
	`addressed_by_id` text,
	`addressed_at` integer,
	`created_at` integer NOT NULL,
	CONSTRAINT `fk_project_comments_assignment_id_assignments_id_fk` FOREIGN KEY (`assignment_id`) REFERENCES `assignments`(`id`) ON DELETE CASCADE,
	CONSTRAINT `fk_project_comments_author_id_users_id_fk` FOREIGN KEY (`author_id`) REFERENCES `users`(`id`) ON DELETE CASCADE,
	CONSTRAINT `fk_project_comments_document_id_project_documents_id_fk` FOREIGN KEY (`document_id`) REFERENCES `project_documents`(`id`) ON DELETE SET NULL,
	CONSTRAINT `fk_project_comments_addressed_by_id_users_id_fk` FOREIGN KEY (`addressed_by_id`) REFERENCES `users`(`id`) ON DELETE SET NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `project_documents_version_unique` ON `project_documents` (`assignment_id`,`deliverable_type`,`version`);--> statement-breakpoint
CREATE INDEX `project_documents_assignment_idx` ON `project_documents` (`assignment_id`);--> statement-breakpoint
CREATE INDEX `project_meetings_assignment_idx` ON `project_meetings` (`assignment_id`);--> statement-breakpoint
CREATE INDEX `project_comments_assignment_idx` ON `project_comments` (`assignment_id`);--> statement-breakpoint
CREATE INDEX `project_milestones_assignment_idx` ON `project_milestones` (`assignment_id`);
