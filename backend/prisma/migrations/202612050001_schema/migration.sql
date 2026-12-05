-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "Role" AS ENUM ('ADMIN', 'CONTRACTOR', 'ENGINEER', 'PROJECT_MANAGER');

-- CreateEnum
CREATE TYPE "RevisionStatus" AS ENUM ('DRAFT', 'SUBMITTED', 'SCHEDULED', 'INSPECTED', 'APPROVED', 'REJECTED', 'PARTLY_APPROVED');

-- CreateEnum
CREATE TYPE "SegmentState" AS ENUM ('DRAFT', 'PENDING', 'APPROVED', 'REJECTED');

-- CreateTable
CREATE TABLE "Organisation" (
    "id" SERIAL NOT NULL,
    "name" TEXT NOT NULL,

    CONSTRAINT "Organisation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "User" (
    "id" SERIAL NOT NULL,
    "email" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "role" "Role" NOT NULL,
    "organisationId" INTEGER,

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Package" (
    "id" SERIAL NOT NULL,
    "code" TEXT NOT NULL,
    "lengthM" INTEGER NOT NULL DEFAULT 20000,

    CONSTRAINT "Package_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PackageMember" (
    "packageId" INTEGER NOT NULL,
    "userId" INTEGER NOT NULL,

    CONSTRAINT "PackageMember_pkey" PRIMARY KEY ("packageId","userId")
);

-- CreateTable
CREATE TABLE "Layer" (
    "id" SERIAL NOT NULL,
    "name" TEXT NOT NULL,
    "position" INTEGER NOT NULL,

    CONSTRAINT "Layer_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RfiCounter" (
    "packageId" INTEGER NOT NULL,
    "layerId" INTEGER NOT NULL,
    "lastNo" INTEGER NOT NULL,

    CONSTRAINT "RfiCounter_pkey" PRIMARY KEY ("packageId","layerId")
);

-- CreateTable
CREATE TABLE "Rfi" (
    "id" SERIAL NOT NULL,
    "number" TEXT NOT NULL,
    "packageId" INTEGER NOT NULL,
    "layerId" INTEGER NOT NULL,
    "organisationId" INTEGER NOT NULL,

    CONSTRAINT "Rfi_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RfiRevision" (
    "id" SERIAL NOT NULL,
    "rfiId" INTEGER NOT NULL,
    "packageId" INTEGER NOT NULL,
    "layerId" INTEGER NOT NULL,
    "revisionNo" INTEGER NOT NULL DEFAULT 0,
    "version" INTEGER NOT NULL DEFAULT 0,
    "status" "RevisionStatus" NOT NULL DEFAULT 'DRAFT',
    "requestedRanges" JSONB NOT NULL,
    "description" TEXT NOT NULL,
    "submittedAt" TIMESTAMPTZ(3),
    "scheduledAt" TIMESTAMPTZ(3),
    "inspectedAt" TIMESTAMPTZ(3),
    "decidedAt" TIMESTAMPTZ(3),
    "decisionReason" TEXT,

    CONSTRAINT "RfiRevision_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Segment" (
    "id" SERIAL NOT NULL,
    "revisionId" INTEGER NOT NULL,
    "packageId" INTEGER NOT NULL,
    "layerId" INTEGER NOT NULL,
    "startM" INTEGER NOT NULL,
    "endM" INTEGER NOT NULL,
    "state" "SegmentState" NOT NULL,
    "approvedAt" TIMESTAMPTZ(3),

    CONSTRAINT "Segment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MonthlyPlan" (
    "id" SERIAL NOT NULL,
    "packageId" INTEGER NOT NULL,
    "layerId" INTEGER NOT NULL,
    "month" DATE NOT NULL,
    "plannedKm" DECIMAL(6,3) NOT NULL,

    CONSTRAINT "MonthlyPlan_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AuditLog" (
    "id" SERIAL NOT NULL,
    "actorId" INTEGER NOT NULL,
    "entity" TEXT NOT NULL,
    "entityId" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "oldValue" JSONB,
    "newValue" JSONB,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AuditLog_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Organisation_name_key" ON "Organisation"("name");

-- CreateIndex
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");

-- CreateIndex
CREATE UNIQUE INDEX "Package_code_key" ON "Package"("code");

-- CreateIndex
CREATE UNIQUE INDEX "Layer_name_key" ON "Layer"("name");

-- CreateIndex
CREATE UNIQUE INDEX "Layer_position_key" ON "Layer"("position");

-- CreateIndex
CREATE UNIQUE INDEX "Rfi_number_key" ON "Rfi"("number");

-- CreateIndex
CREATE INDEX "Rfi_packageId_organisationId_idx" ON "Rfi"("packageId", "organisationId");

-- CreateIndex
CREATE UNIQUE INDEX "Rfi_id_packageId_layerId_key" ON "Rfi"("id", "packageId", "layerId");

-- CreateIndex
CREATE UNIQUE INDEX "RfiRevision_rfiId_revisionNo_key" ON "RfiRevision"("rfiId", "revisionNo");

-- CreateIndex
CREATE UNIQUE INDEX "RfiRevision_id_packageId_layerId_key" ON "RfiRevision"("id", "packageId", "layerId");

-- CreateIndex
CREATE INDEX "Segment_revisionId_idx" ON "Segment"("revisionId");

-- CreateIndex
CREATE UNIQUE INDEX "MonthlyPlan_packageId_layerId_month_key" ON "MonthlyPlan"("packageId", "layerId", "month");

-- AddForeignKey
ALTER TABLE "User" ADD CONSTRAINT "User_organisationId_fkey" FOREIGN KEY ("organisationId") REFERENCES "Organisation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PackageMember" ADD CONSTRAINT "PackageMember_packageId_fkey" FOREIGN KEY ("packageId") REFERENCES "Package"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PackageMember" ADD CONSTRAINT "PackageMember_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RfiCounter" ADD CONSTRAINT "RfiCounter_packageId_fkey" FOREIGN KEY ("packageId") REFERENCES "Package"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RfiCounter" ADD CONSTRAINT "RfiCounter_layerId_fkey" FOREIGN KEY ("layerId") REFERENCES "Layer"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Rfi" ADD CONSTRAINT "Rfi_packageId_fkey" FOREIGN KEY ("packageId") REFERENCES "Package"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Rfi" ADD CONSTRAINT "Rfi_layerId_fkey" FOREIGN KEY ("layerId") REFERENCES "Layer"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Rfi" ADD CONSTRAINT "Rfi_organisationId_fkey" FOREIGN KEY ("organisationId") REFERENCES "Organisation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RfiRevision" ADD CONSTRAINT "RfiRevision_rfiId_packageId_layerId_fkey" FOREIGN KEY ("rfiId", "packageId", "layerId") REFERENCES "Rfi"("id", "packageId", "layerId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Segment" ADD CONSTRAINT "Segment_revisionId_packageId_layerId_fkey" FOREIGN KEY ("revisionId", "packageId", "layerId") REFERENCES "RfiRevision"("id", "packageId", "layerId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MonthlyPlan" ADD CONSTRAINT "MonthlyPlan_packageId_fkey" FOREIGN KEY ("packageId") REFERENCES "Package"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MonthlyPlan" ADD CONSTRAINT "MonthlyPlan_layerId_fkey" FOREIGN KEY ("layerId") REFERENCES "Layer"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AuditLog" ADD CONSTRAINT "AuditLog_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
