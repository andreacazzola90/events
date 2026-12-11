ALTER TABLE "InstagramStorySettings"
  ADD COLUMN "selectedInstagramScanUserId" INTEGER;

ALTER TABLE "InstagramStorySettings"
  ADD COLUMN "selectedInstagramScanIgUserId" TEXT;

ALTER TABLE "InstagramScanConnection"
  ADD COLUMN "instagramContentPublishGranted" BOOLEAN NOT NULL DEFAULT false;
