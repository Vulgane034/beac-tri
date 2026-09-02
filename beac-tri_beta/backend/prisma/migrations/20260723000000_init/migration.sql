-- CreateTable
CREATE TABLE `auditlog` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `userId` INTEGER NULL,
    `username` VARCHAR(191) NOT NULL DEFAULT '',
    `role` VARCHAR(191) NOT NULL DEFAULT '',
    `action` VARCHAR(191) NOT NULL,
    `entity` VARCHAR(191) NOT NULL DEFAULT '',
    `detail` TEXT NOT NULL,
    `ip` VARCHAR(191) NOT NULL DEFAULT '',
    `method` VARCHAR(191) NOT NULL DEFAULT '',
    `path` VARCHAR(191) NOT NULL DEFAULT '',
    `status` INTEGER NOT NULL DEFAULT 200,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `prevHash` VARCHAR(191) NOT NULL DEFAULT '',
    `hash` VARCHAR(191) NOT NULL DEFAULT '',

    INDEX `auditlog_username_idx`(`username`),
    INDEX `auditlog_createdAt_idx`(`createdAt`),
    INDEX `auditlog_action_idx`(`action`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `absence` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `agentId` INTEGER NOT NULL,
    `motif` VARCHAR(191) NOT NULL,
    `debutAt` DATETIME(3) NOT NULL,
    `finAt` DATETIME(3) NOT NULL,
    `minutes` INTEGER NOT NULL DEFAULT 0,
    `jours` INTEGER NOT NULL DEFAULT 0,
    `comment` VARCHAR(191) NOT NULL DEFAULT '',
    `createdBy` INTEGER NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `Absence_agentId_fkey`(`agentId`),
    INDEX `absence_debutAt_idx`(`debutAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `agent` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `matricule` VARCHAR(191) NOT NULL,
    `fullName` VARCHAR(191) NOT NULL,
    `grade` VARCHAR(191) NOT NULL,
    `function` VARCHAR(191) NOT NULL,
    `cell` VARCHAR(191) NOT NULL,
    `centre` VARCHAR(191) NOT NULL DEFAULT '',
    `isActive` BOOLEAN NOT NULL DEFAULT true,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `Agent_matricule_key`(`matricule`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `calculationsetting` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `key` VARCHAR(191) NOT NULL,
    `value` VARCHAR(191) NOT NULL,
    `description` VARCHAR(191) NOT NULL DEFAULT '',
    `updatedAt` DATETIME(3) NOT NULL,
    `updatedBy` INTEGER NULL,

    UNIQUE INDEX `CalculationSetting_key_key`(`key`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `dailyentry` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `workDayId` INTEGER NOT NULL,
    `agentId` INTEGER NOT NULL,
    `recognized` INTEGER NOT NULL DEFAULT 0,
    `sortedState` INTEGER NOT NULL DEFAULT 0,
    `qualityManual` INTEGER NOT NULL DEFAULT 0,
    `qualityMachine` INTEGER NOT NULL DEFAULT 0,
    `controlManual` INTEGER NOT NULL DEFAULT 0,
    `controlMachine` INTEGER NOT NULL DEFAULT 0,
    `otherActivitiesHours` DOUBLE NOT NULL DEFAULT 0,
    `machineActivitiesHours` DOUBLE NOT NULL DEFAULT 0,
    `annualLeaveHours` DOUBLE NOT NULL DEFAULT 0,
    `legalLeaveHours` DOUBLE NOT NULL DEFAULT 0,
    `sickLeaveHours` DOUBLE NOT NULL DEFAULT 0,
    `permissionsDelayHours` DOUBLE NOT NULL DEFAULT 0,
    `legalHours` DOUBLE NOT NULL DEFAULT 8,
    `notes` VARCHAR(191) NOT NULL DEFAULT '',
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `DailyEntry_agentId_fkey`(`agentId`),
    UNIQUE INDEX `DailyEntry_workDayId_agentId_key`(`workDayId`, `agentId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `differenceagent` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `workDayId` INTEGER NOT NULL,
    `agentId` INTEGER NOT NULL,
    `minus10000` INTEGER NOT NULL DEFAULT 0,
    `minus5000` INTEGER NOT NULL DEFAULT 0,
    `minus2000` INTEGER NOT NULL DEFAULT 0,
    `minus1000` INTEGER NOT NULL DEFAULT 0,
    `minus500` INTEGER NOT NULL DEFAULT 0,
    `plus10000` INTEGER NOT NULL DEFAULT 0,
    `plus5000` INTEGER NOT NULL DEFAULT 0,
    `plus2000` INTEGER NOT NULL DEFAULT 0,
    `plus1000` INTEGER NOT NULL DEFAULT 0,
    `plus500` INTEGER NOT NULL DEFAULT 0,
    `notes` VARCHAR(191) NOT NULL DEFAULT '',
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `DifferenceAgent_agentId_fkey`(`agentId`),
    UNIQUE INDEX `DifferenceAgent_workDayId_agentId_key`(`workDayId`, `agentId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `differenceestablishment` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `workDayId` INTEGER NOT NULL,
    `establishmentId` INTEGER NOT NULL,
    `nbDifferences` INTEGER NOT NULL DEFAULT 0,
    `nbBillets` INTEGER NOT NULL DEFAULT 0,
    `minus10000` INTEGER NOT NULL DEFAULT 0,
    `minus5000` INTEGER NOT NULL DEFAULT 0,
    `minus2000` INTEGER NOT NULL DEFAULT 0,
    `minus1000` INTEGER NOT NULL DEFAULT 0,
    `minus500` INTEGER NOT NULL DEFAULT 0,
    `faux10000` INTEGER NOT NULL DEFAULT 0,
    `faux5000` INTEGER NOT NULL DEFAULT 0,
    `faux2000` INTEGER NOT NULL DEFAULT 0,
    `faux1000` INTEGER NOT NULL DEFAULT 0,
    `faux500` INTEGER NOT NULL DEFAULT 0,
    `nonEch10000` INTEGER NOT NULL DEFAULT 0,
    `nonEch5000` INTEGER NOT NULL DEFAULT 0,
    `nonEch2000` INTEGER NOT NULL DEFAULT 0,
    `nonEch1000` INTEGER NOT NULL DEFAULT 0,
    `nonEch500` INTEGER NOT NULL DEFAULT 0,
    `plus10000` INTEGER NOT NULL DEFAULT 0,
    `plus5000` INTEGER NOT NULL DEFAULT 0,
    `plus2000` INTEGER NOT NULL DEFAULT 0,
    `plus1000` INTEGER NOT NULL DEFAULT 0,
    `plus500` INTEGER NOT NULL DEFAULT 0,
    `valeurFaciale` INTEGER NOT NULL DEFAULT 0,
    `solde` INTEGER NOT NULL DEFAULT 0,
    `notes` VARCHAR(191) NOT NULL DEFAULT '',
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `DifferenceEstablishment_establishmentId_fkey`(`establishmentId`),
    UNIQUE INDEX `DifferenceEstablishment_workDayId_establishmentId_key`(`workDayId`, `establishmentId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `establishment` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `name` VARCHAR(191) NOT NULL,
    `isActive` BOOLEAN NOT NULL DEFAULT true,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `Establishment_name_key`(`name`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `machine` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `code` VARCHAR(191) NOT NULL,
    `immatriculation` VARCHAR(191) NOT NULL DEFAULT '',
    `type` VARCHAR(191) NOT NULL,
    `coupurePrincipale` VARCHAR(191) NOT NULL DEFAULT '',
    `vitesseParSeconde` DOUBLE NOT NULL DEFAULT 0,
    `capaciteMax` INTEGER NOT NULL DEFAULT 0,
    `objective` INTEGER NOT NULL DEFAULT 0,
    `isActive` BOOLEAN NOT NULL DEFAULT true,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `Machine_code_key`(`code`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `machineusage` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `workDayId` INTEGER NOT NULL,
    `machineId` INTEGER NOT NULL,
    `bills10000` INTEGER NOT NULL DEFAULT 0,
    `bills5000` INTEGER NOT NULL DEFAULT 0,
    `bills2000` INTEGER NOT NULL DEFAULT 0,
    `bills1000` INTEGER NOT NULL DEFAULT 0,
    `bills500` INTEGER NOT NULL DEFAULT 0,
    `usageHours` DOUBLE NOT NULL DEFAULT 0,
    `downHours` DOUBLE NOT NULL DEFAULT 0,
    `rejects` INTEGER NOT NULL DEFAULT 0,
    `pannes` INTEGER NOT NULL DEFAULT 0,
    `notes` VARCHAR(191) NOT NULL DEFAULT '',
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `MachineUsage_machineId_fkey`(`machineId`),
    UNIQUE INDEX `MachineUsage_workDayId_machineId_key`(`workDayId`, `machineId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `scanupload` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `filename` VARCHAR(191) NOT NULL,
    `originalName` VARCHAR(191) NOT NULL,
    `mimeType` VARCHAR(191) NOT NULL,
    `targetType` VARCHAR(191) NOT NULL,
    `workDayId` INTEGER NULL,
    `status` ENUM('PENDING', 'PROCESSING', 'PROCESSED', 'ERROR') NOT NULL DEFAULT 'PENDING',
    `extractedJson` VARCHAR(191) NULL,
    `errorMsg` VARCHAR(191) NULL,
    `createdBy` INTEGER NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `ScanUpload_workDayId_fkey`(`workDayId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `user` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `username` VARCHAR(191) NOT NULL,
    `fullName` VARCHAR(191) NOT NULL,
    `passwordHash` VARCHAR(191) NOT NULL,
    `role` ENUM('ADMIN', 'SUPERVISOR', 'DATA_ENTRY', 'VIEWER') NOT NULL DEFAULT 'DATA_ENTRY',
    `isActive` BOOLEAN NOT NULL DEFAULT true,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `User_username_key`(`username`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `workday` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `workDate` DATETIME(3) NOT NULL,
    `status` ENUM('OPEN', 'IN_PROGRESS', 'VALIDATED', 'CLOSED') NOT NULL DEFAULT 'OPEN',
    `workMonthId` INTEGER NOT NULL,
    `validatedAt` DATETIME(3) NULL,
    `validatedBy` INTEGER NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `WorkDay_workMonthId_fkey`(`workMonthId`),
    INDEX `workday_workDate_idx`(`workDate`),
    UNIQUE INDEX `WorkDay_workMonthId_workDate_key`(`workMonthId`, `workDate`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `workmonth` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `label` VARCHAR(191) NOT NULL,
    `year` INTEGER NOT NULL,
    `month` INTEGER NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `WorkMonth_year_month_key`(`year`, `month`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `absence` ADD CONSTRAINT `Absence_agentId_fkey` FOREIGN KEY (`agentId`) REFERENCES `agent`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `dailyentry` ADD CONSTRAINT `DailyEntry_agentId_fkey` FOREIGN KEY (`agentId`) REFERENCES `agent`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `dailyentry` ADD CONSTRAINT `DailyEntry_workDayId_fkey` FOREIGN KEY (`workDayId`) REFERENCES `workday`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `differenceagent` ADD CONSTRAINT `DifferenceAgent_agentId_fkey` FOREIGN KEY (`agentId`) REFERENCES `agent`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `differenceagent` ADD CONSTRAINT `DifferenceAgent_workDayId_fkey` FOREIGN KEY (`workDayId`) REFERENCES `workday`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `differenceestablishment` ADD CONSTRAINT `DifferenceEstablishment_establishmentId_fkey` FOREIGN KEY (`establishmentId`) REFERENCES `establishment`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `differenceestablishment` ADD CONSTRAINT `DifferenceEstablishment_workDayId_fkey` FOREIGN KEY (`workDayId`) REFERENCES `workday`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `machineusage` ADD CONSTRAINT `MachineUsage_machineId_fkey` FOREIGN KEY (`machineId`) REFERENCES `machine`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `machineusage` ADD CONSTRAINT `MachineUsage_workDayId_fkey` FOREIGN KEY (`workDayId`) REFERENCES `workday`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `scanupload` ADD CONSTRAINT `ScanUpload_workDayId_fkey` FOREIGN KEY (`workDayId`) REFERENCES `workday`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `workday` ADD CONSTRAINT `WorkDay_workMonthId_fkey` FOREIGN KEY (`workMonthId`) REFERENCES `workmonth`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

