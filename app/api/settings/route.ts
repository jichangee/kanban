import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth/next';
import { authOptions } from '@/lib/auth';
import { db } from '@/lib/db';
import { createId } from '@paralleldrive/cuid2';
import { UserSettings } from '@/types/kanban';

// 确保 user_settings 表存在
async function ensureUserSettingsTable() {
  await db.query(`
    CREATE TABLE IF NOT EXISTS "user_settings" (
      "id" TEXT NOT NULL PRIMARY KEY,
      "userId" TEXT NOT NULL UNIQUE,
      "backgroundType" TEXT DEFAULT 'color',
      "backgroundColor" TEXT DEFAULT '#0079bf',
      "backgroundImage" TEXT,
      "hiddenColumnIds" TEXT[] DEFAULT '{}',
      "createdAt" TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
      "updatedAt" TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
      CONSTRAINT "user_settings_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE
    )
  `);
  
  // 创建索引（如果不存在）
  await db.query(`
    CREATE INDEX IF NOT EXISTS "user_settings_userId_idx" ON "user_settings"("userId")
  `);
}

// 获取用户设置
export async function GET() {
  try {
    const session = await getServerSession(authOptions);

    if (!session || !session.user || !(session.user as any).id) {
      return new NextResponse('Unauthorized', { status: 401 });
    }

    const userId = (session.user as any).id;

    // 确保表存在
    await ensureUserSettingsTable();

    // 查询用户设置
    const result = await db.query(
      'SELECT * FROM "user_settings" WHERE "userId" = $1',
      [userId]
    );

    // 如果没有设置，返回默认值
    if (result.rows.length === 0) {
      const defaultSettings: Omit<UserSettings, 'id'> = {
        userId,
        backgroundType: 'color',
        backgroundColor: '#0079bf',
        backgroundImage: null,
        hiddenColumnIds: [],
      };
      return NextResponse.json(defaultSettings);
    }

    const settings = result.rows[0];
    return NextResponse.json({
      id: settings.id,
      userId: settings.userId,
      backgroundType: settings.backgroundType,
      backgroundColor: settings.backgroundColor,
      backgroundImage: settings.backgroundImage,
      hiddenColumnIds: settings.hiddenColumnIds || [],
    });
  } catch (error) {
    console.error('[GET_SETTINGS_API_ERROR]', error);
    return new NextResponse('Internal Server Error', { status: 500 });
  }
}

// 更新用户设置
export async function PUT(req: Request) {
  try {
    const session = await getServerSession(authOptions);

    if (!session || !session.user || !(session.user as any).id) {
      return new NextResponse('Unauthorized', { status: 401 });
    }

    const userId = (session.user as any).id;
    const body = await req.json();

    const {
      backgroundType,
      backgroundColor,
      backgroundImage,
      hiddenColumnIds,
    } = body;

    // 确保表存在
    await ensureUserSettingsTable();

    // 检查是否已存在设置
    const existing = await db.query(
      'SELECT id FROM "user_settings" WHERE "userId" = $1',
      [userId]
    );

    if (existing.rows.length === 0) {
      // 创建新设置
      const newId = createId();
      await db.query(
        `INSERT INTO "user_settings" (id, "userId", "backgroundType", "backgroundColor", "backgroundImage", "hiddenColumnIds", "updatedAt")
         VALUES ($1, $2, $3, $4, $5, $6, CURRENT_TIMESTAMP)`,
        [
          newId,
          userId,
          backgroundType || 'color',
          backgroundColor || '#0079bf',
          backgroundImage || null,
          hiddenColumnIds || [],
        ]
      );
    } else {
      // 更新现有设置
      await db.query(
        `UPDATE "user_settings" 
         SET "backgroundType" = COALESCE($1, "backgroundType"),
             "backgroundColor" = COALESCE($2, "backgroundColor"),
             "backgroundImage" = $3,
             "hiddenColumnIds" = COALESCE($4, "hiddenColumnIds"),
             "updatedAt" = CURRENT_TIMESTAMP
         WHERE "userId" = $5`,
        [
          backgroundType,
          backgroundColor,
          backgroundImage,
          hiddenColumnIds,
          userId,
        ]
      );
    }

    // 返回更新后的设置
    const result = await db.query(
      'SELECT * FROM "user_settings" WHERE "userId" = $1',
      [userId]
    );

    const settings = result.rows[0];
    return NextResponse.json({
      id: settings.id,
      userId: settings.userId,
      backgroundType: settings.backgroundType,
      backgroundColor: settings.backgroundColor,
      backgroundImage: settings.backgroundImage,
      hiddenColumnIds: settings.hiddenColumnIds || [],
    });
  } catch (error) {
    console.error('[PUT_SETTINGS_API_ERROR]', error);
    return new NextResponse('Internal Server Error', { status: 500 });
  }
}
