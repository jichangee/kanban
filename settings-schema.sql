-- Schema for User Settings

-- Create the user_settings table
CREATE TABLE "user_settings" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "userId" TEXT NOT NULL UNIQUE,
  "backgroundType" TEXT DEFAULT 'color',  -- 'color' or 'image'
  "backgroundColor" TEXT DEFAULT '#0079bf',
  "backgroundImage" TEXT,  -- URL or base64 encoded image
  "hiddenColumnIds" TEXT[] DEFAULT '{}',  -- Array of hidden column IDs
  "createdAt" TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "user_settings_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE
);

-- Create index for faster lookups
CREATE INDEX "user_settings_userId_idx" ON "user_settings"("userId");
