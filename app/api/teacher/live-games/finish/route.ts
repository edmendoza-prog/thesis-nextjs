import { NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth';
import { recordFinishedLiveGameToGrades, type ParticipantScoreInput } from '@/lib/liveGameGrades';
import type { ParticipationMode, ScoredTeamInput } from '@/lib/liveGameTeams';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  try {
    const user = await getCurrentUser('teacher');
    if (!user || (user.role !== 'teacher' && user.role !== 'admin')) {
      return NextResponse.json({ error: 'Not authenticated or unauthorized' }, { status: 401 });
    }

    const body = await request.json();
    const gameId = body?.gameId ? Number(body.gameId) : undefined;
    const classId = body?.classId ? Number(body.classId) : undefined;
    const setId = body?.setId ? String(body.setId).trim() : undefined;
    const setTitle = body?.setTitle ? String(body.setTitle).trim() : undefined;
    const maxPoints = Number(body?.maxPoints ?? 0);
    const rawGameType = String(body?.gameType ?? 'team').toLowerCase();
    const gameType = (['quiz', 'challenge', 'race', 'team'].includes(rawGameType)
      ? rawGameType
      : 'team') as 'quiz' | 'challenge' | 'race' | 'team';
    const participationMode: ParticipationMode | undefined =
      body?.participationMode === 'individual'
        ? 'individual'
        : body?.participationMode === 'teams'
        ? 'teams'
        : undefined;

    if (!Number.isFinite(maxPoints) || maxPoints <= 0) {
      return NextResponse.json({ error: 'maxPoints must be greater than 0' }, { status: 400 });
    }

    let participantScores: ParticipantScoreInput[] | undefined;
    if (Array.isArray(body?.scores)) {
      participantScores = body.scores
        .map((item: any) => ({
          studentId: Number(item?.studentId ?? 0),
          score: Number(item?.score ?? 0),
        }))
        .filter((item: ParticipantScoreInput) => item.studentId > 0 && Number.isFinite(item.score));
    }

    let teams: ScoredTeamInput[] | undefined;
    if (Array.isArray(body?.teams)) {
      teams = body.teams.map((t: any, idx: number) => ({
        id: String(t?.id || `team-${idx + 1}`),
        name: String(t?.name || `Team ${idx + 1}`),
        color: t?.color ? String(t.color) : undefined,
        score: Number(t?.score ?? 0),
        memberIds: Array.isArray(t?.memberIds)
          ? t.memberIds.map((m: unknown) => Number(m)).filter((n: number) => Number.isFinite(n) && n > 0)
          : [],
      }));
    }

    const summary = await recordFinishedLiveGameToGrades({
      teacherUserId: user.id,
      isAdmin: user.role === 'admin',
      gameId,
      classId,
      setId,
      setTitle,
      gameType,
      participationMode,
      teams,
      maxPoints,
      participantScores,
    });

    return NextResponse.json({
      success: true,
      ...summary,
    });
  } catch (error: any) {
    console.error('Live game finish grade sync error:', error);
    return NextResponse.json(
      { error: error?.message || 'Unable to record live game grades' },
      { status: 500 }
    );
  }
}
