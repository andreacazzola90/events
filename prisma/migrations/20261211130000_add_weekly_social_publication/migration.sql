ALTER TABLE "InstagramScanConnection"
  ADD COLUMN "facebookPageId" TEXT,
  ADD COLUMN "facebookPageName" TEXT,
  ADD COLUMN "pagesManagePostsGranted" BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE "InstagramStorySettings"
  ADD COLUMN "lastPublicationKey" TEXT,
  ADD COLUMN "lastInstagramPostId" TEXT,
  ADD COLUMN "lastFacebookPostId" TEXT,
  ADD COLUMN "lastInstagramStoryId" TEXT;
