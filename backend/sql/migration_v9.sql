-- Migration File v9 for KSPPS BMT HIRA
-- Description: Adds 'user_id' column to 'nasabah' table so each marketing user owns their own anggota data

USE `bmt_hira`;

ALTER TABLE `nasabah`
  ADD COLUMN `user_id` INT DEFAULT NULL AFTER `id`,
  ADD INDEX `idx_nasabah_user_id` (`user_id`),
  ADD CONSTRAINT `fk_nasabah_user` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE SET NULL;

-- End of Migration v9
