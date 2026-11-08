-- Login Logs Table Schema
CREATE TABLE IF NOT EXISTS `login_logs` (
  `id` INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
  `user_id` INT NULL,
  `username` VARCHAR(100) NULL,
  `device` VARCHAR(100) NULL,
  `devicename` VARCHAR(255) NULL,
  `devicetype` VARCHAR(100) NULL,
  `deviceid` VARCHAR(255) NULL,
  `ip` VARCHAR(100) NULL,
  `latitude` VARCHAR(50) NULL,
  `longitude` VARCHAR(50) NULL,
  `city` VARCHAR(100) NULL,
  `country` VARCHAR(100) NULL,
  `login_date` DATETIME DEFAULT CURRENT_TIMESTAMP,
  `date_created` DATETIME DEFAULT CURRENT_TIMESTAMP,
  INDEX `idx_user_id` (`user_id`),
  INDEX `idx_username` (`username`),
  INDEX `idx_login_date` (`login_date`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
