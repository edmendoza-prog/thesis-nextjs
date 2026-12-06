import { NextResponse } from 'next/server';
import pool from '@/lib/db';
import { getCurrentUser, NO_STORE_HEADERS } from '@/lib/auth';
import { ensureLiveGameSchema, normalizeSetTitle } from '@/lib/liveGameGrades';
import {
  createDefaultTeams,
  normalizeTeamsConfig,
  pruneRemovedRosterStudents,
  validateTeamSetup,
  type GameTeamAssignment,
  type ParticipationMode,
} from '@/lib/liveGameTeams';

export const dynamic = 'force-dynamic';

function getServerLocalDateString(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function formatSectionLabel(className: string, sectionName: string): string {
  const c = String(className || '').trim();
  const s = String(sectionName || '').trim();
  if (!c && !s) return 'Main Section';
  if (!s) return c;
  if (!c) return s;
  if (c.toLowerCase().includes(s.toLowerCase())) return c;
  return `${c} — ${s}`;
}

function parseRawTeamsJson(raw: unknown): unknown {
  if (!raw) return [];
  if (Array.isArray(raw)) return raw;
  if (typeof raw === 'string') {
    try {
      return JSON.parse(raw);
    } catch {
      return [];
    }
  }
  return [];
}

function findStudentTeamMeta(
  teams: readonly GameTeamAssignment[],
  studentId: number
): { teamId: string | null; teamName: string | null } {
  for (const t of teams) {
    if (t.memberIds.includes(studentId)) {
      return { teamId: t.id, teamName: t.name };
    }
  }
  return { teamId: null, teamName: null };
}

export async function GET(request: Request) {
  try {
    const user = await getCurrentUser('teacher');
    if (!user || (user.role !== 'teacher' && user.role !== 'admin')) {
      return NextResponse.json(
        { error: 'Not authenticated or unauthorized' },
        { status: 401, headers: NO_STORE_HEADERS }
      );
    }
    const userId = user.id;

    await ensureLiveGameSchema();

    const { searchParams } = new URL(request.url);
    const requestedClassId = Number(searchParams.get('classId') ?? '0');
    const preferredClassId = Number(searchParams.get('preferredClassId') ?? '0');
    const requestedGameId = Number(searchParams.get('gameId') ?? '0');
    const setId = String(searchParams.get('setId') ?? '').trim();
    const rawDate = String(searchParams.get('date') ?? '').trim();
    const date = /^\d{4}-\d{2}-\d{2}$/.test(rawDate) ? rawDate : getServerLocalDateString();

    // 1. Load all active classes/sections for this teacher
    const [classRows] = await pool.query(
      user.role === 'admin'
        ? `SELECT id, name, section, grade_level
           FROM classes
           WHERE deleted_at IS NULL
           ORDER BY grade_level ASC, name ASC, section ASC, id ASC`
        : `SELECT id, name, section, grade_level
           FROM classes
           WHERE teacher_id = ? AND deleted_at IS NULL
           ORDER BY grade_level ASC, name ASC, section ASC, id ASC`,
      user.role === 'admin' ? [] : [userId]
    );

    const sections = (classRows as any[]).map((row) => ({
      id: Number(row.id),
      className: String(row.name || 'Grade 1').trim(),
      sectionName: String(row.section || 'Main Section').trim(),
      label: formatSectionLabel(row.name, row.section),
    }));

    // 2. Check if there is an existing non-finished ('draft' or 'active') live_games session
    let sessionGame: Record<string, any> | undefined;
    if (requestedGameId > 0) {
      const [gRows] = await pool.query(
        user.role === 'admin'
          ? `SELECT id, class_id, title, set_id, status, participation_mode, teams_config
             FROM live_games
             WHERE id = ? AND status IN ('draft', 'active')
             LIMIT 1`
          : `SELECT id, class_id, title, set_id, status, participation_mode, teams_config
             FROM live_games
             WHERE id = ? AND teacher_id = ? AND status IN ('draft', 'active')
             LIMIT 1`,
        user.role === 'admin' ? [requestedGameId] : [requestedGameId, userId]
      );
      sessionGame = (gRows as any[])[0];
    }

    if (!sessionGame && setId) {
      const [gRows] = await pool.query(
        `SELECT id, class_id, title, set_id, status, participation_mode, teams_config
         FROM live_games
         WHERE teacher_id = ? AND set_id = ? AND status IN ('draft', 'active')
         ORDER BY id DESC
         LIMIT 1`,
        [userId, setId]
      );
      sessionGame = (gRows as any[])[0];
    }

    // 3. Resolve selected section
    const validIds = new Set(sections.map((s) => s.id));
    let selectedClassId = 0;
    if (requestedClassId > 0 && validIds.has(requestedClassId)) {
      selectedClassId = requestedClassId;
    } else if (sessionGame && validIds.has(Number(sessionGame.class_id))) {
      selectedClassId = Number(sessionGame.class_id);
    } else if (preferredClassId > 0 && validIds.has(preferredClassId)) {
      selectedClassId = preferredClassId;
    } else if (sections.length > 0) {
      selectedClassId = sections[0].id;
    }

    const selectedSection = sections.find((s) => s.id === selectedClassId) ?? null;

    // 4. Load saved participants & team assignments if sessionGame exists
    let savedParticipantIds: number[] = [];
    let savedParticipants: Array<{
      id: number;
      name: string;
      studentNumber: string;
      avatarSeed: string;
      teamId: string | null;
    }> = [];

    if (sessionGame) {
      const [pRows] = await pool.query(
        `SELECT u.id, u.name, COALESCE(u.student_number, u.email) AS student_number, u.avatar_seed, lgr.team_id
         FROM live_game_results lgr
         JOIN users u ON u.id = lgr.student_id
         WHERE lgr.game_id = ?
         ORDER BY u.name ASC`,
        [Number(sessionGame.id)]
      );
      savedParticipants = (pRows as any[]).map((p) => ({
        id: Number(p.id),
        name: String(p.name || 'Student'),
        studentNumber: String(p.student_number || p.id),
        avatarSeed: String(p.avatar_seed || p.student_number || p.id || 'Student'),
        teamId: p.team_id ? String(p.team_id) : null,
      }));
      savedParticipantIds = savedParticipants.map((p) => p.id);
    }

    const participationMode: ParticipationMode =
      sessionGame?.participation_mode === 'individual' ? 'individual' : 'teams';
    const normalizedTeams = sessionGame
      ? normalizeTeamsConfig(parseRawTeamsJson(sessionGame.teams_config), savedParticipantIds)
      : createDefaultTeams(2);
    const validation = validateTeamSetup(participationMode, normalizedTeams, savedParticipantIds);
    const gameStatus = sessionGame ? (String(sessionGame.status) as 'draft' | 'active') : null;
    const isLocked = gameStatus === 'active';

    if (!selectedClassId) {
      return NextResponse.json(
        {
          sections,
          selectedClassId: null,
          selectedSection: null,
          date,
          students: [],
          presentCount: 0,
          totalCount: 0,
          roster: {
            gameId: sessionGame ? Number(sessionGame.id) : null,
            classId: sessionGame ? Number(sessionGame.class_id) : null,
            status: gameStatus,
            isLocked,
            hasSavedRoster: Boolean(sessionGame),
            participationMode,
            teams: normalizedTeams,
            validation,
            participantIds: savedParticipantIds,
            participants: savedParticipants,
          },
        },
        { headers: NO_STORE_HEADERS }
      );
    }

    // 5. Load enrolled students + today's attendance for selectedClassId
    const [studentRows] = await pool.query(
      `SELECT u.id,
              u.name,
              u.email,
              COALESCE(u.student_number, u.email) AS student_number,
              u.avatar_seed,
              att.status AS attendance_status
       FROM student_enrollments se
       JOIN users u ON u.id = se.student_id
       LEFT JOIN attendance att
         ON att.class_id = se.class_id
        AND att.student_id = se.student_id
        AND att.date = ?
       WHERE se.class_id = ?
         AND se.status = 'active'
       ORDER BY
         CASE WHEN att.status = 'present' THEN 0 ELSE 1 END ASC,
         u.name ASC`,
      [date, selectedClassId]
    );

    const students = (studentRows as any[]).map((row) => {
      const rawStatus = row.attendance_status ? String(row.attendance_status).toLowerCase() : 'unmarked';
      const isPresent = rawStatus === 'present';
      return {
        id: Number(row.id),
        name: String(row.name || 'Student'),
        email: row.email ? String(row.email) : '',
        studentNumber: String(row.student_number || row.id),
        avatarSeed: String(row.avatar_seed || row.student_number || row.id || 'Student'),
        attendanceStatus: rawStatus,
        isPresent,
      };
    });

    const presentCount = students.filter((s) => s.isPresent).length;
    const isSameSavedClass = Boolean(sessionGame && Number(sessionGame.class_id) === selectedClassId);

    return NextResponse.json(
      {
        sections,
        selectedClassId,
        selectedSection,
        date,
        students,
        presentCount,
        totalCount: students.length,
        roster: {
          gameId: sessionGame ? Number(sessionGame.id) : null,
          classId: sessionGame ? Number(sessionGame.class_id) : null,
          status: gameStatus,
          isLocked,
          hasSavedRoster: isSameSavedClass,
          participationMode,
          teams: isSameSavedClass ? normalizedTeams : createDefaultTeams(2),
          validation: isSameSavedClass
            ? validation
            : validateTeamSetup(participationMode, createDefaultTeams(2), []),
          participantIds: isSameSavedClass ? savedParticipantIds : [],
          participants: isSameSavedClass ? savedParticipants : [],
        },
      },
      { headers: NO_STORE_HEADERS }
    );
  } catch (error) {
    console.error('Live game roster GET error:', error);
    return NextResponse.json(
      { error: 'Failed to load section attendance and game roster' },
      { status: 500, headers: NO_STORE_HEADERS }
    );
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

    const body = await request.json();
    const classId = Number(body?.classId ?? 0);
    const requestedGameId = Number(body?.gameId ?? 0);
    const setId = body?.setId ? String(body.setId).trim() : null;
    const setTitle = normalizeSetTitle(body?.setTitle);
    const rawDate = String(body?.date ?? '').trim();
    const date = /^\d{4}-\d{2}-\d{2}$/.test(rawDate) ? rawDate : getServerLocalDateString();
    const rawGameType = String(body?.gameType ?? 'team').toLowerCase();
    const gameType = ['quiz', 'challenge', 'race', 'team'].includes(rawGameType) ? rawGameType : 'team';

    const requestedStudentIds: number[] = Array.isArray(body?.studentIds)
      ? Array.from(
        new Set(
          body.studentIds
            .map((v: unknown) => Number(v))
            .filter((n: number) => Number.isFinite(n) && n > 0)
        )
      )
      : [];

    if (!classId) {
      return NextResponse.json({ error: 'Valid Class/Section is required' }, { status: 400 });
    }

    if (requestedStudentIds.length === 0) {
      return NextResponse.json(
        { error: 'Please select at least one present student to add' },
        { status: 400 }
      );
    }

    // Verify class belongs to teacher
    const [classRows] = await pool.query(
      user.role === 'admin'
        ? 'SELECT id, name, section FROM classes WHERE id = ? AND deleted_at IS NULL LIMIT 1'
        : 'SELECT id, name, section FROM classes WHERE id = ? AND teacher_id = ? AND deleted_at IS NULL LIMIT 1',
      user.role === 'admin' ? [classId] : [classId, userId]
    );
    const classRecord = (classRows as any[])[0];
    if (!classRecord) {
      return NextResponse.json({ error: 'Section not found or unauthorized' }, { status: 404 });
    }

    // Verify all selected students are enrolled AND marked Present today in Attendance Sheet
    const placeholders = requestedStudentIds.map(() => '?').join(',');
    const [presentRows] = await pool.query(
      `SELECT u.id, u.name, COALESCE(u.student_number, u.email) AS student_number, u.avatar_seed
       FROM student_enrollments se
       JOIN users u ON u.id = se.student_id
       JOIN attendance att
         ON att.class_id = se.class_id
        AND att.student_id = se.student_id
        AND att.date = ?
        AND att.status = 'present'
       WHERE se.class_id = ?
         AND se.status = 'active'
         AND u.id IN (${placeholders})
       ORDER BY u.name ASC`,
      [date, classId, ...requestedStudentIds]
    );

    const verifiedStudents = (presentRows as any[]).map((row) => ({
      id: Number(row.id),
      name: String(row.name || 'Student'),
      studentNumber: String(row.student_number || row.id),
      avatarSeed: String(row.avatar_seed || row.student_number || row.id || 'Student'),
    }));

    if (verifiedStudents.length === 0) {
      return NextResponse.json(
        { error: 'Selected students must be marked Present today in the Attendance Sheet' },
        { status: 400 }
      );
    }

    const verifiedIds = verifiedStudents.map((s) => s.id);

    const conn = await pool.getConnection();
    let resolvedGameId = 0;
    let resolvedMode: ParticipationMode = 'teams';
    let prunedTeams: GameTeamAssignment[] = createDefaultTeams(2);

    try {
      await conn.beginTransaction();

      let existingSession: Record<string, any> | undefined;
      if (requestedGameId > 0) {
        const [existingRows] = await conn.query(
          user.role === 'admin'
            ? `SELECT id, class_id, status, participation_mode, teams_config
               FROM live_games
               WHERE id = ? AND status IN ('draft', 'active')
               FOR UPDATE`
            : `SELECT id, class_id, status, participation_mode, teams_config
               FROM live_games
               WHERE id = ? AND teacher_id = ? AND status IN ('draft', 'active')
               FOR UPDATE`,
          user.role === 'admin' ? [requestedGameId] : [requestedGameId, userId]
        );
        existingSession = (existingRows as any[])[0];
      }

      if (!existingSession && setId) {
        const [existingBySet] = await conn.query(
          `SELECT id, class_id, status, participation_mode, teams_config
           FROM live_games
           WHERE teacher_id = ? AND set_id = ? AND status IN ('draft', 'active')
           ORDER BY id DESC
           LIMIT 1
           FOR UPDATE`,
          [userId, setId]
        );
        existingSession = (existingBySet as any[])[0];
      }

      if (existingSession && String(existingSession.status) === 'active') {
        await conn.rollback();
        return NextResponse.json(
          { error: 'This game is currently live. Participants and teams are locked.' },
          { status: 409 }
        );
      }

      if (existingSession) {
        resolvedGameId = Number(existingSession.id);
        resolvedMode =
          existingSession.participation_mode === 'individual' ? 'individual' : 'teams';
        // If same section, preserve existing team names/colors and prune removed students;
        // if teacher switched section, reset team member assignments for the new section.
        const rawExistingTeams =
          Number(existingSession.class_id) === classId
            ? parseRawTeamsJson(existingSession.teams_config)
            : createDefaultTeams(2);
        prunedTeams = normalizeTeamsConfig(rawExistingTeams, verifiedIds);

        await conn.query(
          `UPDATE live_games
           SET class_id = ?,
               title = ?,
               session_name = ?,
               game_type = ?,
               set_id = COALESCE(?, set_id),
               participation_mode = ?,
               teams_config = ?::jsonb,
               updated_at = CURRENT_TIMESTAMP
           WHERE id = ?`,
          [
            classId,
            setTitle,
            setTitle,
            gameType,
            setId,
            resolvedMode,
            JSON.stringify(prunedTeams),
            resolvedGameId,
          ]
        );
      } else {
        prunedTeams = createDefaultTeams(2);
        const [insertRes] = await conn.query(
          `INSERT INTO live_games (class_id, teacher_id, title, session_name, game_type, status, set_id, participation_mode, teams_config)
           VALUES (?, ?, ?, ?, ?, 'draft', ?, ?, ?::jsonb)`,
          [
            classId,
            userId,
            setTitle,
            setTitle,
            gameType,
            setId,
            resolvedMode,
            JSON.stringify(prunedTeams),
          ]
        );
        resolvedGameId = Number((insertRes as any).insertId);
      }

      const idPlaceholders = verifiedIds.map(() => '?').join(',');
      await conn.query(
        `DELETE FROM live_game_results WHERE game_id = ? AND student_id NOT IN (${idPlaceholders})`,
        [resolvedGameId, ...verifiedIds]
      );

      for (const studentId of verifiedIds) {
        const meta =
          resolvedMode === 'teams'
            ? findStudentTeamMeta(prunedTeams, studentId)
            : { teamId: null, teamName: null };
        await conn.query(
          `INSERT INTO live_game_results (game_id, student_id, score, result_status, team_id, team_name)
           VALUES (?, ?, 0, 'joined', ?, ?)
           ON CONFLICT (game_id, student_id) DO UPDATE SET
             result_status = 'joined',
             team_id = EXCLUDED.team_id,
             team_name = EXCLUDED.team_name`,
          [resolvedGameId, studentId, meta.teamId, meta.teamName]
        );
      }

      await conn.commit();
    } catch (txErr) {
      await conn.rollback();
      throw txErr;
    } finally {
      conn.release();
    }

    const validation = validateTeamSetup(resolvedMode, prunedTeams, verifiedIds);
    const enrichedParticipants = verifiedStudents.map((s) => ({
      ...s,
      teamId: resolvedMode === 'teams' ? findStudentTeamMeta(prunedTeams, s.id).teamId : null,
    }));

    return NextResponse.json({
      success: true,
      gameId: resolvedGameId,
      status: 'draft',
      isLocked: false,
      classId,
      className: String(classRecord.name || '').trim(),
      sectionName: String(classRecord.section || '').trim(),
      sectionLabel: formatSectionLabel(classRecord.name, classRecord.section),
      participationMode: resolvedMode,
      teams: prunedTeams,
      validation,
      participants: enrichedParticipants,
      participantIds: verifiedIds,
    });
  } catch (error) {
    console.error('Live game roster POST error:', error);
    return NextResponse.json(
      { error: 'Failed to save game participants' },
      { status: 500 }
    );
  }
}

export async function PUT(request: Request) {
  try {
    const user = await getCurrentUser('teacher');
    if (!user || (user.role !== 'teacher' && user.role !== 'admin')) {
      return NextResponse.json({ error: 'Not authenticated or unauthorized' }, { status: 401 });
    }
    const userId = user.id;

    await ensureLiveGameSchema();

    const body = await request.json();
    const requestedGameId = Number(body?.gameId ?? 0);
    const setId = body?.setId ? String(body.setId).trim() : null;
    const setTitle = body?.setTitle ? normalizeSetTitle(body.setTitle) : null;
    const participationMode: ParticipationMode =
      body?.participationMode === 'individual' ? 'individual' : 'teams';
    const removeStudentId = body?.removeStudentId ? Number(body.removeStudentId) : 0;

    const conn = await pool.getConnection();
    let resolvedGameId = 0;
    let resolvedClassId = 0;
    let finalTeams: GameTeamAssignment[] = [];
    let remainingParticipants: Array<{
      id: number;
      name: string;
      studentNumber: string;
      avatarSeed: string;
      teamId: string | null;
    }> = [];

    try {
      await conn.beginTransaction();

      let sessionRow: Record<string, any> | undefined;
      if (requestedGameId > 0) {
        const [rows] = await conn.query(
          user.role === 'admin'
            ? `SELECT id, class_id, status, title, teams_config
               FROM live_games
               WHERE id = ?
               FOR UPDATE`
            : `SELECT id, class_id, status, title, teams_config
               FROM live_games
               WHERE id = ? AND teacher_id = ?
               FOR UPDATE`,
          user.role === 'admin' ? [requestedGameId] : [requestedGameId, userId]
        );
        sessionRow = (rows as any[])[0];
      }

      if (!sessionRow && setId) {
        const [rows] = await conn.query(
          `SELECT id, class_id, status, title, teams_config
           FROM live_games
           WHERE teacher_id = ? AND set_id = ? AND status IN ('draft', 'active')
           ORDER BY id DESC
           LIMIT 1
           FOR UPDATE`,
          [userId, setId]
        );
        sessionRow = (rows as any[])[0];
      }

      if (!sessionRow) {
        await conn.rollback();
        return NextResponse.json(
          { error: 'Add students to this game first before saving teams.' },
          { status: 404 }
        );
      }

      if (String(sessionRow.status) === 'active') {
        await conn.rollback();
        return NextResponse.json(
          { error: 'This game is currently live. Mode and team assignments are locked.' },
          { status: 409 }
        );
      }

      if (String(sessionRow.status) === 'finished') {
        await conn.rollback();
        return NextResponse.json(
          { error: 'This game session has already finished.' },
          { status: 409 }
        );
      }

      resolvedGameId = Number(sessionRow.id);
      resolvedClassId = Number(sessionRow.class_id);

      // Optional single-student removal from roster (also removes them from their team)
      if (removeStudentId > 0) {
        await conn.query(
          'DELETE FROM live_game_results WHERE game_id = ? AND student_id = ?',
          [resolvedGameId, removeStudentId]
        );
      }

      const [rosterRows] = await conn.query(
        `SELECT u.id, u.name, COALESCE(u.student_number, u.email) AS student_number, u.avatar_seed
         FROM live_game_results lgr
         JOIN users u ON u.id = lgr.student_id
         WHERE lgr.game_id = ?
         ORDER BY u.name ASC`,
        [resolvedGameId]
      );

      const activeIds = (rosterRows as any[]).map((r) => Number(r.id));
      const rawTeamsInput =
        body?.teams !== undefined
          ? body.teams
          : parseRawTeamsJson(sessionRow.teams_config);
      finalTeams = pruneRemovedRosterStudents(
        normalizeTeamsConfig(rawTeamsInput, activeIds),
        activeIds
      );

      await conn.query(
        `UPDATE live_games
         SET participation_mode = ?,
             teams_config = ?::jsonb,
             title = COALESCE(?, title),
             updated_at = CURRENT_TIMESTAMP
         WHERE id = ?`,
        [participationMode, JSON.stringify(finalTeams), setTitle, resolvedGameId]
      );

      for (const sid of activeIds) {
        const meta =
          participationMode === 'teams'
            ? findStudentTeamMeta(finalTeams, sid)
            : { teamId: null, teamName: null };
        await conn.query(
          `UPDATE live_game_results
           SET team_id = ?, team_name = ?
           WHERE game_id = ? AND student_id = ?`,
          [meta.teamId, meta.teamName, resolvedGameId, sid]
        );
      }

      remainingParticipants = (rosterRows as any[]).map((r) => {
        const sid = Number(r.id);
        return {
          id: sid,
          name: String(r.name || 'Student'),
          studentNumber: String(r.student_number || sid),
          avatarSeed: String(r.avatar_seed || r.student_number || sid || 'Student'),
          teamId:
            participationMode === 'teams' ? findStudentTeamMeta(finalTeams, sid).teamId : null,
        };
      });

      await conn.commit();
    } catch (txErr) {
      await conn.rollback();
      throw txErr;
    } finally {
      conn.release();
    }

    const participantIds = remainingParticipants.map((p) => p.id);
    const validation = validateTeamSetup(participationMode, finalTeams, participantIds);

    return NextResponse.json({
      success: true,
      gameId: resolvedGameId,
      classId: resolvedClassId,
      status: 'draft',
      isLocked: false,
      participationMode,
      teams: finalTeams,
      participants: remainingParticipants,
      participantIds,
      validation,
    });
  } catch (error) {
    console.error('Live game roster PUT error:', error);
    return NextResponse.json(
      { error: 'Failed to save team assignments' },
      { status: 500 }
    );
  }
}
