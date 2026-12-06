import { NextResponse } from 'next/server';
import pool from '@/lib/db';
import { getCurrentUser } from '@/lib/auth';
import {
  ensureLiveGameSchema,
  normalizeSetTitle,
  recordFinishedLiveGameToGrades,
  type ParticipantScoreInput,
} from '@/lib/liveGameGrades';
import {
  normalizeTeamsConfig,
  validateTeamSetup,
  type ParticipationMode,
  type ScoredTeamInput,
} from '@/lib/liveGameTeams';

type DbRow = Record<string, unknown>;
type InsertResult = { insertId?: number };

export async function GET() {
  try {
    const user = await getCurrentUser('teacher');
    if (!user || (user.role !== 'teacher' && user.role !== 'admin')) {
      return NextResponse.json({ sessions: [], error: 'Not authenticated or unauthorized' }, { status: 401 });
    }
    const userId = user.id;

    await ensureLiveGameSchema();

    const [rows] = await pool.query(`
      SELECT lg.id, lg.title, lg.session_name, lg.set_id, c.id AS class_id, c.grade_level, c.section, lg.status,
        (SELECT GROUP_CONCAT(u.name SEPARATOR '|||') FROM live_game_results lgr JOIN users u ON u.id = lgr.student_id WHERE lgr.game_id = lg.id) AS participants_str,
        lg.selected_student, lg.wheel_rotation
      FROM live_games lg
      JOIN classes c ON c.id = lg.class_id
      WHERE lg.status = 'active' AND lg.teacher_id = ?
      ORDER BY lg.created_at DESC
    `, [userId]);

    return NextResponse.json({
      sessions: (rows as DbRow[]).map((game) => ({
        id: Number(game.id),
        classId: Number(game.class_id || 0),
        setId: game.set_id ? String(game.set_id) : undefined,
        title: String(game.title || 'Live Game'),
        sessionName: String(game.session_name || game.title || 'Live Game'),
        grade: `Grade ${game.grade_level || 1}`,
        section: `Section ${game.section || 'A'}`,
        status: 'Live',
        participants:
          typeof game.participants_str === 'string' && game.participants_str.length > 0
            ? game.participants_str.split('|||')
            : [],
        selectedStudent: game.selected_student || undefined,
        wheelRotation: Number(game.wheel_rotation || 0),
      }))
    });
  } catch (error) {
    console.error('Teacher live games fetch error:', error);
    return NextResponse.json({ sessions: [] }, { status: 200 });
  }
}

export async function POST(request: Request) {
  try {
    const user = await getCurrentUser('teacher');
    if (!user || (user.role !== 'teacher' && user.role !== 'admin')) {
      return NextResponse.json({ error: 'Not authenticated or unauthorized' }, { status: 401 });
    }
    const userId = user.id;

    await ensureLiveGameSchema();

    const body = (await request.json()) as {
      gameId?: number;
      setId?: string;
      title?: string;
      sessionName?: string;
      classId?: number;
      grade?: string;
      section?: string;
      gameType?: string;
      participationMode?: ParticipationMode;
      teams?: Array<{ id: string; name: string; color: string; memberIds: number[] }>;
      participants?: string[];
      participantIds?: number[];
    };

    const existingGameId = Number(body.gameId ?? 0);
    const setId = body.setId ? String(body.setId).trim() : null;
    const rawGameType = String(body.gameType || 'challenge').toLowerCase();
    const validGameType = ['quiz', 'challenge', 'race', 'team'].includes(rawGameType)
      ? rawGameType
      : 'challenge';

    // If starting an already-configured draft session (with saved roster), transition it to 'active'
    if (existingGameId > 0) {
      const [existingRows] = await pool.query(
        user.role === 'admin'
          ? 'SELECT id, class_id, title, status, participation_mode, teams_config FROM live_games WHERE id = ? LIMIT 1'
          : 'SELECT id, class_id, title, status, participation_mode, teams_config FROM live_games WHERE id = ? AND teacher_id = ? LIMIT 1',
        user.role === 'admin' ? [existingGameId] : [existingGameId, userId]
      );
      const existing = (existingRows as DbRow[])[0];
      if (existing && String(existing.status) !== 'finished') {
        const [rosterRows] = await pool.query(
          'SELECT student_id FROM live_game_results WHERE game_id = ?',
          [existingGameId]
        );
        const rosterIds = (rosterRows as DbRow[]).map((r) => Number(r.student_id)).filter((n) => n > 0);
        const mode: ParticipationMode =
          body.participationMode ??
          (existing.participation_mode === 'individual' ? 'individual' : 'teams');
        const rawTeams =
          body.teams !== undefined
            ? body.teams
            : typeof existing.teams_config === 'string'
            ? JSON.parse(existing.teams_config)
            : existing.teams_config;
        const normalizedTeams = normalizeTeamsConfig(rawTeams, rosterIds);
        const validation = validateTeamSetup(mode, normalizedTeams, rosterIds);

        if (!validation.canStartGame) {
          return NextResponse.json(
            {
              error: `Cannot start game: ${validation.unassignedIds.length} student(s) are unassigned in Teams mode.`,
              unassignedIds: validation.unassignedIds,
            },
            { status: 400 }
          );
        }

        const nextTitle = body.title ? normalizeSetTitle(body.title) : String(existing.title || 'Live Game');
        const nextSessionName = String(body.sessionName || nextTitle).trim();
        await pool.query(
          `UPDATE live_games
           SET title = ?,
               session_name = ?,
               game_type = ?,
               participation_mode = ?,
               teams_config = ?::jsonb,
               status = 'active',
               start_time = COALESCE(start_time, CURRENT_TIMESTAMP),
               updated_at = CURRENT_TIMESTAMP
           WHERE id = ?`,
          [
            nextTitle,
            nextSessionName,
            validGameType,
            mode,
            JSON.stringify(normalizedTeams),
            existingGameId,
          ]
        );
        return NextResponse.json({ id: existingGameId, classId: Number(existing.class_id) });
      }
    }

    const requestedClassId = Number(body.classId ?? 0);
    const gradeLevel = Number(String(body.grade || '').replace(/\D/g, '')) || 1;
    const section = String(body.section || '').replace(/^Section\s+/i, '').trim() || 'A';

    if (!body.title && !body.sessionName) {
      return NextResponse.json({ error: 'Game title or session name is required' }, { status: 400 });
    }

    const title = normalizeSetTitle(body.title || body.sessionName || 'Live Game');
    const sessionName = String(body.sessionName || title).trim();

    // 1. Resolve classId
    let classId = requestedClassId;
    if (classId) {
      const [classRows] = await pool.query('SELECT id FROM classes WHERE id = ? AND deleted_at IS NULL LIMIT 1', [classId]);
      classId = Number((classRows as DbRow[])[0]?.id || 0);
    }

    if (!classId) {
      const [classRows] = await pool.query(
        'SELECT id FROM classes WHERE grade_level = ? AND section = ? AND teacher_id = ? AND deleted_at IS NULL LIMIT 1',
        [gradeLevel, section, userId]
      );
      classId = Number((classRows as DbRow[])[0]?.id || 0);
    }

    if (!classId) {
      const [classRows] = await pool.query(
        'SELECT id FROM classes WHERE teacher_id = ? AND deleted_at IS NULL ORDER BY id ASC LIMIT 1',
        [userId]
      );
      classId = Number((classRows as DbRow[])[0]?.id || 0);
    }

    if (!classId) {
      const [createRes] = await pool.query(
        'INSERT INTO classes (name, grade_level, section, teacher_id) VALUES (?, ?, ?, ?)',
        [`Grade ${gradeLevel}`, gradeLevel, section.startsWith('Section') ? section : `Section ${section}`, userId]
      );
      classId = Number((createRes as InsertResult).insertId || 0);
    }

    // 2. Validate mode & teams if provided for new session
    const newSessionMode: ParticipationMode =
      body.participationMode === 'individual' ? 'individual' : 'teams';
    const rawParticipantIds = Array.isArray(body.participantIds)
      ? body.participantIds.map((id) => Number(id)).filter((n) => Number.isFinite(n) && n > 0)
      : [];
    const normalizedNewTeams =
      body.teams !== undefined
        ? normalizeTeamsConfig(body.teams, rawParticipantIds.length > 0 ? rawParticipantIds : undefined)
        : [];

    if (
      newSessionMode === 'teams' &&
      body.teams !== undefined &&
      rawParticipantIds.length > 0
    ) {
      const validation = validateTeamSetup(newSessionMode, normalizedNewTeams, rawParticipantIds);
      if (!validation.canStartGame) {
        return NextResponse.json(
          {
            error: `Cannot start game: ${validation.unassignedIds.length} student(s) are unassigned in Teams mode.`,
            unassignedIds: validation.unassignedIds,
          },
          { status: 400 }
        );
      }
    }

    // 3. Insert live_games session (graded activity is created idempotently ONLY when the game ends)
    const [result] = await pool.query(
      `INSERT INTO live_games (class_id, teacher_id, title, session_name, game_type, status, set_id, participation_mode, teams_config, start_time)
       VALUES (?, ?, ?, ?, ?, 'active', ?, ?, ?::jsonb, CURRENT_TIMESTAMP)`,
      [
        classId,
        userId,
        title,
        sessionName,
        validGameType,
        setId,
        newSessionMode,
        JSON.stringify(normalizedNewTeams),
      ]
    );
    const gameId = Number((result as InsertResult).insertId || 0);

    // 3. Attach participants by ID or name if provided
    if (gameId && Array.isArray(body.participantIds) && body.participantIds.length > 0) {
      for (const rawId of body.participantIds) {
        const studentId = Number(rawId);
        if (studentId > 0) {
          try {
            await pool.query(
              `INSERT INTO live_game_results (game_id, student_id, score, result_status)
               VALUES (?, ?, 0, 'joined')
               ON DUPLICATE KEY UPDATE result_status = VALUES(result_status)`,
              [gameId, studentId]
            );
          } catch (pErr) {
            console.warn(`Could not attach participant ID ${studentId}:`, pErr);
          }
        }
      }
    } else if (gameId && Array.isArray(body.participants) && body.participants.length > 0) {
      for (const participant of body.participants) {
        try {
          const [studentRows] = await pool.query(
            `SELECT u.id FROM users u
             JOIN student_enrollments se ON se.student_id = u.id
             WHERE se.class_id = ? AND se.status = 'active' AND u.name = ?
             LIMIT 1`,
            [classId, participant]
          );
          let studentId = Number((studentRows as DbRow[])[0]?.id || 0);
          if (!studentId) {
            const [userByName] = await pool.query(
              `SELECT id FROM users WHERE user_type = 'student' AND name = ? LIMIT 1`,
              [participant]
            );
            studentId = Number((userByName as DbRow[])[0]?.id || 0);
          }
          if (studentId) {
            await pool.query(
              `INSERT INTO live_game_results (game_id, student_id, score, result_status)
               VALUES (?, ?, 0, 'joined')
               ON DUPLICATE KEY UPDATE result_status = VALUES(result_status)`,
              [gameId, studentId]
            );
          }
        } catch (pErr) {
          console.warn(`Could not attach participant ${participant}:`, pErr);
        }
      }
    }

    return NextResponse.json({ id: gameId, classId });
  } catch (error) {
    console.error('Teacher live game create error:', error);
    return NextResponse.json({ error: 'Unable to create live game' }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  try {
    const user = await getCurrentUser('teacher');
    if (!user || (user.role !== 'teacher' && user.role !== 'admin')) {
      return NextResponse.json({ error: 'Not authenticated or unauthorized' }, { status: 401 });
    }
    const userId = user.id;

    await ensureLiveGameSchema();

    const body = (await request.json()) as {
      id?: number;
      selectedStudent?: string;
      wheelRotation?: number;
      status?: string;
      setTitle?: string;
      maxPoints?: number;
      participationMode?: ParticipationMode;
      teams?: ScoredTeamInput[];
      scores?: Array<{ studentId: number; score: number }>;
    };

    if (!body.id) return NextResponse.json({ error: 'Session id is required' }, { status: 400 });

    const updates: string[] = [];
    const values: (string | number)[] = [];
    if (body.selectedStudent !== undefined) {
      updates.push('selected_student = ?');
      values.push(body.selectedStudent);
    }
    if (body.wheelRotation !== undefined) {
      updates.push('wheel_rotation = ?');
      values.push(body.wheelRotation);
    }
    if (body.status && body.status !== 'finished') {
      updates.push('status = ?');
      values.push(body.status);
    }
    if (updates.length) {
      values.push(body.id);
      await pool.query(`UPDATE live_games SET ${updates.join(', ')} WHERE id = ?`, values);
    }

    if (body.selectedStudent !== undefined) {
      await pool.query(
        `UPDATE live_game_results lgr
         JOIN live_games lg ON lg.id = lgr.game_id
         JOIN users u ON u.id = lgr.student_id
         SET lgr.result_status = CASE WHEN u.name = ? THEN 'selected' ELSE 'joined' END
         WHERE lgr.game_id = ?`,
        [body.selectedStudent, body.id]
      );
    }

    if (body.status === 'finished') {
      let participantScores: ParticipantScoreInput[] | undefined;
      if (Array.isArray(body.scores)) {
        participantScores = body.scores
          .map((s) => ({ studentId: Number(s.studentId ?? 0), score: Number(s.score ?? 0) }))
          .filter((s) => s.studentId > 0 && Number.isFinite(s.score));
      } else if (body.selectedStudent) {
        // Legacy wheel fallback: award maxPoints to selected student and existing scores (0) to all other roster participants
        const [rosterRows] = await pool.query(
          `SELECT lgr.student_id, lgr.score, u.name
           FROM live_game_results lgr
           JOIN users u ON u.id = lgr.student_id
           WHERE lgr.game_id = ?`,
          [body.id]
        );
        const maxPts = Number(body.maxPoints ?? 100);
        participantScores = (rosterRows as DbRow[]).map((r) => ({
          studentId: Number(r.student_id),
          score: String(r.name || '').trim() === String(body.selectedStudent).trim() ? maxPts : Number(r.score ?? 0),
        }));
      }

      const summary = await recordFinishedLiveGameToGrades({
        teacherUserId: userId,
        isAdmin: user.role === 'admin',
        gameId: body.id,
        setTitle: body.setTitle,
        participationMode: body.participationMode,
        teams: body.teams,
        maxPoints: Number(body.maxPoints ?? 100),
        participantScores,
      });

      return NextResponse.json({ success: true, ...summary });
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Teacher live game update error:', error);
    return NextResponse.json({ error: 'Unable to update live game' }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  try {
    const user = await getCurrentUser('teacher');
    if (!user || (user.role !== 'teacher' && user.role !== 'admin')) {
      return NextResponse.json({ error: 'Not authenticated or unauthorized' }, { status: 401 });
    }
    const userId = user.id;

    const { searchParams } = new URL(request.url);
    const id = Number(searchParams.get('id') ?? 0);
    const clearAll = searchParams.get('all') === 'true' || !id;

    if (id && !clearAll) {
      await pool.query('DELETE FROM live_games WHERE id = ? AND teacher_id = ?', [id, userId]);
      return NextResponse.json({ success: true, message: 'Live game session deleted successfully' });
    }

    await pool.query('DELETE FROM live_games WHERE teacher_id = ?', [userId]);
    return NextResponse.json({ success: true, message: 'All live games cleared successfully' });
  } catch (error) {
    console.error('Error clearing live games:', error);
    return NextResponse.json({ error: 'Failed to clear live games' }, { status: 500 });
  }
}
