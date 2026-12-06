import { describe, it, after } from 'node:test';
import assert from 'node:assert/strict';
import dotenv from 'dotenv';
import {
  MIN_TEAMS,
  MAX_TEAMS,
  DEFAULT_TEAM_PRESETS,
  createDefaultTeams,
  addTeam,
  removeTeam,
  setTeamCount,
  renameTeam,
  recolorTeam,
  moveStudentToTeam,
  pruneRemovedRosterStudents,
  autoAssignRandomly,
  balanceTeamSizes,
  getUnassignedParticipantIds,
  validateTeamSetup,
  distributeTeamScoresToMembers,
} from '../lib/liveGameTeams';

dotenv.config({ path: '.env.local' });
dotenv.config();

describe('Group & Team Management (lib/liveGameTeams)', () => {
  it('creates default teams with preset names and colors clamped to 2..8', () => {
    const two = createDefaultTeams(1);
    assert.equal(two.length, MIN_TEAMS);
    assert.equal(two[0].name, 'Red Rockets');
    assert.equal(two[1].name, 'Blue Bolts');

    const eight = createDefaultTeams(12);
    assert.equal(eight.length, MAX_TEAMS);
    assert.equal(eight[7].name, DEFAULT_TEAM_PRESETS[7].name);
  });

  it('autoAssignRandomly splits present students evenly across 2..8 teams with zero unassigned', () => {
    const participantIds = Array.from({ length: 19 }, (_, idx) => idx + 101);
    for (let teamCount = MIN_TEAMS; teamCount <= MAX_TEAMS; teamCount++) {
      let seed = 42 + teamCount;
      const seededRng = () => {
        seed = (seed * 1664525 + 1013904223) % 4294967296;
        return seed / 4294967296;
      };

      const initialTeams = createDefaultTeams(teamCount);
      const assigned = autoAssignRandomly(initialTeams, participantIds, seededRng);

      assert.equal(assigned.length, teamCount);
      const allAssigned = assigned.flatMap((t) => t.memberIds);
      assert.equal(allAssigned.length, participantIds.length);
      assert.deepEqual(
        [...allAssigned].sort((a, b) => a - b),
        [...participantIds].sort((a, b) => a - b)
      );

      const validation = validateTeamSetup('teams', assigned, participantIds);
      assert.equal(validation.unassignedIds.length, 0);
      assert.ok(validation.sizeDifference <= 1, `Expected size diff <= 1 for ${teamCount} teams`);
      assert.equal(validation.hasSizeImbalanceWarning, false);
      assert.equal(validation.canStartGame, true);
    }
  });

  it('balanceTeamSizes evens out skewed manual moves and assigns unassigned students', () => {
    const participants = [1, 2, 3, 4, 5, 6, 7, 8];
    const skewedTeams = [
      { id: 'team-1', name: 'Red Rockets', color: '#ef4444', memberIds: [1, 2, 3, 4, 5, 6] },
      { id: 'team-2', name: 'Blue Bolts', color: '#3b82f6', memberIds: [7] },
      { id: 'team-3', name: 'Green Giants', color: '#10b981', memberIds: [] },
    ];
    // Note: student 8 is currently unassigned
    assert.deepEqual(getUnassignedParticipantIds(skewedTeams, participants), [8]);

    const balanced = balanceTeamSizes(skewedTeams, participants);
    const sizes = balanced.map((t) => t.memberIds.length);
    assert.equal(Math.max(...sizes) - Math.min(...sizes) <= 1, true);
    assert.equal(getUnassignedParticipantIds(balanced, participants).length, 0);
    assert.deepEqual(
      balanced.flatMap((t) => t.memberIds).sort((a, b) => a - b),
      participants
    );
  });

  it('supports moving students between teams, moving to Unassigned, team add/remove bounds, and rename/recolor', () => {
    const participants = [10, 20, 30, 40];
    let teams = [
      { id: 'team-1', name: 'Red Rockets', color: '#ef4444', memberIds: [10, 20] },
      { id: 'team-2', name: 'Blue Bolts', color: '#3b82f6', memberIds: [30, 40] },
    ];

    // Move student 20 from team-1 to team-2
    teams = moveStudentToTeam(teams, 20, 'team-2');
    assert.deepEqual(teams[0].memberIds, [10]);
    assert.deepEqual(teams[1].memberIds, [30, 40, 20]);

    // Move student 30 to Unassigned (null)
    teams = moveStudentToTeam(teams, 30, null);
    assert.deepEqual(teams[1].memberIds, [40, 20]);
    assert.deepEqual(getUnassignedParticipantIds(teams, participants), [30]);

    // Rename & recolor
    teams = renameTeam(teams, 'team-1', 'Crimson Comets');
    teams = recolorTeam(teams, 'team-1', '#dc2626');
    assert.equal(teams[0].name, 'Crimson Comets');
    assert.equal(teams[0].color, '#dc2626');

    // Add a 3rd team, assign student 30 to it, then remove that 3rd team -> student 30 returns to Unassigned
    teams = addTeam(teams);
    assert.equal(teams.length, 3);
    const thirdTeamId = teams[2].id;
    teams = moveStudentToTeam(teams, 30, thirdTeamId);
    assert.equal(getUnassignedParticipantIds(teams, participants).length, 0);

    teams = removeTeam(teams, thirdTeamId);
    assert.equal(teams.length, 2);
    assert.deepEqual(getUnassignedParticipantIds(teams, participants), [30]);

    // Cannot remove below MIN_TEAMS (2) or exceed MAX_TEAMS (8)
    const afterInvalidRemove = removeTeam(teams, 'team-1');
    assert.equal(afterInvalidRemove.length, MIN_TEAMS);
    const cappedAtEight = setTeamCount(teams, 99);
    assert.equal(cappedAtEight.length, MAX_TEAMS);
  });

  it('prunes students from their team when removed from the game roster', () => {
    const teams = [
      { id: 'team-1', name: 'Red Rockets', color: '#ef4444', memberIds: [101, 102] },
      { id: 'team-2', name: 'Blue Bolts', color: '#3b82f6', memberIds: [103, 104] },
    ];

    // Student 102 and 104 removed from roster
    const updatedRoster = [101, 103];
    const pruned = pruneRemovedRosterStudents(teams, updatedRoster);
    assert.deepEqual(pruned[0].memberIds, [101]);
    assert.deepEqual(pruned[1].memberIds, [103]);
  });

  it('warns (without blocking) when team sizes differ by > 1, blocks when unassigned in Teams mode, and never blocks in Individual mode', () => {
    const participants = [1, 2, 3, 4, 5];

    // All assigned, sizes 4 vs 1 (diff = 3 > 1) -> warning only, NOT blocked
    const unevenTeams = [
      { id: 'team-1', name: 'Red Rockets', color: '#ef4444', memberIds: [1, 2, 3, 4] },
      { id: 'team-2', name: 'Blue Bolts', color: '#3b82f6', memberIds: [5] },
    ];
    const unevenValidation = validateTeamSetup('teams', unevenTeams, participants);
    assert.equal(unevenValidation.hasSizeImbalanceWarning, true);
    assert.equal(unevenValidation.isBlockedByUnassigned, false);
    assert.equal(unevenValidation.canStartGame, true);

    // Unassigned student 5 -> blocked in Teams mode
    const withUnassigned = moveStudentToTeam(unevenTeams, 5, null);
    const blockedValidation = validateTeamSetup('teams', withUnassigned, participants);
    assert.deepEqual(blockedValidation.unassignedIds, [5]);
    assert.equal(blockedValidation.isBlockedByUnassigned, true);
    assert.equal(blockedValidation.canStartGame, false);

    // Individual mode -> never blocked even with unassigned team state
    const soloValidation = validateTeamSetup('individual', withUnassigned, participants);
    assert.equal(soloValidation.isBlockedByUnassigned, false);
    assert.equal(soloValidation.canStartGame, true);
  });
});

describe('Team Scoring Distribution & Assessment Grades Recording', () => {
  it('distributes each team total score to its final members, uses end-of-game team after moves, and omits absent students', () => {
    const rosterIds = [11, 12, 13, 14]; // Student 99 is absent (not in rosterIds)
    let activeTeams = [
      { id: 'team-1', name: 'Red Rockets', color: '#ef4444', memberIds: [11, 12] },
      { id: 'team-2', name: 'Blue Bolts', color: '#3b82f6', memberIds: [13, 14] },
    ];

    // Student 12 is moved from Red Rockets to Blue Bolts BEFORE the game ends
    activeTeams = moveStudentToTeam(activeTeams, 12, 'team-2');

    // Game ends: Red Rockets earned 15/15, Blue Bolts earned 9/15
    // Also verify clamping (> maxPoints -> maxPoints) and absent exclusion (student 99 ignored)
    const distributed = distributeTeamScoresToMembers({
      maxPoints: 15,
      rosterStudentIds: rosterIds,
      teams: [
        { ...activeTeams[0], score: 18 }, // clamped to 15
        { ...activeTeams[1], memberIds: [...activeTeams[1].memberIds, 99], score: 9 },
      ],
    });

    const byStudent = new Map(distributed.map((d) => [d.studentId, d]));
    assert.equal(byStudent.size, 4);
    assert.equal(byStudent.has(99), false, 'Absent student must not receive a score');

    assert.equal(byStudent.get(11)?.score, 15);
    assert.equal(byStudent.get(11)?.teamName, 'Red Rockets');

    // Student 12 moved to Blue Bolts before game ended -> gets 9, NOT 15
    assert.equal(byStudent.get(12)?.score, 9);
    assert.equal(byStudent.get(12)?.teamId, 'team-2');
    assert.equal(byStudent.get(12)?.teamName, 'Blue Bolts');

    assert.equal(byStudent.get(13)?.score, 9);
    assert.equal(byStudent.get(14)?.score, 9);
  });

  it('persists team scores idempotently to Assessment Grades in DB, honoring mid-game moves and leaving absent students blank', async (t) => {
    if (!process.env.DATABASE_URL && !process.env.POSTGRES_URL) {
      t.skip('No DATABASE_URL configured; skipping DB integration check');
      return;
    }

    const { default: pool } = await import('../lib/db');
    const { recordFinishedLiveGameToGrades, ensureLiveGameSchema } = await import(
      '../lib/liveGameGrades'
    );

    await ensureLiveGameSchema();

    const suffix = `${Date.now()}_${Math.floor(Math.random() * 10000)}`;
    let teacherId = 0;
    let classId = 0;
    const studentIds: number[] = [];
    let gameId = 0;
    let activityId = 0;

    try {
      // 1. Create isolated test teacher, section, 4 present students + 1 absent student
      const [teacherRes] = await pool.query(
        `INSERT INTO users (name, email, password_hash, user_type) VALUES (?, ?, 'hash', 'teacher')`,
        [`Test Teacher ${suffix}`, `teacher_teamtest_${suffix}@example.com`]
      );
      teacherId = Number((teacherRes as { insertId?: number }).insertId);

      const [classRes] = await pool.query(
        `INSERT INTO classes (name, grade_level, section, teacher_id) VALUES (?, 6, ?, ?)`,
        [`Grade 6 TeamTest ${suffix}`, `TT-${suffix.slice(-4)}`, teacherId]
      );
      classId = Number((classRes as { insertId?: number }).insertId);

      for (let i = 1; i <= 5; i++) {
        const [stuRes] = await pool.query(
          `INSERT INTO users (name, email, password_hash, user_type) VALUES (?, ?, 'hash', 'student')`,
          [`Learner ${i} ${suffix}`, `student_${i}_${suffix}@example.com`]
        );
        const sid = Number((stuRes as { insertId?: number }).insertId);
        studentIds.push(sid);
        await pool.query(
          `INSERT INTO student_enrollments (class_id, student_id, status) VALUES (?, ?, 'active')`,
          [classId, sid]
        );
      }

      const [s1, s2, s3, s4, absentS5] = studentIds;
      const presentRoster = [s1, s2, s3, s4];

      // 2. Create draft live game with initial teams: Red=[s1, s2, s3], Blue=[s4] (absentS5 not added)
      const initialTeams = [
        { id: 'team-1', name: 'Red Rockets', color: '#ef4444', memberIds: [s1, s2, s3] },
        { id: 'team-2', name: 'Blue Bolts', color: '#3b82f6', memberIds: [s4] },
      ];
      const [gameRes] = await pool.query(
        `INSERT INTO live_games (class_id, teacher_id, title, session_name, game_type, status, set_id, participation_mode, teams_config)
         VALUES (?, ?, 'Fractions Relay', 'Fractions Relay', 'team', 'active', ?, 'teams', ?::jsonb)`,
        [classId, teacherId, `set-${suffix}`, JSON.stringify(initialTeams)]
      );
      gameId = Number((gameRes as { insertId?: number }).insertId);

      for (const sid of presentRoster) {
        await pool.query(
          `INSERT INTO live_game_results (game_id, student_id, score, result_status) VALUES (?, ?, 0, 'joined')`,
          [gameId, sid]
        );
      }

      // 3. Move s3 from Red Rockets to Blue Bolts BEFORE the game ends
      const finalTeams = moveStudentToTeam(initialTeams, s3, 'team-2');

      // 4. Finish game: Red Rockets = 10/10, Blue Bolts = 7/10
      const result1 = await recordFinishedLiveGameToGrades({
        teacherUserId: teacherId,
        gameId,
        classId,
        setId: `set-${suffix}`,
        setTitle: 'Fractions Relay',
        gameType: 'team',
        participationMode: 'teams',
        maxPoints: 10,
        teams: [
          { ...finalTeams[0], score: 10 },
          { ...finalTeams[1], score: 7 },
        ],
      });
      activityId = result1.activityId;

      assert.equal(result1.activityTitle, 'Live Game: Fractions Relay');
      assert.equal(result1.maxPoints, 10);
      assert.equal(result1.recordedParticipantsCount, 4);

      const learnerMap = new Map(result1.learners.map((l) => [l.studentId, l]));
      assert.equal(learnerMap.get(s1)?.gameScore, 10);
      assert.equal(learnerMap.get(s2)?.gameScore, 10);
      // s3 ended the game in Blue Bolts -> gets 7, not 10!
      assert.equal(learnerMap.get(s3)?.gameScore, 7);
      assert.equal(learnerMap.get(s4)?.gameScore, 7);
      // Absent student s5 gets null ("—"), NOT 0, and is excluded from averages
      assert.equal(learnerMap.get(absentS5)?.gameScore, null);
      assert.equal(learnerMap.get(absentS5)?.average, null);

      // Activity average: (10 + 10 + 7 + 7) / 4 = 8.5 / 10 = 85%
      assert.equal(result1.activityAverage, 85);
      assert.equal(result1.classGradeAverage, 85);

      // 5. Idempotency check: finishing/retrying the same game session does NOT create duplicate rows
      const result2 = await recordFinishedLiveGameToGrades({
        teacherUserId: teacherId,
        gameId,
        classId,
        setId: `set-${suffix}`,
        setTitle: 'Fractions Relay',
        gameType: 'team',
        participationMode: 'teams',
        maxPoints: 10,
        teams: [
          { ...finalTeams[0], score: 10 },
          { ...finalTeams[1], score: 7 },
        ],
      });
      assert.equal(result2.activityId, activityId);

      const [actCountRows] = await pool.query(
        'SELECT COUNT(*) AS cnt FROM activities WHERE live_game_id = ?',
        [gameId]
      );
      assert.equal(Number((actCountRows as Array<{ cnt: unknown }>)[0].cnt), 1);

      const [subRows] = await pool.query(
        'SELECT student_id, score FROM activity_submissions WHERE activity_id = ?',
        [activityId]
      );
      assert.equal((subRows as unknown[]).length, 4);
    } finally {
      if (activityId > 0) {
        await pool.query('DELETE FROM activity_submissions WHERE activity_id = ?', [activityId]);
        await pool.query('DELETE FROM activities WHERE id = ?', [activityId]);
      }
      if (gameId > 0) {
        await pool.query('DELETE FROM live_game_results WHERE game_id = ?', [gameId]);
        await pool.query('DELETE FROM live_games WHERE id = ?', [gameId]);
      }
      if (classId > 0) {
        await pool.query('DELETE FROM student_enrollments WHERE class_id = ?', [classId]);
        await pool.query('DELETE FROM classes WHERE id = ?', [classId]);
      }
      if (studentIds.length > 0) {
        const ph = studentIds.map(() => '?').join(',');
        await pool.query(`DELETE FROM users WHERE id IN (${ph})`, studentIds);
      }
      if (teacherId > 0) {
        await pool.query('DELETE FROM users WHERE id = ?', [teacherId]);
      }
    }
  });

  after(async () => {
    try {
      const { default: pool } = await import('../lib/db');
      if (typeof (pool as { end?: () => Promise<void> }).end === 'function') {
        await (pool as { end: () => Promise<void> }).end();
      }
    } catch {
      // ignore pool close errors
    }
  });
});
