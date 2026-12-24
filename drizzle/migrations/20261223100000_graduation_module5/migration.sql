CREATE TABLE `graduations` (
	`id` text PRIMARY KEY,
	`assignment_id` text NOT NULL,
	`status` text DEFAULT 'draft' NOT NULL,
	`report_document_id` text,
	`presentation_document_id` text,
	`repository_url` text,
	`jira_board_url` text,
	`notes` text DEFAULT '' NOT NULL,
	`submitted_by` text,
	`submitted_at` integer,
	`dossier_verified_by` text,
	`dossier_verified_at` integer,
	`dossier_correction_comment` text,
	`scheduled_at` integer,
	`duration_minutes` integer DEFAULT 60 NOT NULL,
	`room` text,
	`deliberation` text,
	`final_grade` real,
	`result` text,
	`published_by` text,
	`published_at` integer,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	CONSTRAINT `graduations_assignment_id_assignments_id_fk` FOREIGN KEY (`assignment_id`) REFERENCES `assignments`(`id`) ON DELETE CASCADE,
	CONSTRAINT `graduations_report_document_id_project_documents_id_fk` FOREIGN KEY (`report_document_id`) REFERENCES `project_documents`(`id`) ON DELETE SET NULL,
	CONSTRAINT `graduations_presentation_document_id_project_documents_id_fk` FOREIGN KEY (`presentation_document_id`) REFERENCES `project_documents`(`id`) ON DELETE SET NULL,
	CONSTRAINT `graduations_submitted_by_users_id_fk` FOREIGN KEY (`submitted_by`) REFERENCES `users`(`id`) ON DELETE SET NULL,
	CONSTRAINT `graduations_dossier_verified_by_users_id_fk` FOREIGN KEY (`dossier_verified_by`) REFERENCES `users`(`id`) ON DELETE SET NULL,
	CONSTRAINT `graduations_published_by_users_id_fk` FOREIGN KEY (`published_by`) REFERENCES `users`(`id`) ON DELETE SET NULL
);
--> statement-breakpoint
CREATE TABLE `graduation_jury_members` (
	`id` text PRIMARY KEY,
	`graduation_id` text NOT NULL,
	`user_id` text NOT NULL,
	`role` text NOT NULL,
	`created_at` integer NOT NULL,
	CONSTRAINT `graduation_jury_members_graduation_id_graduations_id_fk` FOREIGN KEY (`graduation_id`) REFERENCES `graduations`(`id`) ON DELETE CASCADE,
	CONSTRAINT `graduation_jury_members_user_id_users_id_fk` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE `graduation_evaluations` (
	`id` text PRIMARY KEY,
	`graduation_id` text NOT NULL,
	`jury_member_id` text NOT NULL,
	`score` real NOT NULL,
	`appreciation` text NOT NULL,
	`submitted_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	CONSTRAINT `graduation_evaluations_graduation_id_graduations_id_fk` FOREIGN KEY (`graduation_id`) REFERENCES `graduations`(`id`) ON DELETE CASCADE,
	CONSTRAINT `graduation_evaluations_jury_member_id_graduation_jury_members_id_fk` FOREIGN KEY (`jury_member_id`) REFERENCES `graduation_jury_members`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE UNIQUE INDEX `graduations_assignment_id_unique` ON `graduations` (`assignment_id`);--> statement-breakpoint
CREATE INDEX `graduations_status_scheduled_idx` ON `graduations` (`status`,`scheduled_at`);--> statement-breakpoint
CREATE INDEX `graduations_room_scheduled_idx` ON `graduations` (`room`,`scheduled_at`);--> statement-breakpoint
CREATE UNIQUE INDEX `graduation_jury_graduation_user_unique` ON `graduation_jury_members` (`graduation_id`,`user_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `graduation_jury_graduation_role_unique` ON `graduation_jury_members` (`graduation_id`,`role`) WHERE role in ('president', 'supervisor');--> statement-breakpoint
CREATE INDEX `graduation_jury_user_idx` ON `graduation_jury_members` (`user_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `graduation_evaluations_graduation_jury_unique` ON `graduation_evaluations` (`graduation_id`,`jury_member_id`);--> statement-breakpoint
CREATE INDEX `graduation_evaluations_graduation_idx` ON `graduation_evaluations` (`graduation_id`);
