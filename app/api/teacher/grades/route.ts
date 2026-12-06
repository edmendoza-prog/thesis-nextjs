import { NextResponse } from 'next/server';
import pool from '@/lib/db';
import { getCurrentUser } from '@/lib/auth';

export async function GET(request: Request) {
  try {
    const user = await getCurrentUser('teacher');
    if (!user || (user.role !== 'teacher' && user.role !== 'admin')) {
      return NextResponse.json({ error: 'Not authenticated or unauthorized' }, { status: 401 });
    }
    const userId = user.id;

    const { searchParams } = new URL(request.url);
    const startDateParam = searchParams.get('startDate');
    const endDateParam = searchParams.get('endDate');

    const [
      [rows],
      [studentRows],
      [availableStudentRows],
      [attendanceRows],
    ] = await Promise.all([
      pool.query(`
        SELECT c.id,
               c.name,
               c.section,
               COUNT(DISTINCT se.student_id) AS student_count,
               COUNT(DISTINCT CASE
                 WHEN a.deleted_at IS NULL
                   AND (a.description IS NULL OR (a.description NOT LIKE '%"source":"classroom_gradebook"%' AND a.description NOT LIKE '%"source":"gradebook"%'))
                 THEN a.id
               END) AS activity_count
        FROM classes c
        LEFT JOIN student_enrollments se
          ON se.class_id = c.id AND se.status = 'active'
        LEFT JOIN activities a
          ON a.class_id = c.id
        WHERE c.teacher_id = ? AND c.deleted_at IS NULL
        GROUP BY c.id, c.name, c.section
        ORDER BY c.id ASC
      `, [userId]),
      pool.query(`
        SELECT se.class_id, u.id, u.name, COALESCE(u.student_number, u.email) AS student_number,
               u.email, u.avatar_seed, u.created_at, COALESCE(u.life_span, 100) AS life_span
        FROM student_enrollments se
        JOIN classes c ON c.id = se.class_id
        JOIN users u ON u.id = se.student_id
        WHERE se.status = 'active' AND c.teacher_id = ?
        ORDER BY u.name ASC
      `, [userId]),
      pool.query(`
        SELECT u.id, u.name, u.email, u.avatar_seed
        FROM users u
        WHERE u.user_type = 'student'
          AND u.id NOT IN (
            SELECT student_id FROM student_enrollments se
            JOIN classes c ON c.id = se.class_id
            WHERE c.teacher_id = ? AND se.status = 'active'
          )
        ORDER BY u.name ASC
      `, [userId]),
      pool.query(`
        SELECT a.class_id, a.student_id, DATE_FORMAT(a.date, '%Y-%m-%d') AS date, a.status
        FROM attendance a
        JOIN classes c ON c.id = a.class_id
        WHERE c.teacher_id = ?
        ORDER BY a.date DESC
      `, [userId]),
    ]);

    const [
      [scoreRows],
      [activityRows],
      [lessonCountRows],
    ] = await Promise.all([
      pool.query(`
        SELECT a.class_id, a.id AS activity_id, a.title, a.total_points, a.due_date, s.student_id, s.score, s.max_score, ROUND((s.score / s.max_score) * 100, 1) AS percentage
        FROM activity_submissions s
        JOIN activities a ON a.id = s.activity_id
        JOIN classes c ON c.id = a.class_id
        WHERE c.teacher_id = ? AND a.deleted_at IS NULL
        ORDER BY a.due_date ASC, a.created_at ASC
      `, [userId]),
      pool.query(`
        SELECT a.id, a.class_id, a.title, a.total_points, a.activity_type, a.description, a.due_date, a.live_game_id
        FROM activities a
        JOIN classes c ON c.id = a.class_id
        WHERE c.teacher_id = ? AND a.deleted_at IS NULL
        ORDER BY a.created_at ASC, a.id ASC
      `, [userId]),
      pool.query(`
        SELECT class_id, COUNT(*) AS count
        FROM lessons
        WHERE is_visible = 1
        GROUP BY class_id
      `),
    ]);
    const lessonsByClass = new Map<number, number>();
    (lessonCountRows as any[]).forEach((l) => lessonsByClass.set(Number(l.class_id), Number(l.count || 0)));

    const activityMaxById = new Map<number, number>();
    const activitiesByClass = new Map<number, any[]>();
    (activityRows as any[]).forEach((activity) => {
      let parsedType: string | undefined;
      let parsedMax: number | undefined;
      let parsedLiveGameId: number | undefined =
        activity.live_game_id != null ? Number(activity.live_game_id) : undefined;
      let isClassroomOnly = false;
      if (activity.description) {
        try {
          const desc = typeof activity.description === 'string' ? JSON.parse(activity.description) : activity.description;
          if (desc?.source === 'classroom_gradebook' || desc?.source === 'gradebook' || desc?.source === 'live_game') {
            isClassroomOnly = true;
          }
          if (desc?.activityTypeLabel) parsedType = String(desc.activityTypeLabel);
          else if (desc?.category && ['Quiz', 'Seatwork', 'Exam', 'Live game'].includes(String(desc.category))) parsedType = String(desc.category);
          if (desc?.maxPoints !== undefined && Number.isFinite(Number(desc.maxPoints)) && Number(desc.maxPoints) > 0) {
            parsedMax = Number(desc.maxPoints);
          }
          if (parsedLiveGameId === undefined && desc?.liveGameId && Number.isFinite(Number(desc.liveGameId))) {
            parsedLiveGameId = Number(desc.liveGameId);
          }
        } catch {
          // ignore non-JSON description
        }
      }
      if (!parsedType) {
        const rawType = String(activity.activity_type || '').toLowerCase();
        if (rawType === 'quiz') parsedType = 'Quiz';
        else if (rawType === 'exam') parsedType = 'Exam';
        else if (rawType === 'assignment') parsedType = 'Seatwork';
        else if (rawType === 'game') parsedType = 'Live game';
      }
      const maxScore = parsedMax ?? Number(activity.total_points ?? 100);
      activityMaxById.set(Number(activity.id), maxScore);

      const activities = activitiesByClass.get(Number(activity.class_id)) ?? [];
      activities.push({
        id: Number(activity.id),
        title: activity.title,
        maxScore,
        type: parsedType,
        liveGameId: parsedLiveGameId,
        isClassroomOnly,
        dueDate: activity.due_date,
      });
      activitiesByClass.set(Number(activity.class_id), activities);
    });
    const studentsByClass = new Map<number, any[]>();
    (studentRows as any[]).forEach((student) => {
      const list = studentsByClass.get(Number(student.class_id)) ?? [];
      list.push(student);
      studentsByClass.set(Number(student.class_id), list);
    });
    const attendanceByStudent = new Map<string, any>();
    (attendanceRows as any[]).forEach((row) => {
      const dateStr = String(row.date ?? '').slice(0, 10);
      attendanceByStudent.set(`${row.class_id}:${row.student_id}:${dateStr}`, row);
    });
    const earnedByStudent = new Map<string, number>();
    const maxByStudent = new Map<string, number>();
    const scoreByStudent = new Map<string, number>();
    const assessmentsByStudent = new Map<string, any[]>();
    const earnedByActivity = new Map<number, number>();
    const countByActivity = new Map<number, number>();
    (scoreRows as any[]).forEach((row) => {
      if (row.score == null) return;
      const numericScore = Number(row.score);
      if (!Number.isFinite(numericScore)) return;
      const actId = Number(row.activity_id);
      const maxScore = Number(activityMaxById.get(actId) ?? row.max_score ?? row.total_points ?? 100);
      if (!Number.isFinite(maxScore) || maxScore <= 0) return;

      earnedByActivity.set(actId, (earnedByActivity.get(actId) ?? 0) + numericScore);
      countByActivity.set(actId, (countByActivity.get(actId) ?? 0) + 1);

      const studentKey = `${row.class_id}:${row.student_id}`;
      const percentage = Number(((numericScore / maxScore) * 100).toFixed(1));
      const assessments = assessmentsByStudent.get(studentKey) ?? [];
      assessments.push({
        id: actId,
        title: row.title,
        score: numericScore,
        maxScore,
        percentage,
      });
      assessmentsByStudent.set(studentKey, assessments);
      earnedByStudent.set(studentKey, (earnedByStudent.get(studentKey) ?? 0) + numericScore);
      maxByStudent.set(studentKey, (maxByStudent.get(studentKey) ?? 0) + maxScore);
    });
    activitiesByClass.forEach((acts) => {
      acts.forEach((act) => {
        const cnt = countByActivity.get(act.id) ?? 0;
        const sumEarned = earnedByActivity.get(act.id) ?? 0;
        act.gradedCount = cnt;
        act.averagePercentage =
          cnt > 0 && act.maxScore > 0
            ? Number(((sumEarned / (cnt * act.maxScore)) * 100).toFixed(1))
            : null;
      });
    });
    earnedByStudent.forEach((earned, studentKey) => {
      const totalMax = maxByStudent.get(studentKey) ?? 0;
      if (totalMax > 0) {
        scoreByStudent.set(studentKey, Number(((earned / totalMax) * 100).toFixed(1)));
      }
    });
    let dates: string[] = [];
    if (startDateParam && endDateParam) {
      const [sy, sm, sd] = startDateParam.split('-').map(Number);
      const [ey, em, ed] = endDateParam.split('-').map(Number);
      if (sy && sm && sd && ey && em && ed) {
        const cur = new Date(sy, sm - 1, sd, 12, 0, 0);
        const end = new Date(ey, em - 1, ed, 12, 0, 0);
        const maxDays = 31;
        let count = 0;
        while (cur <= end && count < maxDays) {
          const y = cur.getFullYear();
          const m = String(cur.getMonth() + 1).padStart(2, '0');
          const d = String(cur.getDate()).padStart(2, '0');
          dates.push(`${y}-${m}-${d}`);
          cur.setDate(cur.getDate() + 1);
          count++;
        }
      }
    }

    if (dates.length === 0) {
      const today = new Date();
      dates = Array.from({ length: 7 }, (_, index) => {
        const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() - (6 - index), 12, 0, 0);
        const y = d.getFullYear();
        const m = String(d.getMonth() + 1).padStart(2, '0');
        const day = String(d.getDate()).padStart(2, '0');
        return `${y}-${m}-${day}`;
      });
    }

    return NextResponse.json({
      grades: (rows as any[]).map((row) => {
        const sectionName = String(row.section ?? '').trim() || 'Main Section';
        const classStudents = studentsByClass.get(Number(row.id)) ?? [];
        return {
          id: Number(row.id),
          name: String(row.name),
          section: row.section ?? '',
          students: Number(row.student_count ?? 0),
          activities: Number(row.activity_count ?? 0),
          sections: [{
            id: Number(row.id),
            name: sectionName,
            activities: activitiesByClass.get(Number(row.id)) ?? [],
            lessonCount: lessonsByClass.get(Number(row.id)) ?? 0,
            homeworkCount: Number(row.activity_count ?? 0),
            studentList: classStudents.map((student) => {
              const percentage = scoreByStudent.get(`${row.id}:${student.id}`) ?? 0;
              const lifeVal = Number(student.life_span ?? 100);
              const hearts = lifeVal <= 5 ? Math.max(1, Math.min(5, Math.round(lifeVal))) : Math.max(1, Math.min(5, Math.round(lifeVal / 20)));
              return {
                id: String(student.student_number),
                userId: Number(student.id),
                name: student.name,
                email: student.email ? String(student.email) : '',
                avatarSeed: student.avatar_seed || student.student_number || String(student.id) || 'Student',
                createdAt: student.created_at ? new Date(student.created_at).toISOString() : undefined,
                lifeSpan: lifeVal,
                hearts,
                percentage,
                status: percentage >= 90 ? 'Excellent' : percentage >= 75 ? 'Good' : 'Needs Improvement',
                attendance: dates.map((date) => {
                  const record = attendanceByStudent.get(`${row.id}:${student.id}:${date}`);
                  const status = record?.status ? String(record.status) : 'unmarked';
                  return {
                    date,
                    status,
                    attended: status === 'present' || status === 'late',
                  };
                }),
                assessments: assessmentsByStudent.get(`${row.id}:${student.id}`) ?? [],
              };
            }),
          }],
        };
      }),
      dates,
      availableStudents: (availableStudentRows as any[]).map((student) => ({
        id: String(student.id),
        userId: Number(student.id),
        name: student.name,
        email: student.email ? String(student.email) : '',
        avatarSeed: student.avatar_seed || String(student.id) || 'Student',
        percentage: 0,
        status: 'Needs Improvement',
        attendance: [],
        assessments: [],
      })),
    });
  } catch (error) {
    console.error('Error fetching grades:', error);
    return NextResponse.json(
      { error: 'Failed to fetch grades' },
      { status: 500 }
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

    const body = await request.json();

    if (body?.action === 'add-activity') {
      const classId = Number(body.classId ?? 0);
      const title = String(body.title ?? '').trim();
      const maxPoints = Number(body.maxPoints);
      const rawType = String(body.type ?? 'Quiz').trim();
      const allowedTypes = ['Quiz', 'Seatwork', 'Exam'] as const;

      if (!classId) {
        return NextResponse.json({ error: 'Valid section is required' }, { status: 400 });
      }
      if (!title) {
        return NextResponse.json({ error: 'Activity name is required' }, { status: 400 });
      }
      if (!Number.isFinite(maxPoints) || maxPoints <= 0) {
        return NextResponse.json({ error: 'Max points must be greater than 0' }, { status: 400 });
      }
      if (!allowedTypes.includes(rawType as (typeof allowedTypes)[number])) {
        return NextResponse.json({ error: 'Type must be Quiz, Seatwork, or Exam' }, { status: 400 });
      }

      const [classRows] = await pool.query(
        user.role === 'admin'
          ? 'SELECT id FROM classes WHERE id = ? AND deleted_at IS NULL LIMIT 1'
          : 'SELECT id FROM classes WHERE id = ? AND teacher_id = ? AND deleted_at IS NULL LIMIT 1',
        user.role === 'admin' ? [classId] : [classId, userId],
      );
      if (!(classRows as any[])[0]) {
        return NextResponse.json({ error: 'Section not found or unauthorized' }, { status: 404 });
      }

      const dbActivityType =
        rawType === 'Quiz' ? 'quiz' : rawType === 'Exam' ? 'exam' : 'assignment';

      const descriptionPayload = JSON.stringify({
        source: 'classroom_gradebook',
        activityTypeLabel: rawType,
        maxPoints,
      });

      const totalPointsInt = Math.max(1, Math.round(maxPoints));

      const [insertResult] = await pool.query(
        `INSERT INTO activities (title, description, class_id, activity_type, total_points, due_date, created_by_user_id)
         VALUES (?, ?, ?, ?, ?, NULL, ?)`,
        [title, descriptionPayload, classId, dbActivityType, totalPointsInt, userId],
      );

      return NextResponse.json(
        {
          success: true,
          activity: {
            id: Number((insertResult as any).insertId),
            title,
            maxScore: maxPoints,
            type: rawType,
            isClassroomOnly: true,
          },
        },
        { status: 201 },
      );
    }

    if (body?.action === 'save-score') {
      const studentId = Number(body.studentId ?? 0);
      const activityId = Number(body.activityId ?? 0);
      const score = Number(body.score ?? 0);
      const maxScore = Number(body.maxScore ?? 100);
      if (!studentId || !activityId || !Number.isFinite(score) || !Number.isFinite(maxScore) || maxScore <= 0 || score < 0 || score > maxScore) {
        return NextResponse.json({ error: 'Valid student, activity, score, and maximum score are required' }, { status: 400 });
      }

      const [activityCheck] = await pool.query(
        user.role === 'admin'
          ? 'SELECT a.id FROM activities a WHERE a.id = ? AND a.deleted_at IS NULL LIMIT 1'
          : 'SELECT a.id FROM activities a JOIN classes c ON c.id = a.class_id WHERE a.id = ? AND c.teacher_id = ? AND a.deleted_at IS NULL LIMIT 1',
        user.role === 'admin' ? [activityId] : [activityId, userId],
      );
      if (!(activityCheck as any[])[0]) {
        return NextResponse.json({ error: 'Activity not found or unauthorized' }, { status: 404 });
      }

      await pool.query(
        `INSERT INTO activity_submissions (student_id, activity_id, score, max_score, graded_by, graded_at, status, submitted_at)
         VALUES (?, ?, ?, ?, ?, CURRENT_TIMESTAMP, 'completed', CURRENT_TIMESTAMP)
         ON DUPLICATE KEY UPDATE score = VALUES(score), max_score = VALUES(max_score), graded_by = VALUES(graded_by), graded_at = CURRENT_TIMESTAMP, status = 'completed', updated_at = CURRENT_TIMESTAMP`,
        [studentId, activityId, score, maxScore, userId],
      );

      return NextResponse.json({ success: true, score, maxScore, percentage: Number(((score / maxScore) * 100).toFixed(1)) });
    }

    if (body?.action === 'delete-score') {
      const studentId = Number(body.studentId ?? 0);
      const activityId = Number(body.activityId ?? 0);
      if (!studentId || !activityId) {
        return NextResponse.json({ error: 'Valid student and activity are required' }, { status: 400 });
      }

      const [activityCheck] = await pool.query(
        user.role === 'admin'
          ? 'SELECT a.id FROM activities a WHERE a.id = ? AND a.deleted_at IS NULL LIMIT 1'
          : 'SELECT a.id FROM activities a JOIN classes c ON c.id = a.class_id WHERE a.id = ? AND c.teacher_id = ? AND a.deleted_at IS NULL LIMIT 1',
        user.role === 'admin' ? [activityId] : [activityId, userId],
      );
      if (!(activityCheck as any[])[0]) {
        return NextResponse.json({ error: 'Activity not found or unauthorized' }, { status: 404 });
      }

      await pool.query(
        'DELETE FROM activity_submissions WHERE student_id = ? AND activity_id = ?',
        [studentId, activityId],
      );

      return NextResponse.json({ success: true, studentId, activityId });
    }

    if (body?.action === 'delete-activity') {
      const activityId = Number(body.activityId ?? 0);
      if (!activityId) {
        return NextResponse.json({ error: 'Valid activity ID is required' }, { status: 400 });
      }

      const [activityCheck] = await pool.query(
        user.role === 'admin'
          ? 'SELECT a.id, a.class_id FROM activities a WHERE a.id = ? AND a.deleted_at IS NULL LIMIT 1'
          : 'SELECT a.id, a.class_id FROM activities a JOIN classes c ON c.id = a.class_id WHERE a.id = ? AND c.teacher_id = ? AND a.deleted_at IS NULL LIMIT 1',
        user.role === 'admin' ? [activityId] : [activityId, userId],
      );
      if (!(activityCheck as any[])[0]) {
        return NextResponse.json({ error: 'Activity column not found or unauthorized' }, { status: 404 });
      }

      const conn = await pool.getConnection();
      try {
        await conn.beginTransaction();
        await conn.query('DELETE FROM activity_submissions WHERE activity_id = ?', [activityId]);
        await conn.query(
          'UPDATE activities SET deleted_at = CURRENT_TIMESTAMP, live_game_id = NULL WHERE id = ?',
          [activityId],
        );
        await conn.commit();
      } catch (txErr) {
        await conn.rollback();
        throw txErr;
      } finally {
        conn.release();
      }

      return NextResponse.json({ success: true, activityId, message: 'Activity column deleted successfully' });
    }

    if (body?.action === 'save-attendance') {
      const classId = Number(body.classId ?? 0);
      const studentId = Number(body.studentId ?? 0);
      const date = String(body.date ?? '').slice(0, 10);
      const validStatuses = ['present', 'absent', 'late', 'excused'];
      const status = body.status;

      if (!classId || !studentId || !date) {
        return NextResponse.json({ error: 'Class ID, student ID, and valid date are required' }, { status: 400 });
      }

      if (status === 'unmarked' || status === 'clear' || !status) {
        await pool.query('DELETE FROM attendance WHERE class_id = ? AND student_id = ? AND date = ?', [classId, studentId, date]);
        return NextResponse.json({ success: true, classId, studentId, date, status: 'unmarked' });
      }

      if (validStatuses.includes(status)) {
        await pool.query(
          `INSERT INTO attendance (class_id, student_id, date, status)
           VALUES (?, ?, ?, ?)
           ON DUPLICATE KEY UPDATE status = VALUES(status), updated_at = CURRENT_TIMESTAMP`,
          [classId, studentId, date, status]
        );
        return NextResponse.json({ success: true, classId, studentId, date, status });
      }

      return NextResponse.json({ error: 'Invalid attendance status' }, { status: 400 });
    }

    if (body?.action === 'bulk-save-attendance') {
      const classId = Number(body.classId ?? 0);
      const updates = Array.isArray(body.updates) ? body.updates : [];
      if (!classId || updates.length === 0) {
        return NextResponse.json({ error: 'Class ID and updates list required' }, { status: 400 });
      }

      for (const item of updates) {
        const studentId = Number(item.studentId ?? 0);
        const date = String(item.date ?? '').slice(0, 10);
        const status = item.status;
        if (studentId && date && ['present', 'absent', 'late', 'excused'].includes(status)) {
          await pool.query(
            `INSERT INTO attendance (class_id, student_id, date, status)
             VALUES (?, ?, ?, ?)
             ON DUPLICATE KEY UPDATE status = VALUES(status), updated_at = CURRENT_TIMESTAMP`,
            [classId, studentId, date, status]
          );
        }
      }

      return NextResponse.json({ success: true, count: updates.length });
    }

    if (body?.action === 'remove-student' || body?.action === 'delete-student') {
      const classId = Number(body.classId ?? body.id ?? 0);
      const studentId = Number(body.studentId ?? body.userId ?? 0);

      if (!classId || !studentId) {
        return NextResponse.json({ error: 'Class ID and student ID are required' }, { status: 400 });
      }

      // Check if studentId is a users.id, or lookup by student_number/email
      let targetStudentId = studentId;
      const [userCheck] = await pool.query('SELECT id FROM users WHERE id = ?', [studentId]);
      if (!(userCheck as any[])[0]) {
        const [userByNum] = await pool.query(`
          SELECT u.id FROM users u
          WHERE u.student_number = ? OR u.email = ?
          LIMIT 1
        `, [String(body.studentId), String(body.studentId)]);
        if ((userByNum as any[])[0]) {
          targetStudentId = Number((userByNum as any[])[0].id);
        }
      }

      await pool.query(
        'DELETE FROM student_enrollments WHERE class_id = ? AND student_id = ?',
        [classId, targetStudentId]
      );

      return NextResponse.json({ success: true, message: 'Student removed successfully' });
    }

    if (body?.action === 'edit-class' || body?.action === 'update-class' || body?.action === 'update-class-name') {
      const oldName = String(body.oldName ?? '').trim();
      const newName = String(body.name ?? '').trim();
      const classId = Number(body.id ?? 0);

      if (!newName) {
        return NextResponse.json({ error: 'Valid class name is required' }, { status: 400 });
      }

      const match = newName.match(/(\d+)/);
      const gradeLevel = match ? parseInt(match[1], 10) : 1;

      if (oldName) {
        await pool.query(
          'UPDATE classes SET name = ?, grade_level = ? WHERE name = ? AND teacher_id = ? AND deleted_at IS NULL',
          [newName, gradeLevel, oldName, userId]
        );
      } else if (classId) {
        await pool.query(
          'UPDATE classes SET name = ?, grade_level = ? WHERE id = ? AND teacher_id = ? AND deleted_at IS NULL',
          [newName, gradeLevel, classId, userId]
        );
      } else {
        return NextResponse.json({ error: 'Class identifier is required' }, { status: 400 });
      }

      return NextResponse.json({ success: true, message: 'Class name updated successfully' });
    }

    if (body?.action === 'edit-section' || body?.action === 'update-section') {
      const classId = Number(body.id ?? 0);
      const section = String(body.section ?? '').trim();
      if (!classId || !section) {
        return NextResponse.json({ error: 'Class ID and valid section name are required' }, { status: 400 });
      }

      // Check current class name for this section
      const [classLookup] = await pool.query(
        'SELECT name FROM classes WHERE id = ? AND teacher_id = ? AND deleted_at IS NULL LIMIT 1',
        [classId, userId]
      );
      const currentClass = (classLookup as any[])[0];
      if (!currentClass) {
        return NextResponse.json({ error: 'Section not found' }, { status: 404 });
      }

      // Check for duplicate section name in the same class
      const [duplicateCheck] = await pool.query(
        'SELECT id FROM classes WHERE name = ? AND section = ? AND id != ? AND teacher_id = ? AND deleted_at IS NULL LIMIT 1',
        [currentClass.name, section, classId, userId]
      );
      if ((duplicateCheck as any[])[0]) {
        return NextResponse.json({ error: `A section named "${section}" already exists in ${currentClass.name}.` }, { status: 400 });
      }

      await pool.query(
        'UPDATE classes SET section = ? WHERE id = ? AND teacher_id = ?',
        [section, classId, userId]
      );
      return NextResponse.json({ success: true, message: 'Section updated successfully' });
    }

    if (body?.action === 'add-section') {
      const className = String(body.name ?? body.className ?? '').trim();
      const classId = Number(body.classId ?? body.id ?? 0);
      const section = String(body.section ?? '').trim();
      if (!section) {
        return NextResponse.json({ error: 'Section name is required' }, { status: 400 });
      }

      let targetName = className;
      let targetGradeLevel = 0;

      if (!targetName && classId) {
        const [existingClass] = await pool.query(
          'SELECT name, grade_level FROM classes WHERE id = ? AND teacher_id = ? AND deleted_at IS NULL LIMIT 1',
          [classId, userId]
        );
        const baseClass = (existingClass as any[])[0];
        if (baseClass) {
          targetName = baseClass.name;
          targetGradeLevel = baseClass.grade_level ?? 0;
        }
      }

      if (targetName && !targetGradeLevel) {
        const [existingByName] = await pool.query(
          'SELECT grade_level FROM classes WHERE name = ? AND teacher_id = ? AND deleted_at IS NULL LIMIT 1',
          [targetName, userId]
        );
        if ((existingByName as any[])[0]) {
          targetGradeLevel = (existingByName as any[])[0].grade_level ?? 1;
        } else {
          const match = targetName.match(/(\d+)/);
          targetGradeLevel = match ? parseInt(match[1], 10) : 1;
        }
      }

      if (!targetName) {
        return NextResponse.json({ error: 'Class name or valid class ID is required' }, { status: 400 });
      }

      // Check if section already exists in this class
      const [duplicateCheck] = await pool.query(
        'SELECT id FROM classes WHERE name = ? AND section = ? AND teacher_id = ? AND deleted_at IS NULL LIMIT 1',
        [targetName, section, userId]
      );
      if ((duplicateCheck as any[])[0]) {
        return NextResponse.json({ error: `Section "${section}" already exists in ${targetName}.` }, { status: 400 });
      }

      const [insertResult] = await pool.query(
        'INSERT INTO classes (name, grade_level, section, teacher_id) VALUES (?, ?, ?, ?)',
        [targetName, targetGradeLevel || 1, section, userId]
      );
      return NextResponse.json({
        success: true,
        grade: {
          id: (insertResult as any).insertId,
          name: targetName,
          section,
          students: 0,
          activities: 0,
        },
      });
    }

    if (body?.action === 'delete-class-group') {
      const className = String(body.name ?? '').trim();
      if (!className) {
        return NextResponse.json({ error: 'Class name is required' }, { status: 400 });
      }
      await pool.query(
        'UPDATE classes SET deleted_at = CURRENT_TIMESTAMP WHERE name = ? AND teacher_id = ?',
        [className, userId]
      );
      return NextResponse.json({ success: true, message: 'Class group deleted successfully' });
    }

    if (body?.action === 'delete-class' || body?.action === 'delete') {
      const classId = Number(body.id ?? 0);
      if (!classId) {
        return NextResponse.json({ error: 'Class ID is required' }, { status: 400 });
      }
      await pool.query(
        'UPDATE classes SET deleted_at = CURRENT_TIMESTAMP WHERE id = ? AND teacher_id = ?',
        [classId, userId]
      );
      return NextResponse.json({ success: true, message: 'Class deleted successfully' });
    }

    // Default / create-class action
    const classNameStr = String(body?.name ?? '').trim();
    let sectionStr = String(body?.section ?? '').trim() || 'Section A';

    if (!classNameStr) {
      return NextResponse.json(
        { error: 'Class name is required' },
        { status: 400 }
      );
    }

    const match = classNameStr.match(/(\d+)/);
    const gradeLevel = match ? parseInt(match[1], 10) : 1;

    // Check if class with this name and section already exists
    const [existing] = await pool.query(
      'SELECT id FROM classes WHERE name = ? AND section = ? AND teacher_id = ? AND deleted_at IS NULL LIMIT 1',
      [classNameStr, sectionStr, userId]
    );
    if ((existing as any[])[0]) {
      return NextResponse.json(
        { error: `Class "${classNameStr}" with "${sectionStr}" already exists.` },
        { status: 400 }
      );
    }

    const [result] = await pool.query(
      'INSERT INTO classes (name, grade_level, section, teacher_id) VALUES (?, ?, ?, ?)',
      [classNameStr, gradeLevel, sectionStr, userId]
    );

    return NextResponse.json({
      success: true,
      grade: {
        id: (result as any).insertId,
        name: classNameStr,
        section: sectionStr,
        students: 0,
        activities: 0,
      },
      message: 'Class created successfully',
    });
  } catch (error) {
    console.error('Error processing request:', error);
    return NextResponse.json(
      { error: 'Failed to process request' },
      { status: 500 }
    );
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
    if (!id) {
      return NextResponse.json({ error: 'Class ID is required' }, { status: 400 });
    }
    await pool.query('UPDATE classes SET deleted_at = CURRENT_TIMESTAMP WHERE id = ? AND teacher_id = ?', [id, userId]);
    return NextResponse.json({ success: true, message: 'Class deleted successfully' });
  } catch (error) {
    console.error('Error deleting class:', error);
    return NextResponse.json({ error: 'Failed to delete class' }, { status: 500 });
  }
}

