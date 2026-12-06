import pool from '@/lib/db';
import {
  distributeTeamScoresToMembers,
  type ParticipationMode,
  type ScoredTeamInput,
} from '@/lib/liveGameTeams';

const globalForLiveGameSchema = globalThis as unknown as {
  __liveGameSchemaChecked?: boolean;
  __liveGameSchemaPromise?: Promise<void> | null;
};

export async function ensureLiveGameSchema() {
  if (globalForLiveGameSchema.__liveGameSchemaChecked) return;
  if (globalForLiveGameSchema.__liveGameSchemaPromise) {
    return globalForLiveGameSchema.__liveGameSchemaPromise;
  }

  globalForLiveGameSchema.__liveGameSchemaPromise = (async () => {
    try {
      // Fast read-only check so we avoid running DDL locks when migrations 0021 & 0022 are already applied
      const [colRows] = await pool.query(`
        SELECT table_name, column_name
        FROM information_schema.columns
        WHERE table_schema = 'public'
          AND (
            (table_name = 'live_games' AND column_name IN ('set_id', 'participation_mode', 'teams_config'))
            OR (table_name = 'live_game_results' AND column_name IN ('team_id', 'team_name'))
            OR (table_name = 'activities' AND column_name = 'live_game_id')
          )
      `);
      if (Array.isArray(colRows) && colRows.length >= 6) {
        globalForLiveGameSchema.__liveGameSchemaChecked = true;
        return;
      }

      await pool.query('ALTER TABLE live_games ADD COLUMN IF NOT EXISTS set_id VARCHAR(120)');
      await pool.query('CREATE INDEX IF NOT EXISTS idx_live_games_teacher_set ON live_games (teacher_id, set_id)');
      await pool.query(
        "ALTER TABLE live_games ADD COLUMN IF NOT EXISTS participation_mode VARCHAR(20) NOT NULL DEFAULT 'teams'"
      );
      await pool.query(
        "ALTER TABLE live_games ADD COLUMN IF NOT EXISTS teams_config JSONB NOT NULL DEFAULT '[]'::jsonb"
      );
      await pool.query('ALTER TABLE live_game_results ADD COLUMN IF NOT EXISTS team_id VARCHAR(64)');
      await pool.query('ALTER TABLE live_game_results ADD COLUMN IF NOT EXISTS team_name VARCHAR(120)');
      await pool.query(
        'ALTER TABLE activities ADD COLUMN IF NOT EXISTS live_game_id BIGINT REFERENCES live_games(id) ON DELETE SET NULL'
      );
      await pool.query('CREATE UNIQUE INDEX IF NOT EXISTS uq_activities_live_game_id ON activities (live_game_id)');
      globalForLiveGameSchema.__liveGameSchemaChecked = true;
    } catch (err) {
      console.warn('Live game schema check warning:', err);
    } finally {
      globalForLiveGameSchema.__liveGameSchemaPromise = null;
    }
  })();

  return globalForLiveGameSchema.__liveGameSchemaPromise;
}

export function normalizeSetTitle(rawTitle?: string | null): string {
  const cleaned = String(rawTitle ?? '')
    .trim()
    .replace(/^Live\s+Game:\s*/i, '')
    .trim();
  return cleaned || 'Untitled Set';
}

export interface ParticipantScoreInput {
  studentId: number;
  score: number;
}

export interface RecordFinishedLiveGameParams {
  teacherUserId: number;
  isAdmin?: boolean;
  gameId?: number | null;
  classId?: number | null;
  setId?: string | null;
  setTitle?: string | null;
  gameType?: 'quiz' | 'challenge' | 'race' | 'team';
  participationMode?: ParticipationMode;
  teams?: ScoredTeamInput[];
  maxPoints: number;
  participantScores?: ParticipantScoreInput[];
}

export interface LearnerRecalcSummary {
  studentId: number;
  name: string;
  gameScore: number | null;
  average: number | null;
  performance: 'Excellent' | 'Good' | 'Needs Improvement' | null;
  totalEarned: number;
  totalMax: number;
}

export interface RecordFinishedLiveGameResult {
  gameId: number;
  classId: number;
  activityId: number;
  activityTitle: string;
  activityType: 'Live game';
  participationMode: ParticipationMode;
  maxPoints: number;
  recordedParticipantsCount: number;
  activityAverage: number | null;
  classGradeAverage: number;
  recordedItemsCount: number;
  learners: LearnerRecalcSummary[];
}

export async function recordFinishedLiveGameToGrades(
  params: RecordFinishedLiveGameParams
): Promise<RecordFinishedLiveGameResult> {
  await ensureLiveGameSchema();

  const {
    teacherUserId,
    isAdmin = false,
    gameType = 'team',
    participantScores,
    teams: finalTeamsInput,
  } = params;

  const resolvedMaxPoints =
    Number.isFinite(Number(params.maxPoints)) && Number(params.maxPoints) > 0
      ? Number(Number(params.maxPoints).toFixed(2))
      : 100;

  const conn = await pool.getConnection();
  let resolvedGameId = Number(params.gameId ?? 0);
  let resolvedClassId = Number(params.classId ?? 0);
  let resolvedSetTitle = normalizeSetTitle(params.setTitle);
  let resolvedMode: ParticipationMode =
    params.participationMode === 'individual' ? 'individual' : 'teams';
  let activityId = 0;

  try {
    await conn.beginTransaction();

    // 1. Lock or create the live_games session row
    let gameRow: Record<string, any> | undefined;
    if (resolvedGameId > 0) {
      const [rows] = await conn.query(
        'SELECT id, class_id, teacher_id, title, session_name, set_id, status, participation_mode, teams_config FROM live_games WHERE id = ? FOR UPDATE',
        [resolvedGameId]
      );
      gameRow = (rows as any[])[0];
      if (!gameRow) {
        throw new Error('Live game session not found');
      }
      if (!isAdmin && Number(gameRow.teacher_id) !== Number(teacherUserId)) {
        throw new Error('Unauthorized to update this live game session');
      }
      resolvedClassId = Number(gameRow.class_id || resolvedClassId || 0);
      if (!params.setTitle && gameRow.title) {
        resolvedSetTitle = normalizeSetTitle(String(gameRow.title));
      }
      if (!params.participationMode && gameRow.participation_mode) {
        resolvedMode = gameRow.participation_mode === 'individual' ? 'individual' : 'teams';
      }
    } else if (params.setId) {
      const [rows] = await conn.query(
        `SELECT id, class_id, teacher_id, title, session_name, set_id, status, participation_mode, teams_config
         FROM live_games
         WHERE teacher_id = ? AND set_id = ? AND status IN ('draft', 'active')
         ORDER BY id DESC
         LIMIT 1
         FOR UPDATE`,
        [teacherUserId, String(params.setId)]
      );
      gameRow = (rows as any[])[0];
      if (gameRow) {
        resolvedGameId = Number(gameRow.id);
        resolvedClassId = Number(gameRow.class_id || resolvedClassId || 0);
        if (!params.setTitle && gameRow.title) {
          resolvedSetTitle = normalizeSetTitle(String(gameRow.title));
        }
        if (!params.participationMode && gameRow.participation_mode) {
          resolvedMode = gameRow.participation_mode === 'individual' ? 'individual' : 'teams';
        }
      }
    }

    if (!resolvedClassId) {
      const [fallbackClassRows] = await conn.query(
        'SELECT id FROM classes WHERE teacher_id = ? AND deleted_at IS NULL ORDER BY id ASC LIMIT 1',
        [teacherUserId]
      );
      resolvedClassId = Number((fallbackClassRows as any[])[0]?.id || 0);
    }

    if (!resolvedClassId) {
      throw new Error('No valid class/section found for recording live game grades');
    }

    const [classCheckRows] = await conn.query(
      isAdmin
        ? 'SELECT id, teacher_id FROM classes WHERE id = ? AND deleted_at IS NULL LIMIT 1'
        : 'SELECT id, teacher_id FROM classes WHERE id = ? AND teacher_id = ? AND deleted_at IS NULL LIMIT 1',
      isAdmin ? [resolvedClassId] : [resolvedClassId, teacherUserId]
    );
    if (!(classCheckRows as any[])[0]) {
      throw new Error('Class/section not found or unauthorized');
    }

    const validGameType = ['quiz', 'challenge', 'race', 'team'].includes(gameType)
      ? gameType
      : 'team';

    // 2. Resolve existing roster & enrolled students
    const existingRosterMap = new Map<number, number>();
    if (resolvedGameId > 0) {
      const [existingResultRows] = await conn.query(
        'SELECT student_id, score FROM live_game_results WHERE game_id = ?',
        [resolvedGameId]
      );
      for (const r of existingResultRows as any[]) {
        const sid = Number(r.student_id);
        if (sid > 0) {
          existingRosterMap.set(sid, Number(r.score ?? 0));
        }
      }
    }

    const [enrolledRows] = await conn.query(
      `SELECT student_id FROM student_enrollments WHERE class_id = ? AND status = 'active'`,
      [resolvedClassId]
    );
    const enrolledSet = new Set<number>(
      (enrolledRows as any[]).map((r) => Number(r.student_id)).filter((id) => id > 0)
    );

    // Allowed participant pool: if game had a saved roster, strictly those roster students
    // (as long as enrolled); otherwise enrolled students explicitly included in the payload.
    const allowedParticipantIds =
      existingRosterMap.size > 0
        ? Array.from(existingRosterMap.keys()).filter(
            (sid) => enrolledSet.size === 0 || enrolledSet.has(sid)
          )
        : Array.from(enrolledSet);

    const finalParticipantScores = new Map<number, number>();
    const finalParticipantTeamMeta = new Map<number, { teamId: string | null; teamName: string | null }>();

    const clampScore = (raw: number) =>
      Number(Math.max(0, Math.min(resolvedMaxPoints, Number.isFinite(raw) ? raw : 0)).toFixed(2));

    let persistedTeamsJson: string | null = null;

    if (resolvedMode === 'teams' && Array.isArray(finalTeamsInput) && finalTeamsInput.length > 0) {
      // Requirement 2b: In Teams mode, distribute each team's total points to every member
      // in that team as of when the game ended (absent/non-roster students excluded).
      const distributed = distributeTeamScoresToMembers({
        teams: finalTeamsInput,
        maxPoints: resolvedMaxPoints,
        rosterStudentIds: allowedParticipantIds,
      });

      for (const entry of distributed) {
        finalParticipantScores.set(entry.studentId, entry.score);
        finalParticipantTeamMeta.set(entry.studentId, {
          teamId: entry.teamId,
          teamName: entry.teamName,
        });
      }

      const allowedSet = new Set(allowedParticipantIds);
      persistedTeamsJson = JSON.stringify(
        finalTeamsInput.map((t) => ({
          id: String(t.id),
          name: String(t.name || t.id),
          color: String(t.color || '#3b82f6'),
          memberIds: (Array.isArray(t.memberIds) ? t.memberIds : [])
            .map(Number)
            .filter((sid) => allowedSet.has(sid)),
        }))
      );
    } else if (Array.isArray(participantScores)) {
      const providedMap = new Map<number, number>();
      for (const item of participantScores) {
        const sid = Number(item?.studentId ?? 0);
        const sc = Number(item?.score ?? 0);
        if (sid > 0 && Number.isFinite(sc)) {
          providedMap.set(sid, clampScore(sc));
        }
      }

      if (existingRosterMap.size > 0) {
        for (const [rosterSid, prevScore] of existingRosterMap.entries()) {
          if (enrolledSet.size === 0 || enrolledSet.has(rosterSid)) {
            finalParticipantScores.set(
              rosterSid,
              providedMap.has(rosterSid) ? providedMap.get(rosterSid)! : clampScore(prevScore)
            );
          }
        }
        for (const [provSid, provScore] of providedMap.entries()) {
          if (enrolledSet.has(provSid) && !finalParticipantScores.has(provSid)) {
            finalParticipantScores.set(provSid, provScore);
          }
        }
      } else {
        for (const [provSid, provScore] of providedMap.entries()) {
          if (enrolledSet.has(provSid)) {
            finalParticipantScores.set(provSid, provScore);
          }
        }
      }
    } else {
      for (const [rosterSid, prevScore] of existingRosterMap.entries()) {
        if (enrolledSet.size === 0 || enrolledSet.has(rosterSid)) {
          finalParticipantScores.set(rosterSid, clampScore(prevScore));
        }
      }
    }

    if (!resolvedGameId) {
      const [insertGameRes] = await conn.query(
        `INSERT INTO live_games (class_id, teacher_id, title, session_name, game_type, status, set_id, participation_mode, teams_config, start_time, end_time)
         VALUES (?, ?, ?, ?, ?, 'finished', ?, ?, COALESCE(?::jsonb, '[]'::jsonb), CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)`,
        [
          resolvedClassId,
          teacherUserId,
          resolvedSetTitle,
          resolvedSetTitle,
          validGameType,
          params.setId ? String(params.setId) : null,
          resolvedMode,
          persistedTeamsJson,
        ]
      );
      resolvedGameId = Number((insertGameRes as any).insertId);
    } else {
      await conn.query(
        `UPDATE live_games
         SET class_id = ?,
             title = ?,
             participation_mode = ?,
             teams_config = COALESCE(?::jsonb, teams_config),
             status = 'finished',
             start_time = COALESCE(start_time, CURRENT_TIMESTAMP),
             end_time = COALESCE(end_time, CURRENT_TIMESTAMP),
             updated_at = CURRENT_TIMESTAMP
         WHERE id = ?`,
        [resolvedClassId, resolvedSetTitle, resolvedMode, persistedTeamsJson, resolvedGameId]
      );
    }

    // Sync live_game_results for all participants
    const participantIdList = Array.from(finalParticipantScores.keys());
    if (participantIdList.length > 0) {
      const placeholders = participantIdList.map(() => '?').join(',');
      await conn.query(
        `DELETE FROM live_game_results WHERE game_id = ? AND student_id NOT IN (${placeholders})`,
        [resolvedGameId, ...participantIdList]
      );
      for (const [studentId, earnedScore] of finalParticipantScores.entries()) {
        const teamMeta = finalParticipantTeamMeta.get(studentId);
        await conn.query(
          `INSERT INTO live_game_results (game_id, student_id, score, result_status, team_id, team_name, completed_at)
           VALUES (?, ?, ?, 'completed', ?, ?, CURRENT_TIMESTAMP)
           ON CONFLICT (game_id, student_id) DO UPDATE SET
             score = EXCLUDED.score,
             result_status = 'completed',
             team_id = COALESCE(EXCLUDED.team_id, live_game_results.team_id),
             team_name = COALESCE(EXCLUDED.team_name, live_game_results.team_name),
             completed_at = COALESCE(live_game_results.completed_at, CURRENT_TIMESTAMP)`,
          [
            resolvedGameId,
            studentId,
            earnedScore,
            teamMeta?.teamId ?? null,
            teamMeta?.teamName ?? null,
          ]
        );
      }
    } else {
      await conn.query('DELETE FROM live_game_results WHERE game_id = ?', [resolvedGameId]);
    }

    // 3. Idempotently upsert the single graded activity linked to live_game_id
    const activityTitle = `Live Game: ${resolvedSetTitle}`;
    const totalPointsInt = Math.max(1, Math.round(resolvedMaxPoints));
    const descriptionPayload = JSON.stringify({
      source: 'live_game',
      activityTypeLabel: 'Live game',
      maxPoints: resolvedMaxPoints,
      liveGameId: resolvedGameId,
      setTitle: resolvedSetTitle,
      participationMode: resolvedMode,
    });

    const [upsertActivityRes] = await conn.query(
      `INSERT INTO activities (title, description, class_id, activity_type, total_points, due_date, created_by_user_id, live_game_id)
       VALUES (?, ?, ?, 'game', ?, NULL, ?, ?)
       ON CONFLICT (live_game_id) DO UPDATE SET
         title = EXCLUDED.title,
         description = EXCLUDED.description,
         class_id = EXCLUDED.class_id,
         activity_type = 'game',
         total_points = EXCLUDED.total_points,
         deleted_at = NULL,
         updated_at = CURRENT_TIMESTAMP
       RETURNING id`,
      [
        activityTitle,
        descriptionPayload,
        resolvedClassId,
        totalPointsInt,
        teacherUserId,
        resolvedGameId,
      ]
    );
    activityId = Number((upsertActivityRes as any).insertId);

    // 4. Sync activity_submissions:
    //    - Participants get their earned score (or their final team's score in Teams mode)
    //    - Absent / non-added students have NO row (shows "—", not 0, excluded from averages)
    if (participantIdList.length > 0) {
      const placeholders = participantIdList.map(() => '?').join(',');
      await conn.query(
        `DELETE FROM activity_submissions WHERE activity_id = ? AND student_id NOT IN (${placeholders})`,
        [activityId, ...participantIdList]
      );
      for (const [studentId, earnedScore] of finalParticipantScores.entries()) {
        await conn.query(
          `INSERT INTO activity_submissions (student_id, activity_id, score, max_score, graded_by, graded_at, status, submitted_at)
           VALUES (?, ?, ?, ?, ?, CURRENT_TIMESTAMP, 'completed', CURRENT_TIMESTAMP)
           ON CONFLICT (student_id, activity_id) DO UPDATE SET
             score = EXCLUDED.score,
             max_score = EXCLUDED.max_score,
             graded_by = EXCLUDED.graded_by,
             graded_at = CURRENT_TIMESTAMP,
             status = 'completed',
             updated_at = CURRENT_TIMESTAMP`,
          [studentId, activityId, earnedScore, resolvedMaxPoints, teacherUserId]
        );
      }
    } else {
      await conn.query('DELETE FROM activity_submissions WHERE activity_id = ?', [activityId]);
    }

    await conn.commit();
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }

  // 5. Recalculate section metrics
  const [sectionActivities] = await pool.query(
    `SELECT id, total_points, description
     FROM activities
     WHERE class_id = ? AND deleted_at IS NULL
     ORDER BY created_at ASC, id ASC`,
    [resolvedClassId]
  );

  const activityMaxMap = new Map<number, number>();
  for (const act of sectionActivities as any[]) {
    let maxPts = Number(act.total_points ?? 100);
    if (act.description) {
      try {
        const desc = typeof act.description === 'string' ? JSON.parse(act.description) : act.description;
        if (desc?.maxPoints !== undefined && Number.isFinite(Number(desc.maxPoints)) && Number(desc.maxPoints) > 0) {
          maxPts = Number(desc.maxPoints);
        }
      } catch {
        // ignore
      }
    }
    activityMaxMap.set(Number(act.id), maxPts);
  }

  const [sectionStudents] = await pool.query(
    `SELECT u.id, u.name
     FROM student_enrollments se
     JOIN users u ON u.id = se.student_id
     WHERE se.class_id = ? AND se.status = 'active'
     ORDER BY u.name ASC`,
    [resolvedClassId]
  );

  const [sectionScores] = await pool.query(
    `SELECT s.student_id, s.activity_id, s.score, s.max_score
     FROM activity_submissions s
     JOIN activities a ON a.id = s.activity_id
     WHERE a.class_id = ? AND a.deleted_at IS NULL`,
    [resolvedClassId]
  );

  const scoresByStudent = new Map<number, Array<{ activityId: number; score: number; maxScore: number }>>();
  let thisActivityTotalEarned = 0;
  let thisActivityGradedCount = 0;

  for (const row of sectionScores as any[]) {
    if (row.score === null || row.score === undefined) continue;
    const numericScore = Number(row.score);
    if (!Number.isFinite(numericScore)) continue;
    const actId = Number(row.activity_id);
    const maxScore = Number(activityMaxMap.get(actId) ?? row.max_score ?? 100);
    if (!Number.isFinite(maxScore) || maxScore <= 0) continue;

    const sid = Number(row.student_id);
    const list = scoresByStudent.get(sid) ?? [];
    list.push({ activityId: actId, score: numericScore, maxScore });
    scoresByStudent.set(sid, list);

    if (actId === activityId) {
      thisActivityTotalEarned += numericScore;
      thisActivityGradedCount++;
    }
  }

  const learners: LearnerRecalcSummary[] = [];
  const validAverages: number[] = [];

  for (const st of sectionStudents as any[]) {
    const sid = Number(st.id);
    const stScores = scoresByStudent.get(sid) ?? [];
    const gameEntry = stScores.find((item) => item.activityId === activityId);

    let totalEarned = 0;
    let totalMax = 0;
    for (const item of stScores) {
      totalEarned += item.score;
      totalMax += item.maxScore;
    }

    if (stScores.length === 0 || totalMax <= 0) {
      learners.push({
        studentId: sid,
        name: String(st.name),
        gameScore: null,
        average: null,
        performance: null,
        totalEarned: 0,
        totalMax: 0,
      });
    } else {
      const avg = Number(((totalEarned / totalMax) * 100).toFixed(1));
      const performance =
        avg >= 90 ? 'Excellent' : avg >= 75 ? 'Good' : 'Needs Improvement';
      validAverages.push(avg);
      learners.push({
        studentId: sid,
        name: String(st.name),
        gameScore: gameEntry ? gameEntry.score : null,
        average: avg,
        performance,
        totalEarned: Number(totalEarned.toFixed(2)),
        totalMax: Number(totalMax.toFixed(2)),
      });
    }
  }

  const classGradeAverage =
    validAverages.length > 0
      ? Number((validAverages.reduce((a, b) => a + b, 0) / validAverages.length).toFixed(1))
      : 0;

  const activityAverage =
    thisActivityGradedCount > 0 && resolvedMaxPoints > 0
      ? Number(((thisActivityTotalEarned / (thisActivityGradedCount * resolvedMaxPoints)) * 100).toFixed(1))
      : null;

  return {
    gameId: resolvedGameId,
    classId: resolvedClassId,
    activityId,
    activityTitle: `Live Game: ${resolvedSetTitle}`,
    activityType: 'Live game',
    participationMode: resolvedMode,
    maxPoints: resolvedMaxPoints,
    recordedParticipantsCount: thisActivityGradedCount,
    activityAverage,
    classGradeAverage,
    recordedItemsCount: activityMaxMap.size,
    learners,
  };
}
