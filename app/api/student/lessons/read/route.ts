import { NextResponse } from 'next/server';
import pool from '@/lib/db';
import { getCurrentUserId, NO_STORE_HEADERS } from '@/lib/auth';
import { getStudentBadgesAndExp } from '@/lib/badges';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  try {
    const userId = await getCurrentUserId('student');
    if (!userId) {
      return NextResponse.json({ error: 'Not authenticated' }, { status: 401, headers: NO_STORE_HEADERS });
    }

    const body = await request.json();
    const lessonId = Number(body?.lessonId ?? 0);
    const markAsRead = body?.isRead !== undefined ? Boolean(body.isRead) : true;

    if (!lessonId) {
      return NextResponse.json({ error: 'Lesson ID is required' }, { status: 400 });
    }

    if (markAsRead) {
      await pool.query(
        `INSERT INTO lesson_reads (lesson_id, student_id)
         VALUES (?, ?)
         ON DUPLICATE KEY UPDATE read_at = CURRENT_TIMESTAMP`,
        [lessonId, userId]
      );
    } else {
      await pool.query(
        `DELETE FROM lesson_reads WHERE lesson_id = ? AND student_id = ?`,
        [lessonId, userId]
      );
    }

    let badgeEval = null;
    try {
      badgeEval = await getStudentBadgesAndExp(userId, { recordStudentLevelUp: true });
    } catch {}

    return NextResponse.json({
      success: true,
      studentId: userId,
      lessonId,
      isRead: markAsRead,
      newlyUnlockedBadges: badgeEval?.newlyUnlocked || [],
      expSummary: badgeEval?.expSummary || null,
      levelUp: badgeEval?.levelUp || null,
    });
  } catch (error: any) {
    console.error('Lesson read status update error:', error);
    return NextResponse.json({ error: error.message || 'Unable to update lesson read status' }, { status: 500 });
  }
}
