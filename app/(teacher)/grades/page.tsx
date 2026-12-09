'use client';

import { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import UserAvatar from '@/app/components/UserAvatar';

export type AttendanceStatus = 'present' | 'absent' | 'late' | 'excused' | 'unmarked';

type AttendanceCell = {
  date?: string;
  status?: AttendanceStatus;
  attended: boolean;
};

type ActivityCategory = 'Quiz' | 'Seatwork' | 'Exam' | 'Live game';

type AssessmentCell = {
  id: number;
  title: string;
  type?: ActivityCategory | string;
  liveGameId?: number;
  percentage?: number;
  score?: number;
  maxScore?: number;
  gradedCount?: number;
  averagePercentage?: number | null;
};

type StudentRecord = {
  id: string;
  userId?: number;
  name: string;
  email?: string;
  studentNumber?: string;
  guardianName?: string;
  guardianContact?: string;
  birthDate?: string;
  avatarSeed?: string;
  lifeSpan?: number;
  hearts?: number;
  createdAt?: string;
  percentage: number;
  status: 'Good' | 'Needs Improvement' | 'Excellent';
  attendance: AttendanceCell[];
  assessments: AssessmentCell[];
};

type BadgeItem = {
  id: number;
  slug: string;
  name: string;
  category: string;
  rarity: 'Common' | 'Uncommon' | 'Rare' | 'Epic' | 'Legendary';
  exp: number;
  icon: string;
  description: string;
  requirementText: string;
  unlocked: boolean;
  earnedAt: string | null;
  progressCurrent: number;
  progressTarget: number;
  progressPercent: number;
  progressLabel: string;
};

type ExpSummary = {
  totalExp: number;
  badgeExp: number;
  lessonExp: number;
  assessmentExp: number;
  attendanceExp: number;
  maxPossibleBadgeExp: number;
  level: number;
  levelTitle: string;
  currentLevelExp: number;
  nextLevelExp: number;
  expToNextLevel: number;
  levelProgressPercent: number;
  unlockedCount: number;
  totalBadgesCount: number;
};

const defaultExpSummary: ExpSummary = {
  totalExp: 0,
  badgeExp: 0,
  lessonExp: 0,
  assessmentExp: 0,
  attendanceExp: 0,
  maxPossibleBadgeExp: 4550,
  level: 1,
  levelTitle: 'Novice Explorer',
  currentLevelExp: 0,
  nextLevelExp: 150,
  expToNextLevel: 150,
  levelProgressPercent: 0,
  unlockedCount: 0,
  totalBadgesCount: 27,
};

type SectionItem = {
  id: string;
  name: string;
  count: number;
  students: StudentRecord[];
  activities: AssessmentCell[];
};

type ClassGroup = {
  name: string;
  totalCount: number;
  sections: SectionItem[];
};

type ViewMode = 'Attendance' | 'Assessments';
type ModalState = {
  kind: 'class' | 'section' | 'student';
  action: 'add' | 'edit' | 'delete';
  className?: string;
  sectionId?: string;
  studentId?: string;
  studentUserId?: number;
  currentName?: string;
  currentSection?: string;
};

const classOptions = [
  'All Status',
  'Excellent',
  'Good',
  'Needs Improvement',
];

function Icon({ type, className = 'h-5 w-5' }: { type: string; className?: string }) {
  switch (type) {
    case 'folder':
      return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className}><path d="M3 7.5A2.5 2.5 0 0 1 5.5 5H9l1.5 2H18.5A2.5 2.5 0 0 1 21 9.5v8A2.5 2.5 0 0 1 18.5 20h-13A2.5 2.5 0 0 1 3 17.5v-10Z" /></svg>;
    case 'search':
      return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className}><circle cx="11" cy="11" r="6.5" /><path d="m16 16 5 5" /></svg>;
    case 'calendar':
      return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className}><rect x="3" y="4" width="18" height="18" rx="2" /><path d="M16 2v4M8 2v4M3 10h18" /></svg>;
    case 'check':
      return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" className={className}><path d="M5 12.5 9.5 17 19 7.5" /></svg>;
    case 'x':
      return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" className={className}><path d="M6 6l12 12M18 6 6 18" /></svg>;
    case 'clock':
      return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className}><circle cx="12" cy="12" r="10" /><polyline points="12 6 12 12 16 14" /></svg>;
    case 'shield':
      return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className}><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" /></svg>;
    case 'download':
      return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className}><path d="M12 3v12" /><path d="m7 20 5 5 5-5" /><path d="M3 20h18" /></svg>;
    case 'file-text':
      return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className}><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" /><polyline points="14 2 14 8 20 8" /><line x1="16" y1="13" x2="8" y2="13" /><line x1="16" y1="17" x2="8" y2="17" /><polyline points="10 9 9 9 8 9" /></svg>;
    case 'printer':
      return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className}><polyline points="6 9 6 2 18 2 18 9" /><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2" /><rect x="6" y="14" width="12" height="8" /></svg>;
    case 'table':
      return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className}><rect width="18" height="18" x="3" y="3" rx="2" /><path d="M3 9h18" /><path d="M3 15h18" /><path d="M9 3v18" /><path d="M15 3v18" /></svg>;
    case 'plus':
      return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className={className}><path d="M12 5v14M5 12h14" /></svg>;
    case 'trash':
      return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className}><path d="M3 6h18M8 6V4h8v2M19 6l-1 15H6L5 6M10 11v6M14 11v6" /></svg>;
    case 'edit':
      return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className}><path d="M12 20h9" /><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z" /></svg>;
    case 'users':
      return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className}><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /><path d="M22 21v-2a4 4 0 0 0-3-3.87" /><path d="M16 3.13a4 4 0 0 1 0 7.75" /></svg>;
    case 'arrow-left':
      return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className={className}><path d="m15 18-6-6 6-6" /></svg>;
    case 'arrow-right':
      return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className={className}><path d="m9 18 6-6 6-6" /></svg>;
    case 'award':
      return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className}><circle cx="12" cy="8" r="6" /><path d="M15.477 12.89 17 22l-5-3-5 3 1.523-9.11" /></svg>;
    case 'sparkles':
      return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className}><path d="m12 3-1.912 5.813a2 2 0 0 1-1.275 1.275L3 12l5.813 1.912a2 2 0 0 1 1.275 1.275L12 21l1.912-5.813a2 2 0 0 1 1.275-1.275L21 12l-5.813-1.912a2 2 0 0 1-1.275-1.275L12 3Z" /></svg>;
    case 'user':
      return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className}><path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2" /><circle cx="12" cy="7" r="4" /></svg>;
    case 'heart':
      return <svg viewBox="0 0 24 24" fill="currentColor" className={className}><path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z" /></svg>;
    default:
      return null;
  }
}

function toLocalDateString(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

const getInitialRange = () => {
  const end = new Date();
  const start = new Date(end.getFullYear(), end.getMonth(), end.getDate() - 6, 12, 0, 0);
  return {
    start: toLocalDateString(start),
    end: toLocalDateString(end),
  };
};

const scoreSaveTimers = new Map<string, ReturnType<typeof setTimeout>>();

function computeWeightedAssessmentMetrics(
  assessments: AssessmentCell[],
  columns?: AssessmentCell[]
): {
  hasScores: boolean;
  percentage: number;
  status: StudentRecord['status'];
  totalEarned: number;
  totalMax: number;
  gradedCount: number;
} {
  const colMaxMap = new Map<number, number>();
  columns?.forEach((col) => {
    if (col.maxScore !== undefined && col.maxScore > 0) {
      colMaxMap.set(col.id, col.maxScore);
    }
  });

  let totalEarned = 0;
  let totalMax = 0;
  let gradedCount = 0;

  for (const item of assessments) {
    if (item.score === undefined || item.score === null || !Number.isFinite(Number(item.score))) {
      continue;
    }
    const maxPts = Number(colMaxMap.get(item.id) ?? item.maxScore ?? 100);
    if (!Number.isFinite(maxPts) || maxPts <= 0) continue;
    totalEarned += Number(item.score);
    totalMax += maxPts;
    gradedCount++;
  }

  if (gradedCount === 0 || totalMax <= 0) {
    return {
      hasScores: false,
      percentage: 0,
      status: 'Needs Improvement',
      totalEarned: 0,
      totalMax: 0,
      gradedCount: 0,
    };
  }

  const percentage = Number(((totalEarned / totalMax) * 100).toFixed(1));
  const status: StudentRecord['status'] =
    percentage >= 90 ? 'Excellent' : percentage >= 75 ? 'Good' : 'Needs Improvement';

  return {
    hasScores: true,
    percentage,
    status,
    totalEarned: Number(totalEarned.toFixed(2)),
    totalMax: Number(totalMax.toFixed(2)),
    gradedCount,
  };
}

function ClassRecordContent() {
  const searchParams = useSearchParams();
  const queryClass = searchParams?.get('class') || '';
  const querySection = searchParams?.get('section') || '';
  const queryView = searchParams?.get('view') || '';

  const [classGroups, setClassGroups] = useState<ClassGroup[]>([]);
  const [selectedClassName, setSelectedClassName] = useState(queryClass);
  const [selectedSectionId, setSelectedSectionId] = useState(querySection);
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState('All Status');
  const [activeView, setActiveView] = useState<ViewMode>(
    queryView === 'Assessments' ? 'Assessments' : 'Attendance'
  );
  const [modal, setModal] = useState<ModalState | null>(null);
  const [modalName, setModalName] = useState('');
  const [modalStudentId, setModalStudentId] = useState('');
  const [attendanceDates, setAttendanceDates] = useState<string[]>([]);
  const [availableStudentDirectory, setAvailableStudentDirectory] = useState<StudentRecord[]>([]);
  const [showExportModal, setShowExportModal] = useState(false);
  const [isMarkingAll, setIsMarkingAll] = useState(false);

  // Add Activity Dialog & Inline Score Editing State
  const [showAddActivityModal, setShowAddActivityModal] = useState(false);
  const [newActivityName, setNewActivityName] = useState('');
  const [newActivityMaxPoints, setNewActivityMaxPoints] = useState('100');
  const [newActivityType, setNewActivityType] = useState<ActivityCategory>('Quiz');
  const [addActivityError, setAddActivityError] = useState<string | null>(null);
  const [isSavingActivity, setIsSavingActivity] = useState(false);
  const [scoreInputDrafts, setScoreInputDrafts] = useState<Record<string, string>>({});
  const [isEditingColumns, setIsEditingColumns] = useState(false);
  const [deleteColumnTarget, setDeleteColumnTarget] = useState<AssessmentCell | null>(null);
  const [isDeletingColumn, setIsDeletingColumn] = useState(false);
  const [deleteColumnError, setDeleteColumnError] = useState<string | null>(null);

  useEffect(() => {
    return () => {
      scoreSaveTimers.forEach((timer) => clearTimeout(timer));
      scoreSaveTimers.clear();
    };
  }, []);

  useEffect(() => {
    setScoreInputDrafts({});
    setIsEditingColumns(false);
    setDeleteColumnTarget(null);
    setDeleteColumnError(null);
    if (selectedSectionId) {
      try {
        localStorage.setItem('teacher_current_section_id', selectedSectionId);
      } catch {
        // ignore
      }
    }
  }, [selectedSectionId, selectedClassName]);

  useEffect(() => {
    if (queryView === 'Assessments') setActiveView('Assessments');
    else if (queryView === 'Attendance') setActiveView('Attendance');
  }, [queryView]);

  // Right-click context menu and student profile modal
  const [contextMenu, setContextMenu] = useState<{
    x: number;
    y: number;
    student: StudentRecord;
  } | null>(null);
  const [profileModalStudent, setProfileModalStudent] = useState<StudentRecord | null>(null);
  const [profileModalTab, setProfileModalTab] = useState<'overview' | 'assessments' | 'attendance'>('overview');
  const [studentProfileDetails, setStudentProfileDetails] = useState<{
    name: string;
    email: string;
    studentNumber: string;
    guardianName: string;
    guardianContact: string;
    birthDate: string;
    avatarSeed: string;
  } | null>(null);
  const [studentBadges, setStudentBadges] = useState<BadgeItem[]>([]);
  const [studentExpSummary, setStudentExpSummary] = useState<ExpSummary>(defaultExpSummary);
  const [showAllBadges, setShowAllBadges] = useState(false);
  const [badgeFilter, setBadgeFilter] = useState<'all' | 'unlocked' | 'locked'>('all');

  useEffect(() => {
    if (!profileModalStudent) {
      setStudentProfileDetails(null);
      setStudentBadges([]);
      setStudentExpSummary(defaultExpSummary);
      setShowAllBadges(false);
      setBadgeFilter('all');
      return;
    }

    let cancelled = false;
    const studentRef = profileModalStudent;
    setStudentProfileDetails({
      name: studentRef.name || '',
      email: studentRef.email || '',
      studentNumber: studentRef.studentNumber || studentRef.id || '',
      guardianName: studentRef.guardianName || '',
      guardianContact: studentRef.guardianContact || '',
      birthDate: studentRef.birthDate || '',
      avatarSeed: studentRef.avatarSeed || studentRef.id || 'Student',
    });

    async function fetchStudentProfile() {
      try {
        const lookupId = studentRef.userId || studentRef.id;
        const res = await fetch(`/api/student/profile?studentId=${encodeURIComponent(String(lookupId))}`, {
          cache: 'no-store',
        });
        const data = await res.json();
        if (cancelled || !res.ok) return;
        if (data.profile) {
          setStudentProfileDetails({
            name: data.profile.name || studentRef.name || '',
            email: data.profile.email || studentRef.email || '',
            studentNumber: data.profile.studentNumber || studentRef.id || '',
            guardianName: data.profile.guardianName || '',
            guardianContact: data.profile.guardianContact || '',
            birthDate: data.profile.birthDate || '',
            avatarSeed: data.profile.avatarSeed || studentRef.avatarSeed || studentRef.id || 'Student',
          });
        }
        if (Array.isArray(data.badges)) {
          setStudentBadges(data.badges);
        }
        if (data.expSummary) {
          setStudentExpSummary(data.expSummary);
        }
      } catch (err) {
        console.error('Failed to load student profile details:', err);
      }
    }

    fetchStudentProfile();
    return () => {
      cancelled = true;
    };
  }, [profileModalStudent]);

  const handleStudentContextMenu = (e: React.MouseEvent, student: StudentRecord) => {
    e.preventDefault();
    e.stopPropagation();
    const menuWidth = 240;
    const menuHeight = 180;
    const x = Math.min(e.clientX, window.innerWidth - menuWidth - 10);
    const y = Math.min(e.clientY, window.innerHeight - menuHeight - 10);
    setContextMenu({ x, y, student });
  };

  useEffect(() => {
    const handleClose = () => setContextMenu(null);
    if (contextMenu) {
      window.addEventListener('click', handleClose);
      window.addEventListener('contextmenu', handleClose);
      window.addEventListener('scroll', handleClose, true);
      return () => {
        window.removeEventListener('click', handleClose);
        window.removeEventListener('contextmenu', handleClose);
        window.removeEventListener('scroll', handleClose, true);
      };
    }
  }, [contextMenu]);

  // Calendar State (initialized client-side after hydration to prevent SSR/timezone date mismatch)
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [showCalendar, setShowCalendar] = useState(false);
  const [calendarMonth, setCalendarMonth] = useState<Date | null>(null);
  const [rangeSelecting, setRangeSelecting] = useState<'none' | 'start'>('none');
  const [tempStart, setTempStart] = useState<string | null>(null);
  const [openAttendanceCell, setOpenAttendanceCell] = useState<{
    studentId: string;
    date: string;
  } | null>(null);
  const calendarRef = useRef<HTMLDivElement>(null);

  const downloadCsv = (filename: string, rows: (string | number)[][]) => {
    const csvContent = '\uFEFF' + rows.map(row => row.map(cell => {
      const str = cell === null || cell === undefined ? '' : String(cell);
      return `"${str.replace(/"/g, '""')}"`;
    }).join(',')).join('\r\n');

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.setAttribute('href', url);
    link.setAttribute('download', filename);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleExportMasterCsv = () => {
    if (!selectedClass || !selectedSection) return;
    const students = selectedSection.students || [];
    const rows: (string | number)[][] = [];

    rows.push(['OFFICIAL MASTER CLASS RECORD & GRADE REPORT']);
    rows.push(['Institution', 'Department of Education / Academic Portal']);
    rows.push(['Class Level', selectedClass.name]);
    rows.push(['Section Name', selectedSection.name]);
    rows.push(['Reporting Period', formatDateRange(startDate, endDate)]);
    rows.push(['Total Enrolled Learners', students.length]);
    rows.push(['Class Attendance Average', `${classAttendanceAverage}%`]);
    rows.push(['Class Grade Average', `${classGradeAverage}%`]);
    rows.push(['Generated On', new Date().toLocaleString()]);
    rows.push([]);

    const header = ['Student LRN/ID', 'Learner Full Name', 'Attendance Rate (%)', 'Present', 'Absent', 'Late', 'Excused'];
    assessmentColumns.forEach((col) => {
      header.push(`${col.title} (Score)`);
      header.push(`${col.title} (%)`);
    });
    header.push('Final Grade Equivalent (%)');
    header.push('Academic Status');
    rows.push(header);

    students.forEach((student) => {
      const presentCount = student.attendance.filter(a => a.status === 'present').length;
      const absentCount = student.attendance.filter(a => a.status === 'absent').length;
      const lateCount = student.attendance.filter(a => a.status === 'late').length;
      const excusedCount = student.attendance.filter(a => a.status === 'excused').length;
      const attMetrics = getStudentAttendanceMetrics(student, attendanceDates);

      const row: (string | number)[] = [
        student.id,
        student.name,
        attMetrics.hasRecords ? `${attMetrics.percentage}%` : '—',
        presentCount,
        absentCount,
        lateCount,
        excusedCount,
      ];

      assessmentColumns.forEach((col) => {
        const assessment = student.assessments.find(a => a.id === col.id);
        if (assessment && assessment.score !== undefined) {
          row.push(`${assessment.score} / ${assessment.maxScore ?? col.maxScore ?? 100}`);
          row.push(`${assessment.percentage}%`);
        } else {
          row.push('—');
          row.push('—');
        }
      });

      const weighted = computeWeightedAssessmentMetrics(student.assessments, assessmentColumns);
      row.push(weighted.hasScores ? `${weighted.percentage}%` : '—');
      row.push(weighted.hasScores ? weighted.status : '—');
      rows.push(row);
    });

    const safeClassName = selectedClass.name.replace(/[^a-zA-Z0-9_-]/g, '_');
    const safeSectionName = selectedSection.name.replace(/[^a-zA-Z0-9_-]/g, '_');
    downloadCsv(`Master_Class_Record_${safeClassName}_${safeSectionName}_${new Date().toISOString().slice(0, 10)}.csv`, rows);
    setShowExportModal(false);
  };

  const handleExportAttendanceCsv = () => {
    if (!selectedClass || !selectedSection) return;
    const students = selectedSection.students || [];
    const rows: (string | number)[][] = [];

    rows.push(['OFFICIAL ATTENDANCE LOG REPORT']);
    rows.push(['Class Level', selectedClass.name]);
    rows.push(['Section Name', selectedSection.name]);
    rows.push(['Date Range', formatDateRange(startDate, endDate)]);
    rows.push(['Enrolled Learners', students.length]);
    rows.push(['Class Attendance Average', `${classAttendanceAverage}%`]);
    rows.push(['Generated On', new Date().toLocaleString()]);
    rows.push([]);

    const header = ['Student ID', 'Learner Name'];
    attendanceDates.forEach((dateStr) => {
      const { dayName, monthDay } = formatDateHeader(dateStr);
      header.push(`${dayName} ${monthDay} (${dateStr})`);
    });
    header.push('Present Total');
    header.push('Absent Total');
    header.push('Late Total');
    header.push('Excused Total');
    header.push('Attendance Rate (%)');
    rows.push(header);

    students.forEach((student) => {
      const row: (string | number)[] = [student.id, student.name];

      let presentCount = 0;
      let absentCount = 0;
      let lateCount = 0;
      let excusedCount = 0;

      attendanceDates.forEach((dateStr) => {
        const record = student.attendance.find(a => a.date === dateStr);
        const st = record?.status || 'unmarked';
        if (st === 'present') presentCount++;
        else if (st === 'absent') absentCount++;
        else if (st === 'late') lateCount++;
        else if (st === 'excused') excusedCount++;

        row.push(st === 'unmarked' ? '—' : st.toUpperCase());
      });

      const metrics = getStudentAttendanceMetrics(student, attendanceDates);
      row.push(presentCount);
      row.push(absentCount);
      row.push(lateCount);
      row.push(excusedCount);
      row.push(metrics.hasRecords ? `${metrics.percentage}%` : '—');

      rows.push(row);
    });

    const safeClassName = selectedClass.name.replace(/[^a-zA-Z0-9_-]/g, '_');
    const safeSectionName = selectedSection.name.replace(/[^a-zA-Z0-9_-]/g, '_');
    downloadCsv(`Attendance_Log_${safeClassName}_${safeSectionName}_${new Date().toISOString().slice(0, 10)}.csv`, rows);
    setShowExportModal(false);
  };

  const handleExportAssessmentsCsv = () => {
    if (!selectedClass || !selectedSection) return;
    const students = selectedSection.students || [];
    const rows: (string | number)[][] = [];

    rows.push(['ASSESSMENT & ACTIVITY GRADES REPORT']);
    rows.push(['Class Level', selectedClass.name]);
    rows.push(['Section Name', selectedSection.name]);
    rows.push(['Total Graded Items', assessmentColumns.length]);
    rows.push(['Enrolled Learners', students.length]);
    rows.push(['Class Grade Average', `${classGradeAverage}%`]);
    rows.push(['Generated On', new Date().toLocaleString()]);
    rows.push([]);

    const header = ['Student ID', 'Learner Full Name'];
    assessmentColumns.forEach((col) => {
      header.push(`${col.title} (Score)`);
      header.push(`${col.title} (Max)`);
      header.push(`${col.title} (%)`);
    });
    header.push('Average Grade (%)');
    header.push('Performance Level');
    rows.push(header);

    students.forEach((student) => {
      const row: (string | number)[] = [student.id, student.name];

      assessmentColumns.forEach((col) => {
        const assessment = student.assessments.find(a => a.id === col.id);
        if (assessment && assessment.score !== undefined) {
          row.push(assessment.score);
          row.push(assessment.maxScore ?? col.maxScore ?? 100);
          row.push(`${assessment.percentage}%`);
        } else {
          row.push('—');
          row.push(col.maxScore ?? 100);
          row.push('—');
        }
      });

      const weighted = computeWeightedAssessmentMetrics(student.assessments, assessmentColumns);
      row.push(weighted.hasScores ? `${weighted.percentage}%` : '—');
      row.push(weighted.hasScores ? weighted.status : '—');
      rows.push(row);
    });

    const safeClassName = selectedClass.name.replace(/[^a-zA-Z0-9_-]/g, '_');
    const safeSectionName = selectedSection.name.replace(/[^a-zA-Z0-9_-]/g, '_');
    downloadCsv(`Assessment_Grades_${safeClassName}_${safeSectionName}_${new Date().toISOString().slice(0, 10)}.csv`, rows);
    setShowExportModal(false);
  };

  const handlePrintReport = () => {
    if (!selectedClass || !selectedSection) return;
    const students = selectedSection.students || [];
    const className = selectedClass.name;
    const sectionName = selectedSection.name;

    const printWindow = window.open('', '_blank', 'width=1200,height=880');
    if (!printWindow) {
      alert('Please allow popups to open official print report.');
      return;
    }

    const html = `
      <!DOCTYPE html>
      <html lang="en">
        <head>
          <meta charset="utf-8" />
          <title>Official Master Class Record - ${className} (${sectionName})</title>
          <style>
            @page {
              size: landscape;
              margin: 12mm;
            }
            body {
              font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
              color: #0f172a;
              margin: 0;
              padding: 24px;
              background: #fff;
              -webkit-print-color-adjust: exact;
              print-color-adjust: exact;
            }
            .header-banner {
              border-bottom: 2px solid #4f46e5;
              padding-bottom: 14px;
              margin-bottom: 18px;
              display: flex;
              justify-content: space-between;
              align-items: center;
            }
            .org-title {
              font-size: 20px;
              font-weight: 800;
              color: #1e1b4b;
              text-transform: uppercase;
              letter-spacing: 0.5px;
              margin: 0;
            }
            .org-sub {
              font-size: 11px;
              color: #64748b;
              margin-top: 3px;
              font-weight: 600;
            }
            .meta-grid {
              display: grid;
              grid-template-columns: repeat(4, 1fr);
              gap: 12px;
              margin-bottom: 20px;
            }
            .meta-box {
              background: #f8fafc;
              border: 1px solid #e2e8f0;
              border-radius: 8px;
              padding: 10px 14px;
            }
            .meta-box .label {
              font-size: 10px;
              text-transform: uppercase;
              color: #64748b;
              font-weight: 700;
              letter-spacing: 0.05em;
            }
            .meta-box .val {
              font-size: 14px;
              font-weight: 800;
              color: #0f172a;
              margin-top: 2px;
            }
            table {
              width: 100%;
              border-collapse: collapse;
              margin-top: 10px;
              font-size: 11px;
            }
            th, td {
              border: 1px solid #cbd5e1;
              padding: 7px 10px;
              text-align: left;
            }
            th {
              background-color: #f1f5f9;
              color: #334155;
              font-weight: 800;
              text-transform: uppercase;
              font-size: 10px;
              letter-spacing: 0.04em;
            }
            .center { text-align: center; }
            .badge {
              display: inline-block;
              padding: 2px 8px;
              border-radius: 9999px;
              font-weight: 700;
              font-size: 9px;
              text-transform: uppercase;
            }
            .badge-excellent { background: #dcfce7; color: #166534; }
            .badge-good { background: #e0f2fe; color: #0369a1; }
            .badge-needs { background: #fef3c7; color: #92400e; }
            .footer-signatures {
              margin-top: 36px;
              display: grid;
              grid-template-columns: repeat(3, 1fr);
              gap: 30px;
              padding-top: 20px;
              border-top: 1px solid #e2e8f0;
            }
            .sig-line {
              border-top: 1px solid #0f172a;
              margin-top: 40px;
              padding-top: 6px;
              text-align: center;
              font-size: 11px;
              font-weight: 700;
              color: #334155;
            }
            .sig-title {
              font-size: 10px;
              color: #64748b;
              text-align: center;
              margin-top: 2px;
            }
          </style>
        </head>
        <body>
          <div class="header-banner">
            <div>
              <div class="org-title">Official Master Class Record &amp; Grade Report</div>
              <div class="org-sub">Institutional Learning Management System · Academic Term 2025–2026</div>
            </div>
            <div style="text-align: right; font-size: 11px; color: #475569;">
              <strong>Date Issued:</strong> ${new Date().toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })}
            </div>
          </div>

          <div class="meta-grid">
            <div class="meta-box">
              <div class="label">Class &amp; Section</div>
              <div class="val">${className} · ${sectionName}</div>
            </div>
            <div class="meta-box">
              <div class="label">Reporting Period</div>
              <div class="val">${formatDateRange(startDate, endDate)}</div>
            </div>
            <div class="meta-box">
              <div class="label">Total Enrolled</div>
              <div class="val">${students.length} Learners</div>
            </div>
            <div class="meta-box">
              <div class="label">Section Grade Average</div>
              <div class="val">${classGradeAverage}%</div>
            </div>
          </div>

          <table>
            <thead>
              <tr>
                <th class="center" style="width: 30px;">#</th>
                <th style="width: 95px;">LRN / Student ID</th>
                <th>Learner Full Name</th>
                <th class="center" style="width: 85px;">Attendance</th>
                ${assessmentColumns.map(col => `<th class="center">${col.title} <span style="font-weight: normal; color: #64748b;">(${col.maxScore ?? 100}p)</span></th>`).join('')}
                <th class="center" style="width: 85px;">Average</th>
                <th class="center" style="width: 110px;">Status</th>
              </tr>
            </thead>
            <tbody>
              ${students.length === 0 ? `
                <tr>
                  <td colspan="${assessmentColumns.length + 6}" class="center" style="padding: 24px; color: #64748b;">
                    No learners currently enrolled in this section.
                  </td>
                </tr>
              ` : students.map((st, i) => {
      const weighted = computeWeightedAssessmentMetrics(st.assessments, assessmentColumns);
      const badgeClass = weighted.status === 'Excellent' ? 'badge-excellent' : weighted.status === 'Good' ? 'badge-good' : 'badge-needs';
      const att = getStudentAttendanceMetrics(st, attendanceDates);
      return `
                  <tr>
                    <td class="center" style="color: #64748b;">${i + 1}</td>
                    <td style="font-family: monospace; font-weight: 700;">${st.id}</td>
                    <td style="font-weight: 600;">${st.name}</td>
                    <td class="center"><strong>${att.hasRecords ? `${att.percentage}%` : '—'}</strong></td>
                    ${assessmentColumns.map(col => {
        const sc = st.assessments.find(a => a.id === col.id);
        return `<td class="center">${sc?.score !== undefined ? `<strong>${sc.score}</strong> <span style="color:#64748b; font-size:10px;">(${sc.percentage}%)</span>` : '<span style="color:#cbd5e1;">—</span>'}</td>`;
      }).join('')}
                    <td class="center"><strong>${weighted.hasScores ? `${weighted.percentage}%` : '—'}</strong></td>
                    <td class="center">${weighted.hasScores ? `<span class="badge ${badgeClass}">${weighted.status}</span>` : '<span style="color:#cbd5e1;">—</span>'}</td>
                  </tr>
                `;
    }).join('')}
            </tbody>
          </table>

          <div class="footer-signatures">
            <div>
              <div class="sig-line">Class Adviser / Subject Teacher</div>
              <div class="sig-title">Signature over Printed Name</div>
            </div>
            <div>
              <div class="sig-line">Department Head / Academic Coordinator</div>
              <div class="sig-title">Verified and Reviewed</div>
            </div>
            <div>
              <div class="sig-line">School Principal / Registrar</div>
              <div class="sig-title">Official Approval</div>
            </div>
          </div>

          <script>
            window.onload = function() {
              setTimeout(function() {
                window.print();
              }, 300);
            };
          </script>
        </body>
      </html>
    `;

    printWindow.document.open();
    printWindow.document.write(html);
    printWindow.document.close();
    setShowExportModal(false);
  };

  const loadClassRecords = async (
    sDate = startDate,
    eDate = endDate,
    preferredClassName?: string,
    preferredSectionId?: string
  ) => {
    try {
      const resolvedRange = !sDate || !eDate ? getInitialRange() : { start: sDate, end: eDate };
      const url = `/api/teacher/grades?startDate=${resolvedRange.start}&endDate=${resolvedRange.end}`;
      const response = await fetch(url, { cache: 'no-store' });
      const data = await response.json();
      if (!response.ok || !Array.isArray(data.grades)) return;

      const groupMap = new Map<string, ClassGroup>();
      for (const grade of data.grades) {
        const cName = String(grade.name || 'Grade 1').trim();
        const sName = String(grade.section || grade.sections?.[0]?.name || 'Main Section').trim();
        const studentList: StudentRecord[] = Array.isArray(grade.sections?.[0]?.studentList) ? grade.sections[0].studentList : [];
        const activities: AssessmentCell[] = Array.isArray(grade.sections?.[0]?.activities) ? grade.sections[0].activities : [];
        const sectionItem: SectionItem = {
          id: String(grade.id),
          name: sName,
          count: Number(grade.students ?? studentList.length ?? 0),
          students: studentList,
          activities,
        };

        if (!groupMap.has(cName)) {
          groupMap.set(cName, {
            name: cName,
            totalCount: 0,
            sections: [],
          });
        }
        const group = groupMap.get(cName)!;
        group.sections.push(sectionItem);
        group.totalCount += sectionItem.count;
      }

      const groups = Array.from(groupMap.values());
      setClassGroups(groups);
      setAvailableStudentDirectory(Array.isArray(data.availableStudents) ? data.availableStudents : []);
      setAttendanceDates(Array.isArray(data.dates) ? data.dates : []);

      if (groups.length > 0) {
        let nextClassName = preferredClassName;
        if (!nextClassName && preferredSectionId) {
          const groupWithSection = groups.find((g) =>
            g.sections.some((s) => s.id === preferredSectionId)
          );
          if (groupWithSection) {
            nextClassName = groupWithSection.name;
          }
        }
        if (!nextClassName) {
          const exists = groups.some((g) => g.name === selectedClassName);
          nextClassName = exists ? selectedClassName : groups[0].name;
        } else {
          const exists = groups.some((g) => g.name === nextClassName);
          if (!exists) nextClassName = groups[0].name;
        }

        const currentGroup = groups.find((g) => g.name === nextClassName) || groups[0];
        setSelectedClassName(currentGroup.name);

        let nextSecId = preferredSectionId;
        if (!nextSecId) {
          const secExists = currentGroup.sections.some((s) => s.id === selectedSectionId);
          nextSecId = secExists ? selectedSectionId : (currentGroup.sections[0]?.id ?? '');
        } else {
          const secExists = currentGroup.sections.some((s) => s.id === nextSecId);
          if (!secExists) nextSecId = currentGroup.sections[0]?.id ?? '';
        }
        setSelectedSectionId(nextSecId);
      } else {
        setSelectedClassName('');
        setSelectedSectionId('');
      }
    } catch (error) {
      console.error('Class records fetch error:', error);
    }
  };

  useEffect(() => {
    let sDate = startDate;
    let eDate = endDate;
    if (!sDate || !eDate) {
      const initial = getInitialRange();
      sDate = initial.start;
      eDate = initial.end;
      setStartDate(sDate);
      setEndDate(eDate);
      setCalendarMonth(new Date());
    }
    loadClassRecords(sDate, eDate, queryClass || undefined, querySection || undefined);
  }, [queryClass, querySection]);

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (calendarRef.current && !calendarRef.current.contains(event.target as Node)) {
        setShowCalendar(false);
        setRangeSelecting('none');
        setTempStart(null);
      }
      if (openAttendanceCell && !(event.target as Element)?.closest('.attendance-dropdown-wrapper')) {
        setOpenAttendanceCell(null);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [openAttendanceCell]);

  const selectedClass = useMemo(
    () => classGroups.find((g) => g.name === selectedClassName) ?? classGroups[0] ?? null,
    [classGroups, selectedClassName]
  );

  const selectedSection = useMemo(
    () => selectedClass?.sections.find((s) => s.id === selectedSectionId) ?? selectedClass?.sections[0] ?? null,
    [selectedClass, selectedSectionId]
  );

  const assessmentColumns = useMemo(() => {
    const columns = new Map<number, AssessmentCell>();
    selectedSection?.activities?.forEach((activity) => columns.set(activity.id, activity));
    selectedSection?.students.forEach((student) => student.assessments.forEach((assessment) => {
      if (!columns.has(assessment.id)) columns.set(assessment.id, assessment);
    }));
    return Array.from(columns.values());
  }, [selectedSection]);

  const getStudentAttendanceMetrics = (student: StudentRecord, dates: string[]) => {
    let presentCount = 0;
    let lateCount = 0;
    let excusedCount = 0;
    let absentCount = 0;
    let totalMarked = 0;

    dates.forEach((dateStr) => {
      const record = student.attendance.find((a) => a.date === dateStr);
      const status = record?.status;
      if (status === 'present') {
        presentCount++;
        totalMarked++;
      } else if (status === 'late') {
        lateCount++;
        totalMarked++;
      } else if (status === 'excused') {
        excusedCount++;
        totalMarked++;
      } else if (status === 'absent') {
        absentCount++;
        totalMarked++;
      }
    });

    if (totalMarked === 0) {
      return {
        percentage: 100,
        status: 'Unmarked',
        hasRecords: false,
        presentCount,
        absentCount,
        lateCount,
        excusedCount,
        totalMarked,
      };
    }

    const scoreSum = (presentCount * 1.0) + (lateCount * 0.8) + (excusedCount * 1.0);
    const percentage = Number(((scoreSum / totalMarked) * 100).toFixed(1));
    const status = percentage >= 90 ? 'Excellent' : percentage >= 75 ? 'Good' : 'Needs Improvement';

    return {
      percentage,
      status,
      hasRecords: true,
      presentCount,
      absentCount,
      lateCount,
      excusedCount,
      totalMarked,
    };
  };

  const filteredStudents = useMemo(() => {
    return (selectedSection?.students ?? []).filter((student) => {
      const query = searchTerm.trim().toLowerCase();
      const matchesSearch = !query || student.name.toLowerCase().includes(query) || student.id.toLowerCase().includes(query);
      if (statusFilter === 'All Status') return matchesSearch;
      if (activeView === 'Assessments') {
        const weighted = computeWeightedAssessmentMetrics(student.assessments, assessmentColumns);
        return matchesSearch && weighted.hasScores && weighted.status === statusFilter;
      }
      const attStatus = getStudentAttendanceMetrics(student, attendanceDates).status;
      return matchesSearch && attStatus === statusFilter;
    });
  }, [searchTerm, selectedSection, statusFilter, activeView, assessmentColumns, attendanceDates]);

  const classAttendanceAverage = useMemo(() => {
    if (!selectedSection || selectedSection.students.length === 0) return 0;
    const enrolledStudents = selectedSection.students;
    const studentMetrics = enrolledStudents.map((student) => getStudentAttendanceMetrics(student, attendanceDates));
    const validStudents = studentMetrics.filter((m) => m.hasRecords);
    if (validStudents.length === 0) return 100;
    const sum = validStudents.reduce((acc, m) => acc + m.percentage, 0);
    return Number((sum / validStudents.length).toFixed(1));
  }, [selectedSection, attendanceDates]);

  const classGradeAverage = useMemo(() => {
    if (!selectedSection || selectedSection.students.length === 0) return 0;
    const metricsList = selectedSection.students
      .map((s) => computeWeightedAssessmentMetrics(s.assessments, assessmentColumns))
      .filter((m) => m.hasScores);
    if (metricsList.length === 0) return 0;
    const sum = metricsList.reduce((acc, m) => acc + m.percentage, 0);
    return Number((sum / metricsList.length).toFixed(1));
  }, [selectedSection, assessmentColumns]);

  const formatDate = (date: string) => {
    if (!date) return '';
    const [y, m, d] = date.split('-').map(Number);
    if (!y || !m || !d) return date;
    return new Date(y, m - 1, d, 12, 0, 0).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  };

  const formatDateHeader = (dateStr: string) => {
    const [y, m, d] = dateStr.split('-').map(Number);
    if (!y || !m || !d) return { dayName: '', monthDay: dateStr };
    const dt = new Date(y, m - 1, d, 12, 0, 0);
    const dayName = dt.toLocaleDateString('en-US', { weekday: 'short' });
    const monthDay = dt.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
    return { dayName, monthDay };
  };

  const formatDateRange = (startStr: string, endStr: string) => {
    if (!startStr || !endStr) return 'Select dates';
    const [sy, sm, sd] = startStr.split('-').map(Number);
    const [ey, em, ed] = endStr.split('-').map(Number);
    if (!sy || !sm || !sd || !ey || !em || !ed) return `${startStr} - ${endStr}`;
    const start = new Date(sy, sm - 1, sd, 12, 0, 0);
    const end = new Date(ey, em - 1, ed, 12, 0, 0);
    const startMonth = start.toLocaleDateString('en-US', { month: 'short' });
    const endMonth = end.toLocaleDateString('en-US', { month: 'short' });
    const startDay = start.getDate();
    const endDay = end.getDate();
    const year = end.getFullYear();

    if (startStr === endStr) {
      return `${startMonth} ${startDay}, ${year}`;
    }
    if (startMonth === endMonth && sy === ey) {
      return `${startMonth} ${startDay} - ${endDay}, ${year}`;
    }
    return `${startMonth} ${startDay} - ${endMonth} ${endDay}, ${year}`;
  };

  const applyDateRange = (newStart: string, newEnd: string) => {
    setStartDate(newStart);
    setEndDate(newEnd);
    setShowCalendar(false);
    setRangeSelecting('none');
    setTempStart(null);
    loadClassRecords(newStart, newEnd, selectedClassName, selectedSectionId);
  };

  const shiftDateRange = (days: number) => {
    const [sy, sm, sd] = startDate.split('-').map(Number);
    const [ey, em, ed] = endDate.split('-').map(Number);
    if (!sy || !sm || !sd || !ey || !em || !ed) return;
    const s = new Date(sy, sm - 1, sd + days, 12, 0, 0);
    const e = new Date(ey, em - 1, ed + days, 12, 0, 0);
    applyDateRange(toLocalDateString(s), toLocalDateString(e));
  };

  const setPreset = (preset: 'today' | 'this-week' | 'last-week' | 'last-7' | 'last-14' | 'this-month') => {
    const today = new Date();
    let s = new Date(today.getFullYear(), today.getMonth(), today.getDate(), 12, 0, 0);
    let e = new Date(today.getFullYear(), today.getMonth(), today.getDate(), 12, 0, 0);

    if (preset === 'today') {
      // today only
    } else if (preset === 'this-week') {
      const day = today.getDay();
      const diffToMon = day === 0 ? -6 : 1 - day;
      s = new Date(today.getFullYear(), today.getMonth(), today.getDate() + diffToMon, 12, 0, 0);
      e = new Date(s.getFullYear(), s.getMonth(), s.getDate() + 6, 12, 0, 0);
    } else if (preset === 'last-week') {
      const day = today.getDay();
      const diffToMon = day === 0 ? -6 : 1 - day;
      s = new Date(today.getFullYear(), today.getMonth(), today.getDate() + diffToMon - 7, 12, 0, 0);
      e = new Date(s.getFullYear(), s.getMonth(), s.getDate() + 6, 12, 0, 0);
    } else if (preset === 'last-7') {
      s = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 6, 12, 0, 0);
    } else if (preset === 'last-14') {
      s = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 13, 12, 0, 0);
    } else if (preset === 'this-month') {
      s = new Date(today.getFullYear(), today.getMonth(), 1, 12, 0, 0);
      e = new Date(today.getFullYear(), today.getMonth() + 1, 0, 12, 0, 0);
    }

    applyDateRange(toLocalDateString(s), toLocalDateString(e));
    setCalendarMonth(s);
  };

  const handleCalendarDayClick = (dayStr: string) => {
    if (rangeSelecting === 'none') {
      setTempStart(dayStr);
      setRangeSelecting('start');
    } else {
      if (tempStart && dayStr < tempStart) {
        applyDateRange(dayStr, tempStart);
      } else if (tempStart) {
        applyDateRange(tempStart, dayStr);
      } else {
        applyDateRange(dayStr, dayStr);
      }
    }
  };

  const updateAttendanceStatus = async (student: StudentRecord, dateStr: string, newStatus: AttendanceStatus) => {
    if (!selectedSection) return;

    // Optimistic UI update
    setClassGroups((currentGroups) =>
      currentGroups.map((group) => {
        if (group.name !== selectedClass?.name) return group;
        return {
          ...group,
          sections: group.sections.map((sec) => {
            if (sec.id !== selectedSection.id) return sec;
            return {
              ...sec,
              students: sec.students.map((st) => {
                if (st.id !== student.id) return st;
                const nextAttendance = st.attendance.map((day) => {
                  if (day.date === dateStr) {
                    return {
                      ...day,
                      status: newStatus,
                      attended: newStatus === 'present' || newStatus === 'late',
                    };
                  }
                  return day;
                });
                return {
                  ...st,
                  attendance: nextAttendance,
                };
              }),
            };
          }),
        };
      })
    );

    try {
      await fetch('/api/teacher/grades', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'save-attendance',
          classId: Number(selectedSection.id),
          studentId: student.userId ?? Number(student.id),
          date: dateStr,
          status: newStatus,
        }),
      });
    } catch (err) {
      console.error('Failed to save attendance:', err);
    }
  };

  const handleMarkAllPresent = async () => {
    if (!selectedSection || selectedSection.students.length === 0 || attendanceDates.length === 0) return;
    setIsMarkingAll(true);

    const updates: Array<{ studentId: number; date: string; status: 'present' }> = [];

    // Optimistic batch update
    setClassGroups((currentGroups) =>
      currentGroups.map((group) => {
        if (group.name !== selectedClass?.name) return group;
        return {
          ...group,
          sections: group.sections.map((sec) => {
            if (sec.id !== selectedSection.id) return sec;
            return {
              ...sec,
              students: sec.students.map((st) => {
                const nextAttendance = st.attendance.map((day) => {
                  if (day.date && attendanceDates.includes(day.date)) {
                    const stId = st.userId ?? Number(st.id);
                    if (stId) {
                      updates.push({ studentId: stId, date: day.date, status: 'present' });
                    }
                    return { ...day, status: 'present' as AttendanceStatus, attended: true };
                  }
                  return day;
                });
                return {
                  ...st,
                  attendance: nextAttendance,
                };
              }),
            };
          }),
        };
      })
    );

    try {
      await fetch('/api/teacher/grades', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'bulk-save-attendance',
          classId: Number(selectedSection.id),
          updates,
        }),
      });
    } catch (err) {
      console.error('Failed to bulk mark present:', err);
    } finally {
      setIsMarkingAll(false);
    }
  };

  const openModal = (nextModal: ModalState) => {
    setModal(nextModal);
    setModalName(nextModal.currentName ?? '');
    setModalStudentId('');
  };

  const handleModalSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!modal) return;

    if (modal.action === 'delete') {
      if (modal.kind === 'student' && selectedSection) {
        const studentUserId = modal.studentUserId ?? Number(modal.studentId);
        if (studentUserId) {
          setClassGroups((prev) =>
            prev.map((group) => ({
              ...group,
              sections: group.sections.map((sec) => {
                if (sec.id !== selectedSection.id) return sec;
                return {
                  ...sec,
                  count: Math.max(0, sec.count - 1),
                  students: sec.students.filter(
                    (s) => s.id !== modal.studentId && s.userId !== studentUserId
                  ),
                };
              }),
            }))
          );
          await fetch('/api/teacher/grades', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              action: 'remove-student',
              classId: Number(selectedSection.id),
              studentId: studentUserId,
            }),
          });
          await loadClassRecords();
        }
        setModal(null);
        return;
      }
      setModal(null);
      return;
    }

    if (modal.kind === 'student' && selectedSection) {
      const student = availableStudentDirectory.find((entry) => entry.id === modalStudentId && !selectedSection.students.some((enrolled) => enrolled.id === entry.id));
      if (!student) return;
      const response = await fetch('/api/teacher/enrollment', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'save',
          classId: Number(selectedSection.id),
          enrolledIds: [...selectedSection.students.map((entry) => entry.userId).filter((id): id is number => Boolean(id)), student.userId ?? Number(student.id)],
        }),
      });
      if (response.ok) {
        await loadClassRecords(startDate, endDate, selectedClassName, selectedSectionId);
      }
      setModal(null);
      return;
    }

    setModal(null);
  };

  const availableStudents = useMemo(() => availableStudentDirectory.filter((student, index, directory) => (
    directory.findIndex((entry) => entry.id === student.id) === index &&
    !(selectedSection?.students ?? []).some((enrolled) => enrolled.id === student.id) &&
    (!modalName.trim() || `${student.name} ${student.id}`.toLowerCase().includes(modalName.trim().toLowerCase()))
  )), [modalName, selectedSection]);

  const renderCalendarPopover = () => {
    const activeCalendarMonth = calendarMonth ?? new Date();
    const year = activeCalendarMonth.getFullYear();
    const month = activeCalendarMonth.getMonth();
    const monthName = activeCalendarMonth.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });

    const firstDayIndex = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const daysInPrevMonth = new Date(year, month, 0).getDate();

    const cells: Array<{ dateStr: string; dayNum: number; isCurrentMonth: boolean }> = [];

    // Prev month days
    for (let i = firstDayIndex - 1; i >= 0; i--) {
      const d = daysInPrevMonth - i;
      const prevM = new Date(year, month - 1, d, 12, 0, 0);
      cells.push({ dateStr: toLocalDateString(prevM), dayNum: d, isCurrentMonth: false });
    }
    // Current month days
    for (let d = 1; d <= daysInMonth; d++) {
      const curM = new Date(year, month, d, 12, 0, 0);
      cells.push({ dateStr: toLocalDateString(curM), dayNum: d, isCurrentMonth: true });
    }
    // Next month days to fill grid
    const remaining = (cells.length <= 35 ? 35 : 42) - cells.length;
    for (let d = 1; d <= remaining; d++) {
      const nextM = new Date(year, month + 1, d, 12, 0, 0);
      cells.push({ dateStr: toLocalDateString(nextM), dayNum: d, isCurrentMonth: false });
    }

    const todayStr = toLocalDateString(new Date());
    const activeStart = tempStart || startDate;
    const activeEnd = rangeSelecting === 'start' ? (tempStart || startDate) : endDate;
    const minD = activeStart < activeEnd ? activeStart : activeEnd;
    const maxD = activeStart < activeEnd ? activeEnd : activeStart;

    return (
      <div className="absolute right-0 sm:left-0 top-full z-50 mt-2 w-[340px] sm:w-[380px] rounded-3xl border border-slate-200 bg-white p-5 shadow-2xl animate-in fade-in zoom-in-95">
        {/* Presets */}
        <div className="mb-3.5 flex flex-wrap gap-1.5 border-b border-slate-100 pb-3.5">
          {[
            { label: 'Today', key: 'today' as const },
            { label: 'This Week', key: 'this-week' as const },
            { label: 'Last 7 Days', key: 'last-7' as const },
            { label: 'Last 14 Days', key: 'last-14' as const },
            { label: 'This Month', key: 'this-month' as const },
          ].map((preset) => (
            <button
              key={preset.key}
              type="button"
              onClick={() => setPreset(preset.key)}
              className="rounded-xl bg-slate-100 px-3 py-1 text-xs font-bold text-slate-700 transition hover:bg-indigo-50 hover:text-indigo-600 cursor-pointer"
            >
              {preset.label}
            </button>
          ))}
        </div>

        {/* Month Navigation */}
        <div className="mb-3 flex items-center justify-between">
          <button
            type="button"
            onClick={() => setCalendarMonth(new Date(year, month - 1, 1))}
            className="flex h-8 w-8 items-center justify-center rounded-xl text-slate-600 transition hover:bg-slate-100 cursor-pointer"
          >
            <Icon type="arrow-left" className="h-4 w-4" />
          </button>
          <span className="text-sm font-extrabold text-slate-900">{monthName}</span>
          <button
            type="button"
            onClick={() => setCalendarMonth(new Date(year, month + 1, 1))}
            className="flex h-8 w-8 items-center justify-center rounded-xl text-slate-600 transition hover:bg-slate-100 cursor-pointer"
          >
            <Icon type="arrow-right" className="h-4 w-4" />
          </button>
        </div>

        {/* Week Day Labels */}
        <div className="grid grid-cols-7 gap-1 text-center text-[10px] font-black uppercase tracking-wider text-slate-400">
          {['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'].map((d) => (
            <div key={d} className="py-1">{d}</div>
          ))}
        </div>

        {/* Calendar Day Grid */}
        <div className="grid grid-cols-7 gap-1 mt-1">
          {cells.map((cell) => {
            const inRange = cell.dateStr >= minD && cell.dateStr <= maxD;
            const isStart = cell.dateStr === minD;
            const isEnd = cell.dateStr === maxD;
            const isToday = cell.dateStr === todayStr;

            return (
              <button
                key={cell.dateStr}
                type="button"
                onClick={() => handleCalendarDayClick(cell.dateStr)}
                className={`relative flex h-8 w-full items-center justify-center rounded-xl text-xs font-semibold transition cursor-pointer ${isStart || isEnd
                  ? 'bg-indigo-600 font-extrabold text-white shadow-sm'
                  : inRange
                    ? 'bg-indigo-50 font-bold text-indigo-700'
                    : cell.isCurrentMonth
                      ? 'text-slate-800 hover:bg-slate-100'
                      : 'text-slate-300 hover:bg-slate-50'
                  } ${isToday && !isStart && !isEnd ? 'ring-2 ring-indigo-400/40' : ''}`}
              >
                {cell.dayNum}
              </button>
            );
          })}
        </div>

        {/* Footer info & Done */}
        <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3 text-xs">
          <span className="text-slate-500 font-medium truncate max-w-[200px]">
            {rangeSelecting === 'start'
              ? `Select end date (Start: ${tempStart})`
              : formatDateRange(startDate, endDate)}
          </span>
          <button
            type="button"
            onClick={() => {
              setShowCalendar(false);
              setRangeSelecting('none');
              setTempStart(null);
            }}
            className="rounded-xl bg-indigo-600 px-4 py-1.5 font-bold text-white transition hover:bg-indigo-700 cursor-pointer shadow-xs"
          >
            Apply Range
          </button>
        </div>
      </div>
    );
  };

  const renderAttendanceView = () => (
    <>
      <div className="mb-4 flex flex-col gap-3 lg:flex-row lg:items-center">
        <div className="relative flex-1">
          <Icon type="search" className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            suppressHydrationWarning
            value={searchTerm}
            onChange={(event) => setSearchTerm(event.target.value)}
            placeholder="Search learners by name or student ID..."
            className="w-full rounded-2xl border border-slate-200 bg-white py-2.5 pl-10 pr-4 text-xs sm:text-sm text-slate-900 placeholder:text-slate-400 outline-none focus:border-indigo-600 focus:ring-2 focus:ring-indigo-100 transition shadow-2xs"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {/* Quick Shift Previous 7 days */}
          <button
            type="button"
            suppressHydrationWarning
            onClick={() => shiftDateRange(-7)}
            aria-label="Previous 7 days"
            title="Previous 7 days"
            className="flex h-10 w-10 items-center justify-center rounded-2xl border border-slate-200 bg-white text-slate-600 shadow-2xs transition hover:bg-slate-50 cursor-pointer"
          >
            <Icon type="arrow-left" className="h-4 w-4" />
          </button>

          {/* Calendar Picker Trigger */}
          <div className="relative" ref={calendarRef}>
            <button
              type="button"
              suppressHydrationWarning
              onClick={() => setShowCalendar(!showCalendar)}
              className={`flex items-center gap-2 rounded-2xl border px-3.5 py-2.5 text-xs sm:text-sm font-bold shadow-2xs transition cursor-pointer ${showCalendar
                ? 'border-indigo-600 bg-indigo-50/70 text-indigo-700 ring-2 ring-indigo-100'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                }`}
            >
              <Icon type="calendar" className="h-4 w-4 text-indigo-600" />
              <span>{formatDateRange(startDate, endDate)}</span>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" className="h-3.5 w-3.5 text-slate-400"><path d="m6 9 6 6 6-6" /></svg>
            </button>

            {showCalendar && renderCalendarPopover()}
          </div>

          {/* Quick Shift Next 7 days */}
          <button
            type="button"
            suppressHydrationWarning
            onClick={() => shiftDateRange(7)}
            aria-label="Next 7 days"
            title="Next 7 days"
            className="flex h-10 w-10 items-center justify-center rounded-2xl border border-slate-200 bg-white text-slate-600 shadow-2xs transition hover:bg-slate-50 cursor-pointer"
          >
            <Icon type="arrow-right" className="h-4 w-4" />
          </button>

          {/* Status Filter */}
          <select
            suppressHydrationWarning
            value={statusFilter}
            onChange={(event) => setStatusFilter(event.target.value)}
            className="rounded-2xl border border-slate-200 bg-white px-3 py-2.5 text-xs sm:text-sm font-semibold text-slate-700 outline-none focus:border-indigo-600 shadow-2xs cursor-pointer"
          >
            {classOptions.map((option) => (
              <option key={option} value={option}>
                {option}
              </option>
            ))}
          </select>

          {/* Mark All Present Fast Button */}
          <button
            type="button"
            suppressHydrationWarning
            disabled={isMarkingAll || filteredStudents.length === 0}
            onClick={handleMarkAllPresent}
            title="Fast 1-click attendance: Mark all students present for the visible date range"
            className="inline-flex items-center gap-1.5 rounded-2xl bg-emerald-600 hover:bg-emerald-700 active:bg-emerald-800 px-3.5 py-2.5 text-xs sm:text-sm font-bold text-white shadow-xs transition disabled:opacity-50 cursor-pointer"
          >
            <Icon type="check" className="h-4 w-4" />
            <span>{isMarkingAll ? 'Marking...' : 'Mark All Present'}</span>
          </button>
        </div>
      </div>

      {/* Spreadsheet Container */}
      <div className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-xs">
        <div className="overflow-x-auto min-h-[380px] pb-24">
          <table className="min-w-260 w-full border-collapse text-left">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-black uppercase tracking-wider text-slate-500">
                <th className="sticky left-0 bg-slate-50 px-4 py-3.5 z-20 shadow-[2px_0_5px_-2px_rgba(0,0,0,0.05)] w-28">
                  Student ID
                </th>
                <th className="sticky left-28 bg-slate-50 px-4 py-3.5 z-20 shadow-[2px_0_5px_-2px_rgba(0,0,0,0.05)] min-w-[200px]">
                  Learner Full Name
                </th>
                {attendanceDates.map((date) => {
                  const { dayName, monthDay } = formatDateHeader(date);
                  return (
                    <th key={date} className="px-3 py-2.5 text-center min-w-[68px]">
                      <span className="block text-[10px] font-black text-indigo-600 uppercase tracking-widest">{dayName}</span>
                      <span className="block text-xs font-bold text-slate-800 mt-0.5">{monthDay}</span>
                    </th>
                  );
                })}
                <th className="px-4 py-3.5 text-center min-w-[90px]">Rate</th>
                <th className="px-4 py-3.5 text-center min-w-[120px]">Evaluation</th>
                <th className="px-4 py-3.5 text-center min-w-[90px]">Action</th>
              </tr>
            </thead>

            <tbody className="divide-y divide-slate-100">
              {filteredStudents.length === 0 ? (
                <tr>
                  <td colSpan={attendanceDates.length + 5} className="py-14 text-center text-sm text-slate-400 font-medium">
                    No learners found matching your criteria.
                  </td>
                </tr>
              ) : (
                filteredStudents.map((student, studentIndex) => (
                  <tr
                    key={student.id}
                    onContextMenu={(e) => handleStudentContextMenu(e, student)}
                    className="text-sm text-slate-800 hover:bg-slate-50/70 transition-colors group cursor-context-menu"
                  >
                    {/* Sticky Student ID */}
                    <td
                      onContextMenu={(e) => handleStudentContextMenu(e, student)}
                      className="sticky left-0 bg-white group-hover:bg-slate-50/70 px-4 py-3 font-mono font-bold text-xs text-slate-600 z-10 shadow-[2px_0_5px_-2px_rgba(0,0,0,0.05)] cursor-context-menu"
                    >
                      {student.id}
                    </td>

                    {/* Sticky Student Name with Avatar & Profile trigger */}
                    <td
                      onContextMenu={(e) => handleStudentContextMenu(e, student)}
                      className="sticky left-28 bg-white group-hover:bg-slate-50/70 px-4 py-3 z-10 shadow-[2px_0_5px_-2px_rgba(0,0,0,0.05)] cursor-context-menu"
                    >
                      <div className="flex items-center justify-between gap-2.5">
                        <button
                          type="button"
                          onClick={() => {
                            setProfileModalStudent(student);
                            setProfileModalTab('overview');
                          }}
                          title="Click or right-click to view student profile"
                          className="flex items-center gap-3 text-left group/name hover:opacity-90 transition cursor-pointer"
                        >
                          <div className="flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-indigo-100 bg-indigo-50 shadow-2xs group-hover/name:ring-2 group-hover/name:ring-indigo-300 transition-all">
                            <UserAvatar seed={student.avatarSeed || student.id} size={32} className="h-full w-full object-cover" />
                          </div>
                          <div>
                            <span className="font-bold text-slate-900 whitespace-nowrap group-hover/name:text-indigo-600 transition block">
                              {student.name}
                            </span>
                          </div>
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            setProfileModalStudent(student);
                            setProfileModalTab('overview');
                          }}
                          title="View Profile (or right-click)"
                          className="opacity-0 group-hover:opacity-100 transition-opacity p-1 text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 rounded-lg cursor-pointer"
                        >
                          <Icon type="user" className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>

                    {/* Attendance Cells */}
                    {student.attendance.map((day, index) => {
                      const cellDate = day.date || attendanceDates[index] || '';
                      const status: AttendanceStatus = day.status || 'unmarked';
                      const isOpen = openAttendanceCell?.studentId === student.id && openAttendanceCell?.date === cellDate;
                      const isNearBottom = filteredStudents.length >= 5 && studentIndex >= filteredStudents.length - 2 && studentIndex >= 2;

                      return (
                        <td key={`${student.id}-${cellDate}-${index}`} className="px-3 py-3 text-center">
                          <div className="relative inline-flex items-center justify-center attendance-dropdown-wrapper">
                            <button
                              type="button"
                              onClick={() => {
                                setOpenAttendanceCell(isOpen ? null : { studentId: student.id, date: cellDate });
                              }}
                              title={`${student.name} (${formatDate(cellDate)}): ${status === 'unmarked' ? 'Unmarked (Click to record)' : status.toUpperCase()}`}
                              className={`inline-flex h-8 w-8 items-center justify-center rounded-xl transition-all duration-150 hover:scale-105 active:scale-95 cursor-pointer shadow-2xs ${status === 'present'
                                ? 'bg-emerald-50 text-emerald-700 border border-emerald-200/80 hover:bg-emerald-100'
                                : status === 'late'
                                  ? 'bg-amber-50 text-amber-700 border border-amber-200/80 hover:bg-amber-100'
                                  : status === 'excused'
                                    ? 'bg-indigo-50 text-indigo-700 border border-indigo-200/80 hover:bg-indigo-100'
                                    : status === 'absent'
                                      ? 'bg-rose-50 text-rose-700 border border-rose-200/80 hover:bg-rose-100'
                                      : 'bg-slate-50 text-slate-400 hover:bg-slate-100 border border-dashed border-slate-300'
                                }`}
                            >
                              {status === 'present' && <Icon type="check" className="h-4 w-4" />}
                              {status === 'late' && <Icon type="clock" className="h-4 w-4" />}
                              {status === 'excused' && <Icon type="shield" className="h-4 w-4" />}
                              {status === 'absent' && <Icon type="x" className="h-4 w-4" />}
                              {status === 'unmarked' && <span className="text-xs font-bold text-slate-400">—</span>}
                            </button>

                            {/* Floating Fast Popover */}
                            {isOpen && (
                              <div
                                className={`absolute left-1/2 -translate-x-1/2 z-50 w-44 rounded-2xl border border-slate-200 bg-white p-2 shadow-2xl animate-in fade-in zoom-in-95 ${isNearBottom ? 'bottom-full mb-2' : 'top-full mt-2'
                                  }`}
                              >
                                <div className="px-2.5 py-1 text-[10px] font-black uppercase tracking-wider text-slate-400 border-b border-slate-100 mb-1.5 text-left">
                                  Mark Attendance
                                </div>
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setOpenAttendanceCell(null);
                                    updateAttendanceStatus(student, cellDate, 'present');
                                  }}
                                  className={`flex w-full items-center gap-2 rounded-xl px-2.5 py-1.5 text-xs font-bold transition text-left cursor-pointer ${status === 'present' ? 'bg-emerald-50 text-emerald-700' : 'text-slate-700 hover:bg-emerald-50/60'
                                    }`}
                                >
                                  <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-lg bg-emerald-100 text-emerald-700">
                                    <Icon type="check" className="h-3 w-3" />
                                  </span>
                                  <span>Present</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setOpenAttendanceCell(null);
                                    updateAttendanceStatus(student, cellDate, 'absent');
                                  }}
                                  className={`flex w-full items-center gap-2 rounded-xl px-2.5 py-1.5 text-xs font-bold transition text-left cursor-pointer ${status === 'absent' ? 'bg-rose-50 text-rose-700' : 'text-slate-700 hover:bg-rose-50/60'
                                    }`}
                                >
                                  <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-lg bg-rose-100 text-rose-700">
                                    <Icon type="x" className="h-3 w-3" />
                                  </span>
                                  <span>Absent</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setOpenAttendanceCell(null);
                                    updateAttendanceStatus(student, cellDate, 'late');
                                  }}
                                  className={`flex w-full items-center gap-2 rounded-xl px-2.5 py-1.5 text-xs font-bold transition text-left cursor-pointer ${status === 'late' ? 'bg-amber-50 text-amber-700' : 'text-slate-700 hover:bg-amber-50/60'
                                    }`}
                                >
                                  <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-lg bg-amber-100 text-amber-700">
                                    <Icon type="clock" className="h-3 w-3" />
                                  </span>
                                  <span>Late</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setOpenAttendanceCell(null);
                                    updateAttendanceStatus(student, cellDate, 'excused');
                                  }}
                                  className={`flex w-full items-center gap-2 rounded-xl px-2.5 py-1.5 text-xs font-bold transition text-left cursor-pointer ${status === 'excused' ? 'bg-indigo-50 text-indigo-700' : 'text-slate-700 hover:bg-indigo-50/60'
                                    }`}
                                >
                                  <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-lg bg-indigo-100 text-indigo-700">
                                    <Icon type="shield" className="h-3 w-3" />
                                  </span>
                                  <span>Excused</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setOpenAttendanceCell(null);
                                    updateAttendanceStatus(student, cellDate, 'unmarked');
                                  }}
                                  className="flex w-full items-center gap-2 rounded-xl px-2.5 py-1.5 text-xs font-bold text-slate-500 hover:bg-slate-100 transition text-left border-t border-slate-100 mt-1 pt-1.5 cursor-pointer"
                                >
                                  <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-500 text-xs font-black">
                                    —
                                  </span>
                                  <span>Clear Record</span>
                                </button>
                              </div>
                            )}
                          </div>
                        </td>
                      );
                    })}

                    {/* Calculated Attendance Rate */}
                    {(() => {
                      const att = getStudentAttendanceMetrics(student, attendanceDates);
                      return (
                        <>
                          <td className="px-4 py-3 text-center font-bold font-mono text-slate-900">
                            {att.hasRecords ? `${att.percentage}%` : '—'}
                          </td>
                          <td className="px-4 py-3 text-center">
                            <span
                              className={`inline-flex rounded-full px-3 py-1 text-xs font-extrabold ${!att.hasRecords
                                ? 'bg-slate-100 text-slate-500'
                                : att.status === 'Excellent'
                                  ? 'bg-emerald-50 text-emerald-700 border border-emerald-200/60'
                                  : att.status === 'Good'
                                    ? 'bg-blue-50 text-blue-700 border border-blue-200/60'
                                    : 'bg-amber-50 text-amber-700 border border-amber-200/60'
                                }`}
                            >
                              {att.status}
                            </span>
                          </td>
                        </>
                      );
                    })()}

                    {/* Actions */}
                    <td className="px-4 py-3 text-center">
                      <button
                        type="button"
                        onClick={() =>
                          openModal({
                            kind: 'student',
                            action: 'delete',
                            studentId: student.id,
                            studentUserId: student.userId,
                            currentName: student.name,
                          })
                        }
                        title="Remove student from this section"
                        className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-xl transition cursor-pointer"
                      >
                        <Icon type="trash" className="h-4 w-4" />
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );

  const handleOpenAddActivityModal = () => {
    setNewActivityName('');
    setNewActivityMaxPoints('100');
    setNewActivityType('Quiz');
    setAddActivityError(null);
    setShowAddActivityModal(true);
  };

  const handleCloseAddActivityModal = () => {
    if (isSavingActivity) return;
    setShowAddActivityModal(false);
    setAddActivityError(null);
  };

  const handleAddActivitySubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!selectedSection || isSavingActivity) return;

    const trimmedName = newActivityName.trim();
    if (!trimmedName) {
      setAddActivityError('Activity name is required.');
      return;
    }

    const rawMax = newActivityMaxPoints.trim();
    const parsedMax = rawMax === '' ? NaN : Number(rawMax);
    if (!Number.isFinite(parsedMax) || parsedMax <= 0) {
      setAddActivityError('Max points is required and must be greater than 0.');
      return;
    }

    if (!['Quiz', 'Seatwork', 'Exam'].includes(newActivityType)) {
      setAddActivityError('Type must be Quiz, Seatwork, or Exam.');
      return;
    }

    setIsSavingActivity(true);
    setAddActivityError(null);

    try {
      const response = await fetch('/api/teacher/grades', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'add-activity',
          classId: Number(selectedSection.id),
          title: trimmedName,
          maxPoints: parsedMax,
          type: newActivityType,
        }),
      });
      const data = await response.json();
      if (!response.ok || !data?.activity) {
        setAddActivityError(data?.error || 'Failed to add activity.');
        return;
      }

      const createdActivity: AssessmentCell = {
        id: Number(data.activity.id),
        title: String(data.activity.title),
        maxScore: Number(data.activity.maxScore ?? parsedMax),
        type: data.activity.type || newActivityType,
      };

      setClassGroups((currentGroups) =>
        currentGroups.map((group) => {
          if (group.name !== selectedClass?.name) return group;
          return {
            ...group,
            sections: group.sections.map((sec) => {
              if (sec.id !== selectedSection.id) return sec;
              return {
                ...sec,
                activities: [...(sec.activities ?? []), createdActivity],
              };
            }),
          };
        })
      );

      setShowAddActivityModal(false);
      setNewActivityName('');
      setNewActivityMaxPoints('100');
      setNewActivityType('Quiz');
      setAddActivityError(null);
    } catch (err) {
      console.error('Failed to add activity:', err);
      setAddActivityError('Network error while saving activity. Please try again.');
    } finally {
      setIsSavingActivity(false);
    }
  };

  const persistScoreToServer = async (
    studentUserId: number,
    activityId: number,
    score: number | null,
    maxScore: number
  ) => {
    try {
      if (score === null) {
        await fetch('/api/teacher/grades', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'delete-score',
            studentId: studentUserId,
            activityId,
          }),
        });
      } else {
        await fetch('/api/teacher/grades', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'save-score',
            studentId: studentUserId,
            activityId,
            score,
            maxScore,
          }),
        });
      }
    } catch (err) {
      console.error('Failed to persist score:', err);
    }
  };

  const applyStudentAssessmentScore = (
    student: StudentRecord,
    col: AssessmentCell,
    nextScore: number | null
  ) => {
    if (!selectedSection) return;
    const maxScore = col.maxScore ?? 100;
    const nextColumns = assessmentColumns;

    setClassGroups((currentGroups) =>
      currentGroups.map((group) => {
        if (group.name !== selectedClass?.name) return group;
        return {
          ...group,
          sections: group.sections.map((sec) => {
            if (sec.id !== selectedSection.id) return sec;
            return {
              ...sec,
              students: sec.students.map((st) => {
                if (st.id !== student.id && st.userId !== student.userId) return st;
                let nextAssessments: AssessmentCell[];
                if (nextScore === null) {
                  nextAssessments = st.assessments.filter((a) => a.id !== col.id);
                } else {
                  const pct = Number(((nextScore / maxScore) * 100).toFixed(1));
                  const updatedCell: AssessmentCell = {
                    id: col.id,
                    title: col.title,
                    type: col.type,
                    score: nextScore,
                    maxScore,
                    percentage: pct,
                  };
                  const exists = st.assessments.some((a) => a.id === col.id);
                  nextAssessments = exists
                    ? st.assessments.map((a) => (a.id === col.id ? updatedCell : a))
                    : [...st.assessments, updatedCell];
                }

                const weighted = computeWeightedAssessmentMetrics(nextAssessments, nextColumns);
                return {
                  ...st,
                  assessments: nextAssessments,
                  percentage: weighted.percentage,
                  status: weighted.status,
                };
              }),
            };
          }),
        };
      })
    );
  };

  const handleLearnerScoreChange = (student: StudentRecord, col: AssessmentCell, rawValue: string) => {
    const studentKey = student.userId ? String(student.userId) : student.id;
    const cellKey = `${selectedSection?.id ?? ''}:${studentKey}:${col.id}`;
    setScoreInputDrafts((prev) => ({ ...prev, [cellKey]: rawValue }));

    const existingTimer = scoreSaveTimers.get(cellKey);
    if (existingTimer) {
      clearTimeout(existingTimer);
      scoreSaveTimers.delete(cellKey);
    }

    const trimmed = rawValue.trim();
    const maxScore = col.maxScore ?? 100;
    const studentUserId = student.userId ?? Number(student.id);

    if (trimmed === '') {
      applyStudentAssessmentScore(student, col, null);
      if (studentUserId && Number.isFinite(studentUserId)) {
        const timer = setTimeout(() => {
          scoreSaveTimers.delete(cellKey);
          persistScoreToServer(studentUserId, col.id, null, maxScore);
        }, 350);
        scoreSaveTimers.set(cellKey, timer);
      }
      return;
    }

    const parsed = Number(trimmed);
    if (!Number.isFinite(parsed) || parsed < 0 || parsed > maxScore) {
      return;
    }

    applyStudentAssessmentScore(student, col, parsed);
    if (studentUserId && Number.isFinite(studentUserId)) {
      const timer = setTimeout(() => {
        scoreSaveTimers.delete(cellKey);
        persistScoreToServer(studentUserId, col.id, parsed, maxScore);
      }, 350);
      scoreSaveTimers.set(cellKey, timer);
    }
  };

  const handleLearnerScoreCommit = (student: StudentRecord, col: AssessmentCell) => {
    const studentKey = student.userId ? String(student.userId) : student.id;
    const cellKey = `${selectedSection?.id ?? ''}:${studentKey}:${col.id}`;
    const existingTimer = scoreSaveTimers.get(cellKey);
    if (existingTimer) {
      clearTimeout(existingTimer);
      scoreSaveTimers.delete(cellKey);
    }

    if (!(cellKey in scoreInputDrafts)) return;
    const rawValue = scoreInputDrafts[cellKey];
    const trimmed = rawValue.trim();
    const maxScore = col.maxScore ?? 100;
    const studentUserId = student.userId ?? Number(student.id);

    if (trimmed === '') {
      setScoreInputDrafts((prev) => {
        const next = { ...prev };
        delete next[cellKey];
        return next;
      });
      if (studentUserId && Number.isFinite(studentUserId)) {
        persistScoreToServer(studentUserId, col.id, null, maxScore);
      }
      return;
    }

    const parsed = Number(trimmed);
    if (!Number.isFinite(parsed) || parsed < 0 || parsed > maxScore) {
      return;
    }

    setScoreInputDrafts((prev) => {
      const next = { ...prev };
      delete next[cellKey];
      return next;
    });
    if (studentUserId && Number.isFinite(studentUserId)) {
      persistScoreToServer(studentUserId, col.id, parsed, maxScore);
    }
  };

  const handleConfirmDeleteColumn = async () => {
    if (!deleteColumnTarget || !selectedSection || isDeletingColumn) return;
    const targetId = deleteColumnTarget.id;
    setIsDeletingColumn(true);
    setDeleteColumnError(null);

    // Clear any pending debounced score saves for this column
    Array.from(scoreSaveTimers.entries()).forEach(([key, timer]) => {
      if (key.endsWith(`:${targetId}`)) {
        clearTimeout(timer);
        scoreSaveTimers.delete(key);
      }
    });

    try {
      const res = await fetch('/api/teacher/grades', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'delete-activity',
          activityId: targetId,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setDeleteColumnError(data?.error || 'Failed to delete column.');
        return;
      }

      const remainingColumns = assessmentColumns.filter((c) => c.id !== targetId);

      setScoreInputDrafts((prev) => {
        const next = { ...prev };
        Object.keys(next).forEach((k) => {
          if (k.endsWith(`:${targetId}`)) {
            delete next[k];
          }
        });
        return next;
      });

      setClassGroups((currentGroups) =>
        currentGroups.map((group) => {
          if (group.name !== selectedClass?.name) return group;
          return {
            ...group,
            sections: group.sections.map((sec) => {
              if (sec.id !== selectedSection.id) return sec;
              return {
                ...sec,
                activities: (sec.activities ?? []).filter((a) => a.id !== targetId),
                students: sec.students.map((st) => {
                  const nextAssessments = st.assessments.filter((a) => a.id !== targetId);
                  const weighted = computeWeightedAssessmentMetrics(
                    nextAssessments,
                    remainingColumns
                  );
                  return {
                    ...st,
                    assessments: nextAssessments,
                    percentage: weighted.percentage,
                    status: weighted.status,
                  };
                }),
              };
            }),
          };
        })
      );

      setDeleteColumnTarget(null);
      if (remainingColumns.length === 0) {
        setIsEditingColumns(false);
      }
    } catch (err) {
      console.error('Failed to delete activity column:', err);
      setDeleteColumnError('Network error while deleting column. Please try again.');
    } finally {
      setIsDeletingColumn(false);
    }
  };

  const renderAssessmentsView = () => (
    <>
      <div className="mb-4 flex flex-col gap-3 lg:flex-row lg:items-center">
        <div className="relative flex-1">
          <Icon type="search" className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            suppressHydrationWarning
            value={searchTerm}
            onChange={(event) => setSearchTerm(event.target.value)}
            placeholder="Search learners by name or student ID..."
            className="w-full rounded-2xl border border-slate-200 bg-white py-2.5 pl-10 pr-4 text-xs sm:text-sm text-slate-900 placeholder:text-slate-400 outline-none focus:border-indigo-600 focus:ring-2 focus:ring-indigo-100 transition shadow-2xs"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-2 rounded-2xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs sm:text-sm font-bold text-slate-700 shadow-2xs">
            <Icon type="table" className="h-4 w-4 text-indigo-600" />
            <span>{assessmentColumns.length} Graded Activities</span>
          </div>

          <select
            suppressHydrationWarning
            value={statusFilter}
            onChange={(event) => setStatusFilter(event.target.value)}
            className="rounded-2xl border border-slate-200 bg-white px-3 py-2.5 text-xs sm:text-sm font-semibold text-slate-700 outline-none focus:border-indigo-600 shadow-2xs cursor-pointer"
          >
            {classOptions.map((option) => (
              <option key={option} value={option}>
                {option}
              </option>
            ))}
          </select>

          <button
            type="button"
            suppressHydrationWarning
            disabled={!selectedSection || assessmentColumns.length === 0}
            onClick={() => setIsEditingColumns((prev) => !prev)}
            title={
              assessmentColumns.length === 0
                ? 'No activity columns to edit'
                : isEditingColumns
                  ? 'Finish editing columns'
                  : 'Edit or delete activity columns'
            }
            className={`inline-flex items-center gap-1.5 rounded-2xl border px-3.5 py-2.5 text-xs sm:text-sm font-bold shadow-2xs transition disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer ${
              isEditingColumns
                ? 'border-rose-300 bg-rose-50 text-rose-700 hover:bg-rose-100 ring-2 ring-rose-100'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 hover:border-slate-300'
            }`}
          >
            <Icon type={isEditingColumns ? 'check' : 'edit'} className="h-4 w-4" />
            <span>{isEditingColumns ? 'Done' : 'Edit'}</span>
          </button>

          <button
            type="button"
            suppressHydrationWarning
            disabled={!selectedSection}
            onClick={handleOpenAddActivityModal}
            className="inline-flex items-center gap-1.5 rounded-2xl bg-indigo-600 hover:bg-indigo-700 active:bg-indigo-800 px-3.5 py-2.5 text-xs sm:text-sm font-bold text-white shadow-xs transition disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
          >
            <Icon type="plus" className="h-4 w-4" />
            <span>Add activity</span>
          </button>
        </div>
      </div>

      {isEditingColumns && assessmentColumns.length > 0 && (
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-rose-200 bg-rose-50/70 px-4 py-2.5 text-xs font-bold text-rose-800">
          <span>
            Column Edit Mode: click <strong>Delete</strong> on any activity column header below to remove that column and recalculate grades.
          </span>
          <button
            type="button"
            onClick={() => setIsEditingColumns(false)}
            className="rounded-xl border border-rose-200 bg-white px-3 py-1 text-xs font-bold text-rose-700 hover:bg-rose-100 transition cursor-pointer"
          >
            Done
          </button>
        </div>
      )}

      {/* Spreadsheet Container */}
      <div className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-xs">
        <div className="overflow-x-auto min-h-[380px] pb-12">
          <table className="min-w-260 w-full border-collapse text-left">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-black uppercase tracking-wider text-slate-500">
                <th className="sticky left-0 bg-slate-50 px-4 py-3.5 z-20 shadow-[2px_0_5px_-2px_rgba(0,0,0,0.05)] w-28">
                  Student ID
                </th>
                <th className="sticky left-28 bg-slate-50 px-4 py-3.5 z-20 shadow-[2px_0_5px_-2px_rgba(0,0,0,0.05)] min-w-[200px]">
                  Learner Full Name
                </th>
                {assessmentColumns.map((col) => (
                  <th key={col.id} className="px-4 py-3.5 text-center min-w-[130px]">
                    <span className="block font-bold text-slate-800">{col.title}</span>
                    <span className="block text-[10px] font-semibold text-slate-400 normal-case">
                      Max: {col.maxScore ?? 100} pts
                    </span>
                    <div className="mt-0.5 flex flex-wrap items-center justify-center gap-1">
                      {col.type && (
                        <span
                          className={`inline-block rounded-md px-1.5 py-0.2 text-[9px] font-bold uppercase tracking-wider ${
                            String(col.type).toLowerCase() === 'live game'
                              ? 'bg-violet-50 text-violet-700 border border-violet-200/70'
                              : 'bg-indigo-50 text-indigo-600'
                          }`}
                        >
                          {col.type}
                        </span>
                      )}
                      {col.liveGameId && (
                        <Link
                          href={`/live-class-activities?session=${col.liveGameId}`}
                          title={`Linked Live Game Session #${col.liveGameId}`}
                          className="inline-block rounded-md bg-slate-100 hover:bg-slate-200 px-1.5 py-0.2 text-[9px] font-bold normal-case tracking-normal text-slate-600 transition"
                        >
                          #{col.liveGameId}
                        </Link>
                      )}
                    </div>
                    {isEditingColumns && (
                      <div className="mt-2 flex justify-center">
                        <button
                          type="button"
                          onClick={() => {
                            setDeleteColumnError(null);
                            setDeleteColumnTarget(col);
                          }}
                          title={`Delete column "${col.title}"`}
                          className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-600 px-2.5 py-1 text-[10px] font-extrabold uppercase tracking-wider text-rose-600 hover:text-white transition cursor-pointer shadow-2xs"
                        >
                          <Icon type="trash" className="h-3 w-3" />
                          <span>Delete</span>
                        </button>
                      </div>
                    )}
                  </th>
                ))}
                <th className="px-4 py-3.5 text-center min-w-[95px]">Average</th>
                <th className="px-4 py-3.5 text-center min-w-[120px]">Performance</th>
                <th className="px-4 py-3.5 text-center min-w-[90px]">Action</th>
              </tr>
            </thead>

            <tbody className="divide-y divide-slate-100">
              {filteredStudents.length === 0 ? (
                <tr>
                  <td colSpan={assessmentColumns.length + 5} className="py-14 text-center text-sm text-slate-400 font-medium">
                    No learners found in this section.
                  </td>
                </tr>
              ) : (
                filteredStudents.map((student) => {
                  const weighted = computeWeightedAssessmentMetrics(student.assessments, assessmentColumns);
                  const studentKey = student.userId ? String(student.userId) : student.id;

                  return (
                    <tr
                      key={student.id}
                      onContextMenu={(e) => handleStudentContextMenu(e, student)}
                      className="text-sm text-slate-800 hover:bg-slate-50/70 transition-colors group cursor-context-menu"
                    >
                      <td
                        onContextMenu={(e) => handleStudentContextMenu(e, student)}
                        className="sticky left-0 bg-white group-hover:bg-slate-50/70 px-4 py-3 font-mono font-bold text-xs text-slate-600 z-10 shadow-[2px_0_5px_-2px_rgba(0,0,0,0.05)] cursor-context-menu"
                      >
                        {student.id}
                      </td>

                      <td
                        onContextMenu={(e) => handleStudentContextMenu(e, student)}
                        className="sticky left-28 bg-white group-hover:bg-slate-50/70 px-4 py-3 z-10 shadow-[2px_0_5px_-2px_rgba(0,0,0,0.05)] cursor-context-menu"
                      >
                        <div className="flex items-center justify-between gap-2.5">
                          <button
                            type="button"
                            onClick={() => {
                              setProfileModalStudent(student);
                              setProfileModalTab('overview');
                            }}
                            title="Click or right-click to view student profile"
                            className="flex items-center gap-3 text-left group/name hover:opacity-90 transition cursor-pointer"
                          >
                            <div className="flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-indigo-100 bg-indigo-50 shadow-2xs group-hover/name:ring-2 group-hover/name:ring-indigo-300 transition-all">
                              <UserAvatar seed={student.avatarSeed || student.id} size={32} className="h-full w-full object-cover" />
                            </div>
                            <div>
                              <span className="font-bold text-slate-900 whitespace-nowrap group-hover/name:text-indigo-600 transition block">
                                {student.name}
                              </span>
                            </div>
                          </button>

                          <button
                            type="button"
                            onClick={() => {
                              setProfileModalStudent(student);
                              setProfileModalTab('overview');
                            }}
                            title="View Profile (or right-click)"
                            className="opacity-0 group-hover:opacity-100 transition-opacity p-1 text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 rounded-lg cursor-pointer"
                          >
                            <Icon type="user" className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>

                      {assessmentColumns.map((col) => {
                        const maxScore = col.maxScore ?? 100;
                        const assessment = student.assessments.find((a) => a.id === col.id);
                        const cellKey = `${selectedSection?.id ?? ''}:${studentKey}:${col.id}`;
                        const inputValue =
                          cellKey in scoreInputDrafts
                            ? scoreInputDrafts[cellKey]
                            : assessment?.score !== undefined
                              ? String(assessment.score)
                              : '';
                        const trimmed = inputValue.trim();
                        const numericVal = trimmed === '' ? null : Number(trimmed);
                        const isInvalid =
                          numericVal !== null &&
                          (!Number.isFinite(numericVal) || numericVal < 0 || numericVal > maxScore);
                        const itemPct =
                          !isInvalid && numericVal !== null && maxScore > 0
                            ? Number(((numericVal / maxScore) * 100).toFixed(1))
                            : assessment?.percentage;

                        const inputTone = isInvalid
                          ? 'border-rose-400 bg-rose-50 text-rose-700 focus:border-rose-600 focus:ring-2 focus:ring-rose-100'
                          : trimmed === ''
                            ? 'border-slate-200 bg-slate-50/70 text-slate-700 focus:bg-white focus:border-indigo-600 focus:ring-2 focus:ring-indigo-100'
                            : (itemPct ?? 0) >= 90
                              ? 'border-emerald-200 bg-emerald-50/60 text-emerald-800 focus:bg-white focus:border-indigo-600 focus:ring-2 focus:ring-indigo-100'
                              : (itemPct ?? 0) >= 75
                                ? 'border-blue-200 bg-blue-50/60 text-blue-800 focus:bg-white focus:border-indigo-600 focus:ring-2 focus:ring-indigo-100'
                                : 'border-amber-200 bg-amber-50/60 text-amber-800 focus:bg-white focus:border-indigo-600 focus:ring-2 focus:ring-indigo-100';

                        return (
                          <td key={`${student.id}-assessment-${col.id}`} className="px-3 py-2.5 text-center">
                            <div className="inline-flex flex-col items-center">
                              <input
                                type="number"
                                min={0}
                                max={maxScore}
                                step="any"
                                value={inputValue}
                                onChange={(e) => handleLearnerScoreChange(student, col, e.target.value)}
                                onBlur={() => handleLearnerScoreCommit(student, col)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') {
                                    e.preventDefault();
                                    (e.currentTarget as HTMLInputElement).blur();
                                  }
                                }}
                                placeholder="—"
                                aria-label={`${student.name} - ${col.title} score (Max ${maxScore})`}
                                className={`w-20 rounded-xl border px-2.5 py-1.5 text-center text-xs font-bold outline-none transition ${inputTone}`}
                              />
                              <span className="mt-0.5 text-[10px] font-semibold text-slate-400">
                                {isInvalid
                                  ? `0–${maxScore}`
                                  : itemPct !== undefined && trimmed !== ''
                                    ? `/${maxScore} (${itemPct}%)`
                                    : `/${maxScore}`}
                              </span>
                            </div>
                          </td>
                        );
                      })}

                      <td className="px-4 py-3 text-center font-bold font-mono text-slate-900">
                        {weighted.hasScores ? (
                          <div>
                            <span>{weighted.percentage}%</span>
                            <span className="mt-0.5 block font-sans text-[10px] font-semibold text-slate-400">
                              {weighted.totalEarned}/{weighted.totalMax}
                            </span>
                          </div>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>

                      <td className="px-4 py-3 text-center">
                        {weighted.hasScores ? (
                          <span
                            className={`inline-flex rounded-full px-3 py-1 text-xs font-extrabold ${weighted.status === 'Excellent'
                              ? 'bg-emerald-50 text-emerald-700 border border-emerald-200/60'
                              : weighted.status === 'Good'
                                ? 'bg-blue-50 text-blue-700 border border-blue-200/60'
                                : 'bg-amber-50 text-amber-700 border border-amber-200/60'
                              }`}
                          >
                            {weighted.status}
                          </span>
                        ) : (
                          <span className="text-xs font-bold text-slate-400">—</span>
                        )}
                      </td>

                      <td className="px-4 py-3 text-center">
                        <button
                          type="button"
                          onClick={() =>
                            openModal({
                              kind: 'student',
                              action: 'delete',
                              studentId: student.id,
                              studentUserId: student.userId,
                              currentName: student.name,
                            })
                          }
                          title="Remove student from this section"
                          className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-xl transition cursor-pointer"
                        >
                          <Icon type="trash" className="h-4 w-4" />
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
            {assessmentColumns.length > 0 && (selectedSection?.students?.length ?? 0) > 0 && (
              <tfoot>
                <tr className="border-t-2 border-slate-200 bg-slate-50/90 text-xs font-bold text-slate-700">
                  <td className="sticky left-0 bg-slate-50 px-4 py-3 z-10 shadow-[2px_0_5px_-2px_rgba(0,0,0,0.05)] text-[10px] font-black uppercase tracking-wider text-slate-400">
                    Summary
                  </td>
                  <td className="sticky left-28 bg-slate-50 px-4 py-3 z-10 shadow-[2px_0_5px_-2px_rgba(0,0,0,0.05)] font-extrabold text-slate-700">
                    Activity Average
                  </td>
                  {assessmentColumns.map((col) => {
                    const maxPts = col.maxScore ?? 100;
                    const scoredEntries = (selectedSection?.students ?? [])
                      .map((s) => s.assessments.find((a) => a.id === col.id))
                      .filter(
                        (a): a is AssessmentCell =>
                          a !== undefined &&
                          a.score !== undefined &&
                          a.score !== null &&
                          Number.isFinite(Number(a.score))
                      );
                    const totalEarned = scoredEntries.reduce((acc, a) => acc + Number(a.score), 0);
                    const avgPct =
                      scoredEntries.length > 0 && maxPts > 0
                        ? Number(((totalEarned / (scoredEntries.length * maxPts)) * 100).toFixed(1))
                        : null;
                    const avgPts =
                      scoredEntries.length > 0
                        ? Number((totalEarned / scoredEntries.length).toFixed(1))
                        : null;

                    return (
                      <td key={`avg-${col.id}`} className="px-3 py-3 text-center">
                        {avgPct !== null ? (
                          <div>
                            <span className="font-mono font-extrabold text-indigo-700">
                              {avgPct}%
                            </span>
                            <span className="block text-[10px] font-semibold text-slate-400">
                              {avgPts}/{maxPts} ({scoredEntries.length} graded)
                            </span>
                          </div>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                    );
                  })}
                  <td className="px-4 py-3 text-center font-mono font-extrabold text-indigo-700">
                    {classGradeAverage > 0 ? `${classGradeAverage}%` : '—'}
                  </td>
                  <td className="px-4 py-3 text-center text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    Section Avg
                  </td>
                  <td className="px-4 py-3" />
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </div>
    </>
  );

  return (
    <div className="min-h-screen bg-[#F8FAFC] p-4 sm:p-6 lg:p-8 font-sans text-slate-900">
      <div className="mx-auto max-w-7xl space-y-6">
        {/* Top Back Navigation & Breadcrumb */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
          <Link
            href="/classes"
            className="inline-flex items-center gap-2 rounded-2xl bg-white px-4 py-2 text-xs sm:text-sm font-bold text-slate-700 shadow-2xs border border-slate-200 hover:bg-slate-50 hover:text-indigo-600 transition cursor-pointer"
          >
            <Icon type="arrow-left" className="h-4 w-4" />
            <span>Classes &amp; Sections</span>
          </Link>

          {selectedClass && (
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold text-indigo-700 bg-indigo-50 border border-indigo-100 px-3.5 py-1.5 rounded-xl">
                {selectedClass.name} • {selectedSection?.name || 'Main Section'}
              </span>
            </div>
          )}
        </div>

        {/* Master Gradebook Header Banner */}
        <header className="rounded-3xl border border-slate-200/80 bg-white p-6 sm:p-7 shadow-xs relative overflow-hidden">
          <div className="flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between relative z-10">
            <div>
              <div className="flex items-center gap-2 mb-1.5">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-indigo-50 border border-indigo-200/60 px-3 py-0.5 text-[11px] font-black uppercase tracking-wider text-indigo-700">
                  <span className="h-1.5 w-1.5 rounded-full bg-indigo-600" />
                  Official Gradebook &amp; Class Record
                </span>
              </div>
              <h1 className="text-3xl sm:text-4xl font-black text-slate-900 tracking-tight">
                {selectedClass ? `${selectedClass.name} - ${selectedSection?.name}` : 'Class Record'}
              </h1>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                suppressHydrationWarning
                onClick={() => openModal({ kind: 'student', action: 'add' })}
                disabled={!selectedSection}
                className="inline-flex items-center gap-2 rounded-2xl bg-indigo-600 hover:bg-indigo-700 active:bg-indigo-800 px-4 py-2.5 text-xs sm:text-sm font-bold text-white shadow-sm shadow-indigo-600/20 transition cursor-pointer disabled:opacity-50"
              >
                <Icon type="plus" className="h-4 w-4" />
                <span>Enroll Student</span>
              </button>

              <button
                type="button"
                suppressHydrationWarning
                onClick={() => setShowExportModal(true)}
                disabled={!selectedClass || !selectedSection}
                className="inline-flex items-center gap-2 rounded-2xl border border-slate-200 bg-white px-4 py-2.5 text-xs sm:text-sm font-bold text-slate-700 shadow-2xs hover:bg-slate-50 hover:border-indigo-300 hover:text-indigo-600 transition cursor-pointer disabled:opacity-50"
              >
                <Icon type="download" className="h-4 w-4 text-indigo-600" />
                <span>Export &amp; Reports</span>
              </button>
            </div>
          </div>

          {/* Quick Class Stats KPI Banner */}
          <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4 pt-5 border-t border-slate-100">
            <div className="p-3 rounded-2xl bg-slate-50 border border-slate-100">
              <p className="text-[10px] font-black uppercase tracking-wider text-slate-400">Enrolled Learners</p>
              <p className="text-xl sm:text-2xl font-black text-slate-900 mt-0.5">
                {selectedSection?.students?.length ?? 0}
              </p>
            </div>

            <div className="p-3 rounded-2xl bg-slate-50 border border-slate-100">
              <p className="text-[10px] font-black uppercase tracking-wider text-slate-400">Class Attendance</p>
              <p className="text-xl sm:text-2xl font-black text-emerald-600 mt-0.5">
                {classAttendanceAverage}%
              </p>
            </div>

            <div className="p-3 rounded-2xl bg-slate-50 border border-slate-100">
              <p className="text-[10px] font-black uppercase tracking-wider text-slate-400">Grade Average</p>
              <p className="text-xl sm:text-2xl font-black text-indigo-600 mt-0.5">
                {classGradeAverage}%
              </p>
            </div>

            <div className="p-3 rounded-2xl bg-slate-50 border border-slate-100">
              <p className="text-[10px] font-black uppercase tracking-wider text-slate-400">Recorded Items</p>
              <p className="text-xl sm:text-2xl font-black text-slate-900 mt-0.5">
                {assessmentColumns.length} Activities
              </p>
            </div>
          </div>
        </header>

        {/* Top Class & Section Toolbar */}
        <div className="flex flex-col gap-4 rounded-3xl border border-slate-200 bg-white p-4 shadow-xs lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap items-center gap-3">
            {/* Class Dropdown */}
            <div className="flex items-center gap-2">
              <span className="text-xs font-black uppercase tracking-wider text-slate-400">Class:</span>
              <select
                suppressHydrationWarning
                value={selectedClassName}
                onChange={(e) => {
                  const nextClassName = e.target.value;
                  setSelectedClassName(nextClassName);
                  const group = classGroups.find((g) => g.name === nextClassName);
                  if (group && group.sections[0]) {
                    setSelectedSectionId(group.sections[0].id);
                  }
                }}
                className="rounded-2xl border border-slate-200 bg-slate-50/80 px-3.5 py-2 text-xs sm:text-sm font-bold text-slate-800 outline-none focus:border-indigo-600 shadow-2xs cursor-pointer"
              >
                {classGroups.map((g) => (
                  <option key={g.name} value={g.name}>
                    {g.name} ({g.totalCount} learners)
                  </option>
                ))}
              </select>
            </div>

            {/* Section Dropdown */}
            {selectedClass && selectedClass.sections.length > 0 && (
              <div className="flex items-center gap-2">
                <span className="text-xs font-black uppercase tracking-wider text-slate-400">Section:</span>
                <select
                  suppressHydrationWarning
                  value={selectedSectionId}
                  onChange={(e) => setSelectedSectionId(e.target.value)}
                  className="rounded-2xl border border-slate-200 bg-slate-50/80 px-3.5 py-2 text-xs sm:text-sm font-bold text-slate-800 outline-none focus:border-indigo-600 shadow-2xs cursor-pointer"
                >
                  {selectedClass.sections.map((sec) => (
                    <option key={sec.id} value={sec.id}>
                      {sec.name} ({sec.count} learners)
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          {/* View Toggle Tabs */}
          <div className="flex gap-1.5 rounded-2xl bg-slate-100 p-1.5 border border-slate-200">
            {(['Attendance', 'Assessments'] as ViewMode[]).map((mode) => (
              <button
                key={mode}
                type="button"
                suppressHydrationWarning
                onClick={() => setActiveView(mode)}
                className={`rounded-xl px-4 py-1.5 text-xs sm:text-sm font-bold transition cursor-pointer ${activeView === mode
                  ? 'bg-white text-indigo-600 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
                  }`}
              >
                {mode === 'Attendance' ? 'Attendance Sheet' : 'Assessment Grades'}
              </button>
            ))}
          </div>
        </div>

        {/* Main Spreadsheets Section */}
        <section className="space-y-4">
          {activeView === 'Attendance' && renderAttendanceView()}
          {activeView === 'Assessments' && renderAssessmentsView()}
        </section>

        {/* Add Activity Dialog Modal */}
        {showAddActivityModal && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4 animate-in fade-in duration-150"
            role="dialog"
            aria-modal="true"
            aria-labelledby="add-activity-dialog-title"
            onClick={handleCloseAddActivityModal}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                e.stopPropagation();
                handleCloseAddActivityModal();
              }
            }}
          >
            <form
              onSubmit={handleAddActivitySubmit}
              onClick={(e) => e.stopPropagation()}
              noValidate
              className="w-full max-w-md rounded-3xl bg-white p-6 sm:p-7 shadow-2xl border border-slate-100"
            >
              <div className="flex items-center justify-between border-b border-slate-100 pb-4">
                <div>
                  <h3 id="add-activity-dialog-title" className="text-lg font-black text-slate-900">
                    Add Activity
                  </h3>
                  <p className="text-xs text-slate-500 font-medium mt-0.5">
                    Record points from an actual classroom activity in Gradebook only (does not create an online student activity).
                  </p>
                </div>
                <button
                  type="button"
                  disabled={isSavingActivity}
                  onClick={handleCloseAddActivityModal}
                  aria-label="Close dialog"
                  className="rounded-xl p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer disabled:opacity-50"
                >
                  <Icon type="x" className="h-4 w-4" />
                </button>
              </div>

              <div className="py-5 space-y-4">
                {addActivityError && (
                  <div className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-bold text-rose-700">
                    {addActivityError}
                  </div>
                )}

                <div>
                  <label
                    htmlFor="activity-name-input"
                    className="block text-xs font-black uppercase tracking-wider text-slate-700 mb-1.5"
                  >
                    Activity name <span className="text-rose-500">*</span>
                  </label>
                  <input
                    id="activity-name-input"
                    type="text"
                    required
                    autoFocus
                    disabled={isSavingActivity}
                    value={newActivityName}
                    onChange={(e) => {
                      setNewActivityName(e.target.value);
                      if (addActivityError) setAddActivityError(null);
                    }}
                    placeholder="e.g. Quiz 1, Seatwork 1..."
                    className="w-full rounded-2xl border border-slate-200 bg-slate-50/80 p-3 text-sm font-medium text-slate-900 outline-none focus:bg-white focus:border-indigo-600 focus:ring-2 focus:ring-indigo-100 transition disabled:opacity-60"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label
                      htmlFor="activity-max-points-input"
                      className="block text-xs font-black uppercase tracking-wider text-slate-700 mb-1.5"
                    >
                      Max points <span className="text-rose-500">*</span>
                    </label>
                    <input
                      id="activity-max-points-input"
                      type="number"
                      min={1}
                      step="any"
                      required
                      disabled={isSavingActivity}
                      value={newActivityMaxPoints}
                      onChange={(e) => {
                        setNewActivityMaxPoints(e.target.value);
                        if (addActivityError) setAddActivityError(null);
                      }}
                      placeholder="e.g. 100"
                      className="w-full rounded-2xl border border-slate-200 bg-slate-50/80 p-3 text-sm font-bold text-slate-900 outline-none focus:bg-white focus:border-indigo-600 focus:ring-2 focus:ring-indigo-100 transition disabled:opacity-60"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="activity-type-select"
                      className="block text-xs font-black uppercase tracking-wider text-slate-700 mb-1.5"
                    >
                      Type
                    </label>
                    <select
                      id="activity-type-select"
                      disabled={isSavingActivity}
                      value={newActivityType}
                      onChange={(e) => setNewActivityType(e.target.value as ActivityCategory)}
                      className="w-full rounded-2xl border border-slate-200 bg-white p-3 text-sm font-bold text-slate-800 outline-none focus:border-indigo-600 focus:ring-2 focus:ring-indigo-100 cursor-pointer transition disabled:opacity-60"
                    >
                      <option value="Quiz">Quiz</option>
                      <option value="Seatwork">Seatwork</option>
                      <option value="Exam">Exam</option>
                    </select>
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2.5 border-t border-slate-100 pt-4">
                <button
                  type="button"
                  disabled={isSavingActivity}
                  onClick={handleCloseAddActivityModal}
                  className="rounded-2xl border border-slate-200 px-5 py-2.5 text-xs sm:text-sm font-bold text-slate-600 hover:bg-slate-50 transition cursor-pointer disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSavingActivity}
                  className="inline-flex items-center gap-1.5 rounded-2xl bg-indigo-600 hover:bg-indigo-700 active:bg-indigo-800 px-5 py-2.5 text-xs sm:text-sm font-bold text-white shadow-sm shadow-indigo-600/20 transition cursor-pointer disabled:opacity-60"
                >
                  <Icon type="check" className="h-4 w-4" />
                  <span>{isSavingActivity ? 'Saving...' : 'Save'}</span>
                </button>
              </div>
            </form>
          </div>
        )}

        {/* Delete Assessment Column Confirmation Modal */}
        {deleteColumnTarget && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4 animate-in fade-in duration-150"
            role="dialog"
            aria-modal="true"
            aria-labelledby="delete-column-dialog-title"
            onClick={() => {
              if (!isDeletingColumn) {
                setDeleteColumnTarget(null);
                setDeleteColumnError(null);
              }
            }}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md rounded-3xl bg-white p-6 sm:p-7 shadow-2xl border border-slate-100"
            >
              <div className="flex items-center justify-between border-b border-slate-100 pb-4">
                <div className="flex items-center gap-2.5">
                  <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-rose-50 text-rose-600">
                    <Icon type="trash" className="h-4 w-4" />
                  </div>
                  <h3 id="delete-column-dialog-title" className="text-lg font-black text-slate-900">
                    Delete Activity Column
                  </h3>
                </div>
                <button
                  type="button"
                  disabled={isDeletingColumn}
                  onClick={() => {
                    setDeleteColumnTarget(null);
                    setDeleteColumnError(null);
                  }}
                  className="rounded-xl p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer disabled:opacity-50"
                >
                  <Icon type="x" className="h-4 w-4" />
                </button>
              </div>

              <div className="py-5 space-y-3">
                {deleteColumnError && (
                  <div className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-bold text-rose-700">
                    {deleteColumnError}
                  </div>
                )}

                <p className="text-sm text-slate-600 leading-relaxed">
                  Are you sure you want to delete{' '}
                  <strong className="text-slate-900">{deleteColumnTarget.title}</strong> (Max:{' '}
                  {deleteColumnTarget.maxScore ?? 100} pts) from{' '}
                  <span className="font-bold text-indigo-600">{selectedSection?.name}</span>?
                </p>
                <p className="rounded-2xl border border-amber-200 bg-amber-50/70 px-3.5 py-2.5 text-xs font-semibold text-amber-900">
                  All recorded learner scores in this column will be permanently removed, and learner averages and summary cards will be recalculated automatically.
                </p>
              </div>

              <div className="flex items-center justify-end gap-2.5 border-t border-slate-100 pt-4">
                <button
                  type="button"
                  disabled={isDeletingColumn}
                  onClick={() => {
                    setDeleteColumnTarget(null);
                    setDeleteColumnError(null);
                  }}
                  className="rounded-2xl border border-slate-200 px-5 py-2.5 text-xs sm:text-sm font-bold text-slate-600 hover:bg-slate-50 transition cursor-pointer disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={isDeletingColumn}
                  onClick={handleConfirmDeleteColumn}
                  className="inline-flex items-center gap-1.5 rounded-2xl bg-rose-600 hover:bg-rose-700 active:bg-rose-800 px-5 py-2.5 text-xs sm:text-sm font-bold text-white shadow-sm shadow-rose-600/20 transition cursor-pointer disabled:opacity-60"
                >
                  <Icon type="trash" className="h-4 w-4" />
                  <span>{isDeletingColumn ? 'Deleting...' : 'Delete Column'}</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Export Dialog Modal */}
        {showExportModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4 animate-in fade-in duration-150">
            <div className="w-full max-w-lg rounded-3xl bg-white p-6 sm:p-7 shadow-2xl border border-slate-100">
              <div className="flex items-center justify-between border-b border-slate-100 pb-4">
                <div className="flex items-center gap-2.5">
                  <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
                    <Icon type="download" className="h-5 w-5" />
                  </div>
                  <div>
                    <h3 className="text-lg font-black text-slate-900">Export Class Record &amp; Reports</h3>
                    <p className="text-xs text-slate-400 font-medium">Download official reports in Excel CSV or print official report sheets</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setShowExportModal(false)}
                  className="rounded-xl p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                >
                  <Icon type="x" className="h-4 w-4" />
                </button>
              </div>

              <div className="py-6 space-y-3">
                {/* Option 1: Master Combined */}
                <button
                  type="button"
                  onClick={handleExportMasterCsv}
                  className="flex w-full items-start gap-4 rounded-2xl border border-slate-200 bg-white p-4 text-left transition hover:border-indigo-400 hover:bg-indigo-50/30 cursor-pointer group"
                >
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600 group-hover:bg-indigo-600 group-hover:text-white transition">
                    <Icon type="file-text" className="h-5 w-5" />
                  </div>
                  <div>
                    <h4 className="text-sm font-extrabold text-slate-900 group-hover:text-indigo-600">
                      Master Class Record (Full Combined Sheet)
                    </h4>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Export complete roster with both attendance metrics and all assessment scores in spreadsheet format (.csv).
                    </p>
                  </div>
                </button>

                {/* Option 2: Attendance Only */}
                <button
                  type="button"
                  onClick={handleExportAttendanceCsv}
                  className="flex w-full items-start gap-4 rounded-2xl border border-slate-200 bg-white p-4 text-left transition hover:border-emerald-400 hover:bg-emerald-50/30 cursor-pointer group"
                >
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600 group-hover:bg-emerald-600 group-hover:text-white transition">
                    <Icon type="calendar" className="h-5 w-5" />
                  </div>
                  <div>
                    <h4 className="text-sm font-extrabold text-slate-900 group-hover:text-emerald-600">
                      Attendance Log Sheet
                    </h4>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Detailed day-by-day attendance records for the selected date range ({formatDateRange(startDate, endDate)}).
                    </p>
                  </div>
                </button>

                {/* Option 3: Assessments Only */}
                <button
                  type="button"
                  onClick={handleExportAssessmentsCsv}
                  className="flex w-full items-start gap-4 rounded-2xl border border-slate-200 bg-white p-4 text-left transition hover:border-violet-400 hover:bg-violet-50/30 cursor-pointer group"
                >
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-violet-50 text-violet-600 group-hover:bg-violet-600 group-hover:text-white transition">
                    <Icon type="table" className="h-5 w-5" />
                  </div>
                  <div>
                    <h4 className="text-sm font-extrabold text-slate-900 group-hover:text-violet-600">
                      Assessment &amp; Activity Grades
                    </h4>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Itemized scores, percentages, and final grade equivalent breakdown for all activities.
                    </p>
                  </div>
                </button>

                {/* Option 4: Formatted Print Sheet */}
                <button
                  type="button"
                  onClick={handlePrintReport}
                  className="flex w-full items-start gap-4 rounded-2xl border border-indigo-200 bg-indigo-50/50 p-4 text-left transition hover:bg-indigo-100/60 cursor-pointer group"
                >
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-indigo-600 text-white transition">
                    <Icon type="printer" className="h-5 w-5" />
                  </div>
                  <div>
                    <h4 className="text-sm font-extrabold text-indigo-950">
                      Print Official School Grade Sheet (PDF / Print)
                    </h4>
                    <p className="text-xs text-indigo-800/80 mt-0.5">
                      Generate official landscape PDF report with institutional header, signature blocks, and verification stamp.
                    </p>
                  </div>
                </button>
              </div>

              <div className="flex justify-end border-t border-slate-100 pt-4">
                <button
                  type="button"
                  onClick={() => setShowExportModal(false)}
                  className="rounded-2xl border border-slate-200 px-5 py-2.5 text-xs sm:text-sm font-bold text-slate-600 hover:bg-slate-50 transition cursor-pointer"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Student Enrollment / Delete Modal */}
        {modal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4 animate-in fade-in duration-150">
            <form onSubmit={handleModalSubmit} className="w-full max-w-md rounded-3xl bg-white p-6 sm:p-7 shadow-2xl border border-slate-100">
              <div className="flex items-center justify-between border-b border-slate-100 pb-4">
                <h3 className="text-lg font-black text-slate-900">
                  {modal.action === 'delete' ? 'Remove Student' : 'Enroll Student to Section'}
                </h3>
                <button
                  type="button"
                  onClick={() => setModal(null)}
                  className="rounded-xl p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                >
                  <Icon type="x" className="h-4 w-4" />
                </button>
              </div>

              <div className="py-5 space-y-4">
                {modal.action === 'delete' ? (
                  <p className="text-sm text-slate-600 leading-relaxed">
                    Are you sure you want to remove{' '}
                    <strong className="text-slate-900">{modal.currentName || 'this student'}</strong> from{' '}
                    <span className="font-bold text-indigo-600">{selectedSection?.name}</span>?
                  </p>
                ) : (
                  <div className="space-y-4">
                    <div>
                      <label className="block text-xs font-black uppercase tracking-wider text-slate-700 mb-1.5">
                        Filter Available Learners
                      </label>
                      <input
                        type="text"
                        value={modalName}
                        onChange={(e) => setModalName(e.target.value)}
                        placeholder="Search by student name..."
                        className="w-full rounded-2xl border border-slate-200 bg-slate-50/80 p-3 text-sm text-slate-900 outline-none focus:bg-white focus:border-indigo-600 transition"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-black uppercase tracking-wider text-slate-700 mb-1.5">
                        Select Student from Directory
                      </label>
                      {availableStudents.length === 0 ? (
                        <p className="rounded-2xl border border-dashed border-slate-200 bg-slate-50 p-4 text-center text-xs text-slate-500 font-medium">
                          No available unenrolled students found.
                        </p>
                      ) : (
                        <select
                          value={modalStudentId}
                          onChange={(e) => setModalStudentId(e.target.value)}
                          className="w-full rounded-2xl border border-slate-200 bg-white p-3 text-sm text-slate-800 outline-none focus:border-indigo-600 cursor-pointer"
                          required
                        >
                          <option value="" disabled>Choose student to enroll...</option>
                          {availableStudents.map((st) => (
                            <option key={st.id} value={st.id}>
                              {st.name} ({st.id})
                            </option>
                          ))}
                        </select>
                      )}
                    </div>
                  </div>
                )}
              </div>

              <div className="flex items-center justify-end gap-2.5 border-t border-slate-100 pt-4">
                <button
                  type="button"
                  onClick={() => setModal(null)}
                  className="rounded-2xl border border-slate-200 px-5 py-2.5 text-xs sm:text-sm font-bold text-slate-600 hover:bg-slate-50 transition cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className={`rounded-2xl px-5 py-2.5 text-xs sm:text-sm font-bold text-white transition shadow-sm cursor-pointer ${modal.action === 'delete'
                    ? 'bg-rose-600 hover:bg-rose-700 shadow-rose-600/20'
                    : 'bg-indigo-600 hover:bg-indigo-700 shadow-indigo-600/20'
                    }`}
                >
                  {modal.action === 'delete' ? 'Confirm Removal' : 'Enroll Student'}
                </button>
              </div>
            </form>
          </div>
        )}
        {/* Right-Click Floating Context Menu */}
        {contextMenu && (
          <div
            style={{ top: `${contextMenu.y}px`, left: `${contextMenu.x}px` }}
            className="fixed z-50 w-60 rounded-2xl border border-slate-200/90 bg-white/95 backdrop-blur-md p-1.5 shadow-2xl animate-in fade-in zoom-in-95 duration-100 text-slate-800"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Student Preview Header */}
            <div className="flex items-center gap-2.5 px-3 py-2 border-b border-slate-100 mb-1">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-full border border-indigo-200 bg-indigo-50">
                <UserAvatar seed={contextMenu.student.avatarSeed || contextMenu.student.id} size={32} className="h-full w-full object-cover" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-xs font-bold text-slate-900 truncate">{contextMenu.student.name}</p>
                <p className="text-[10px] text-slate-400 font-mono truncate">ID: {contextMenu.student.id}</p>
              </div>
            </div>

            {/* Primary Action: View Profile */}
            <button
              type="button"
              onClick={() => {
                setProfileModalStudent(contextMenu.student);
                setProfileModalTab('overview');
                setContextMenu(null);
              }}
              className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-xs font-extrabold text-indigo-700 bg-indigo-50/70 hover:bg-indigo-100 transition cursor-pointer"
            >
              <span className="flex items-center gap-2">
                <Icon type="user" className="h-4 w-4 text-indigo-600" />
                <span>View Profile</span>
              </span>
              <span className="text-[10px] bg-indigo-200/60 text-indigo-800 px-1.5 py-0.5 rounded-md font-bold">Modal</span>
            </button>

            {/* Secondary: Copy ID */}
            <button
              type="button"
              onClick={() => {
                navigator.clipboard?.writeText(contextMenu.student.id);
                setContextMenu(null);
              }}
              className="flex w-full items-center gap-2 rounded-xl px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 transition cursor-pointer mt-0.5"
            >
              <svg className="w-3.5 h-3.5 text-slate-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <rect x="9" y="9" width="13" height="13" rx="2" ry="2" />
                <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
              </svg>
              <span>Copy Student ID</span>
            </button>

            {/* Tertiary: Copy Email */}
            {contextMenu.student.email && (
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard?.writeText(contextMenu.student.email!);
                  setContextMenu(null);
                }}
                className="flex w-full items-center gap-2 rounded-xl px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 transition cursor-pointer"
              >
                <svg className="w-3.5 h-3.5 text-slate-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z" />
                  <polyline points="22,6 12,13 2,6" />
                </svg>
                <span>Copy Email</span>
              </button>
            )}
          </div>
        )}

        {/* Student Profile Pop-Up Modal (Student Profile View) */}
        {profileModalStudent && (() => {
          const student = profileModalStudent;
          const profileData = studentProfileDetails || {
            name: student.name || '',
            email: student.email || '',
            studentNumber: student.studentNumber || student.id || '',
            guardianName: student.guardianName || '',
            guardianContact: student.guardianContact || '',
            birthDate: student.birthDate || '',
            avatarSeed: student.avatarSeed || student.id || 'Student',
          };
          const effectiveAvatarSeed =
            profileData.avatarSeed ||
            profileData.studentNumber ||
            student.id ||
            profileData.name ||
            'Oliver';

          const unlockedBadges = studentBadges.filter((b) => b.unlocked);
          const lockedBadges = studentBadges.filter((b) => !b.unlocked);
          const sortedUnlocked = [...unlockedBadges].sort((a, b) => {
            const tA = a.earnedAt ? new Date(a.earnedAt).getTime() : 0;
            const tB = b.earnedAt ? new Date(b.earnedAt).getTime() : 0;
            return tB - tA || a.id - b.id;
          });
          // Display 4 recent badges (unlocked first, then up-next locked if fewer than 4 unlocked)
          const recentFourBadges = [
            ...sortedUnlocked,
            ...lockedBadges.sort((a, b) => b.progressPercent - a.progressPercent || a.id - b.id),
          ].slice(0, 4);
          const recentFourIds = new Set(recentFourBadges.map((b) => b.id));
          const remainingBadges = studentBadges.filter((b) => !recentFourIds.has(b.id));

          const filteredAllBadges =
            badgeFilter === 'unlocked'
              ? unlockedBadges
              : badgeFilter === 'locked'
                ? lockedBadges
                : remainingBadges;

          const getRarityStyles = (rarity: BadgeItem['rarity']) => {
            switch (rarity) {
              case 'Legendary':
                return 'bg-amber-100 text-amber-900 border-amber-300';
              case 'Epic':
                return 'bg-purple-100 text-purple-800 border-purple-300';
              case 'Rare':
                return 'bg-sky-100 text-sky-800 border-sky-300';
              case 'Uncommon':
                return 'bg-emerald-100 text-emerald-800 border-emerald-300';
              default:
                return 'bg-slate-100 text-slate-700 border-slate-200';
            }
          };

          return (
            <div
              className="fixed inset-0 z-50 flex items-start justify-center bg-slate-900/60 backdrop-blur-xs p-3 sm:p-6 overflow-y-auto animate-in fade-in duration-150"
              onClick={() => setProfileModalStudent(null)}
            >
              <div
                className="w-full max-w-5xl rounded-[24px] bg-[#edf2f0] p-4 sm:p-7 shadow-2xl border border-slate-200/90 my-4 space-y-6 animate-in zoom-in-95 duration-150 text-slate-800"
                onClick={(e) => e.stopPropagation()}
              >
                {/* ==================== 1. IDENTITY BANNER (Full-Width Card) ==================== */}
                <section className="overflow-hidden rounded-[20px] border border-slate-200/90 bg-white shadow-sm">
                  {/* Teal Banner Strip with Subtle Diamond Pattern */}
                  <div
                    className="h-32 sm:h-44 w-full relative"
                    style={{
                      backgroundColor: '#0f6b5a',
                      backgroundImage: `
                        linear-gradient(135deg, rgba(255, 255, 255, 0.08) 25%, transparent 25%),
                        linear-gradient(225deg, rgba(255, 255, 255, 0.08) 25%, transparent 25%),
                        linear-gradient(45deg, rgba(255, 255, 255, 0.08) 25%, transparent 25%),
                        linear-gradient(315deg, rgba(255, 255, 255, 0.08) 25%, transparent 25%)
                      `,
                      backgroundPosition: '24px 0, 24px 0, 0 0, 0 0',
                      backgroundSize: '48px 48px',
                      backgroundRepeat: 'repeat',
                    }}
                  >
                    {/* Close Button inside top-left or top-right */}
                    <button
                      type="button"
                      onClick={() => setProfileModalStudent(null)}
                      className="absolute top-4 right-4 sm:top-6 sm:right-6 h-10 w-10 rounded-full bg-black/30 hover:bg-black/45 backdrop-blur-md border border-white/20 text-white flex items-center justify-center transition cursor-pointer z-10"
                      title="Close profile"
                    >
                      <Icon type="x" className="h-5 w-5" />
                    </button>

                    {/* Top-Right Level & Total EXP Pill inside Banner */}
                    <div className="absolute top-4 right-16 sm:top-6 sm:right-20 flex items-center gap-2.5 rounded-2xl bg-black/30 backdrop-blur-md border border-white/20 px-4 py-2 text-white shadow-lg">
                      <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-400 text-slate-950 font-black text-sm shadow-xs">
                        Lv.{studentExpSummary.level}
                      </div>
                      <div>
                        <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-200 leading-none">
                          {studentExpSummary.levelTitle}
                        </p>
                        <p className="text-sm sm:text-base font-extrabold text-white leading-tight mt-0.5">
                          {studentExpSummary.totalExp.toLocaleString()}{' '}
                          <span className="text-xs font-bold text-amber-300">EXP</span>
                        </p>
                      </div>
                    </div>
                  </div>

                  {/* Banner Lower Area: Overlapping Avatar + Student Name & Grade */}
                  <div className="relative px-6 sm:px-10 pb-7 pt-4 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
                    {/* Circular Avatar overlapping banner line */}
                    <div className="relative -mt-16 sm:-mt-24 mb-2 sm:mb-0 shrink-0 self-start">
                      <div className="relative flex h-28 w-28 sm:h-36 sm:w-36 items-center justify-center rounded-full border-4 border-white bg-slate-100 shadow-md overflow-hidden">
                        <UserAvatar
                          seed={effectiveAvatarSeed}
                          size={144}
                          className="h-full w-full object-cover"
                        />
                      </div>
                    </div>

                    {/* Student Full Name and Grade */}
                    <div className="sm:ml-6 flex-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2.5">
                        <h1 className="text-2xl sm:text-3xl lg:text-4xl font-extrabold text-slate-900 tracking-tight truncate">
                          {profileData.name}
                        </h1>
                        <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 border border-amber-200 px-3 py-1 text-xs font-extrabold text-amber-800 shadow-2xs">
                          ⚡ Level {studentExpSummary.level} · {studentExpSummary.levelTitle}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-2 mt-1">
                        <span className="text-xs sm:text-sm font-semibold text-slate-600">
                          {selectedClass ? `${selectedClass.name} · ${selectedSection?.name} · Active student` : 'Active student'}
                        </span>
                        <span
                          className="inline-block h-2 w-2 rounded-full bg-emerald-500 shadow-xs"
                          title="Active Account"
                        />
                        <span className="text-slate-300">•</span>
                        <span className="text-xs font-bold text-[#0f6b5a]">
                          {studentExpSummary.unlockedCount} / {studentExpSummary.totalBadgesCount || 27} Badges Unlocked
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Student EXP & Level Progress Strip */}
                  <div className="border-t border-slate-100 bg-slate-50/70 px-6 sm:px-10 py-5">
                    <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                      <div className="flex-1 space-y-2">
                        <div className="flex items-center justify-between text-xs sm:text-sm">
                          <span className="font-bold text-slate-800 flex items-center gap-1.5">
                            <Icon type="sparkles" className="w-4 h-4 text-amber-500" />
                            <span>
                              Level {studentExpSummary.level} Progress ({studentExpSummary.levelTitle})
                            </span>
                          </span>
                          <span className="font-extrabold text-[#0f6b5a]">
                            {studentExpSummary.currentLevelExp} / {studentExpSummary.nextLevelExp} EXP{' '}
                            <span className="text-slate-400 font-semibold text-xs">
                              ({studentExpSummary.expToNextLevel} EXP to Level {studentExpSummary.level + 1})
                            </span>
                          </span>
                        </div>
                        <div className="h-3 w-full overflow-hidden rounded-full bg-slate-200/90 p-0.5 shadow-inner">
                          <div
                            className="h-full rounded-full bg-linear-to-r from-[#0f6b5a] via-emerald-500 to-amber-400 transition-all duration-500"
                            style={{ width: `${Math.max(4, studentExpSummary.levelProgressPercent)}%` }}
                          />
                        </div>
                      </div>

                      {/* EXP Source Breakdown Pills */}
                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <div className="rounded-xl bg-white border border-slate-200/90 px-3 py-2 text-xs shadow-2xs">
                          <span className="text-slate-400 font-semibold block text-[10px] uppercase">Badge EXP</span>
                          <span className="font-extrabold text-amber-600">+{studentExpSummary.badgeExp} EXP</span>
                        </div>
                        <div className="rounded-xl bg-white border border-slate-200/90 px-3 py-2 text-xs shadow-2xs">
                          <span className="text-slate-400 font-semibold block text-[10px] uppercase">Lessons (+20/ea)</span>
                          <span className="font-extrabold text-emerald-700">+{studentExpSummary.lessonExp} EXP</span>
                        </div>
                        <div className="rounded-xl bg-white border border-slate-200/90 px-3 py-2 text-xs shadow-2xs">
                          <span className="text-slate-400 font-semibold block text-[10px] uppercase">Assessments</span>
                          <span className="font-extrabold text-indigo-600">+{studentExpSummary.assessmentExp} EXP</span>
                        </div>
                        <div className="rounded-xl bg-white border border-slate-200/90 px-3 py-2 text-xs shadow-2xs">
                          <span className="text-slate-400 font-semibold block text-[10px] uppercase">Participation</span>
                          <span className="font-extrabold text-rose-600">+{studentExpSummary.attendanceExp} EXP</span>
                        </div>
                      </div>
                    </div>
                  </div>
                </section>

                {/* ==================== 2. RECENT BADGES & ACHIEVEMENTS GALLERY ==================== */}
                <section className="rounded-[20px] border border-slate-200/90 bg-white p-6 sm:p-8 shadow-sm">
                  {/* Header Row */}
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-5 border-b border-slate-100">
                    <div>
                      <div className="flex items-center gap-2.5">
                        <h2 className="text-lg sm:text-xl font-bold text-slate-900 tracking-tight">
                          Recent badges &amp; EXP milestones
                        </h2>
                        <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 border border-amber-200 px-2.5 py-0.5 text-xs font-extrabold text-amber-700">
                          ⚡ +{studentExpSummary.badgeExp} / {studentExpSummary.maxPossibleBadgeExp} Badge EXP
                        </span>
                      </div>
                      <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
                        Read lessons, ace assessments, and attend class to unlock all {studentBadges.length || 27} badges and earn EXP!
                      </p>
                    </div>

                    <span className="inline-flex items-center self-start sm:self-auto px-3.5 py-1.5 rounded-full text-xs font-bold text-[#0f6b5a] bg-emerald-50 border border-emerald-200">
                      Unlocked {unlockedBadges.length} of {studentBadges.length || 27}
                    </span>
                  </div>

                  {/* 4 Recent Badges Row */}
                  {recentFourBadges.length > 0 ? (
                    <div className="py-4">
                      <div className="mb-2.5 flex items-center justify-between">
                        <span className="text-xs font-extrabold uppercase tracking-wider text-emerald-700">
                          ✨ Recent Badges (Showing 4 of {studentBadges.length || 27})
                        </span>
                      </div>
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                        {recentFourBadges.map((badge) => (
                          <div
                            key={badge.id}
                            className={`group relative flex flex-col justify-between items-center text-center rounded-xl border p-3 transition-all ${badge.unlocked
                              ? 'border-emerald-200/90 bg-linear-to-b from-emerald-50/50 via-white to-amber-50/30 shadow-2xs hover:shadow-sm'
                              : 'border-slate-200 bg-slate-50/60'
                              }`}
                          >
                            <div className="flex w-full items-center justify-between gap-1 mb-1">
                              <span
                                className={`rounded-full border px-2 py-0.5 text-[9px] font-extrabold uppercase ${getRarityStyles(
                                  badge.rarity
                                )}`}
                              >
                                {badge.rarity}
                              </span>
                              <span
                                className={`rounded-full px-2 py-0.5 text-[10px] font-black ${badge.unlocked
                                  ? 'bg-amber-400/20 border border-amber-400/50 text-amber-800'
                                  : 'bg-slate-200/80 text-slate-600'
                                  }`}
                              >
                                +{badge.exp} EXP
                              </span>
                            </div>

                            <div className="relative my-1 flex h-14 w-14 sm:h-16 sm:w-16 items-center justify-center">
                              <img
                                src={badge.icon}
                                alt={badge.name}
                                className={`h-14 w-14 sm:h-16 sm:w-16 object-contain transition-transform duration-300 group-hover:scale-105 ${badge.unlocked ? 'drop-shadow-sm opacity-100' : 'opacity-55 grayscale'
                                  }`}
                              />
                              {!badge.unlocked && (
                                <span
                                  className="absolute -bottom-1 -right-1 flex h-5 w-5 items-center justify-center rounded-full bg-slate-800 text-white text-[10px] shadow-2xs border border-white"
                                  title="Locked Badge"
                                >
                                  🔒
                                </span>
                              )}
                            </div>

                            <div className="w-full">
                              <h3 className="mt-1 font-heading text-xs sm:text-sm font-extrabold text-slate-900 line-clamp-1">
                                {badge.name}
                              </h3>
                              <p className="mt-0.5 text-[11px] text-slate-600 line-clamp-2 leading-tight">
                                {badge.description}
                              </p>
                            </div>

                            <div className="mt-2.5 w-full pt-2 border-t border-slate-200/70">
                              {badge.unlocked ? (
                                <div className="flex items-center justify-center gap-1 text-[10px] font-bold text-emerald-700">
                                  <Icon type="check" className="w-3 h-3 text-emerald-600" />
                                  <span>
                                    Earned{' '}
                                    {badge.earnedAt
                                      ? new Date(badge.earnedAt).toLocaleDateString('en-US', {
                                        month: 'short',
                                        day: 'numeric',
                                      })
                                      : 'Recently'}
                                  </span>
                                </div>
                              ) : (
                                <div className="space-y-1">
                                  <div className="flex items-center justify-between text-[10px] font-bold text-slate-600">
                                    <span className="truncate pr-1">{badge.progressLabel}</span>
                                    <span className="text-[#0f6b5a] shrink-0">{badge.progressPercent}%</span>
                                  </div>
                                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
                                    <div
                                      className="h-full rounded-full bg-[#0f6b5a]"
                                      style={{ width: `${badge.progressPercent}%` }}
                                    />
                                  </div>
                                </div>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  ) : (
                    <div className="py-8 flex flex-col items-center justify-center text-center">
                      <div className="flex h-12 w-12 items-center justify-center rounded-full bg-amber-50 text-amber-600 border-2 border-dashed border-amber-300 mb-2.5 shadow-2xs">
                        <Icon type="award" className="w-6 h-6 text-amber-500" />
                      </div>
                      <h3 className="text-sm font-bold text-slate-800">
                        No badges earned yet
                      </h3>
                      <p className="text-xs text-slate-500 max-w-md mt-1 leading-relaxed">
                        Earned badges will appear here automatically once achieved by reading lessons, completing assessments, and participating in class.
                      </p>
                    </div>
                  )}

                  {/* Dropdown Toggle: See the rest of badges */}
                  <div className="pt-3 border-t border-slate-100 flex flex-col items-center">
                    <button
                      type="button"
                      onClick={() => setShowAllBadges(!showAllBadges)}
                      className="inline-flex items-center justify-center gap-2 h-10 px-5 rounded-xl text-xs sm:text-sm font-bold text-slate-700 hover:text-slate-950 bg-slate-100 hover:bg-slate-200/70 transition-all cursor-pointer shadow-2xs"
                      aria-expanded={showAllBadges}
                    >
                      <span>
                        {showAllBadges ? 'Less' : 'More'}
                      </span>
                      <svg
                        className={`w-4 h-4 text-slate-600 transition-transform duration-300 ${showAllBadges ? 'rotate-180' : 'rotate-0'
                          }`}
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2.2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      >
                        <polyline points="6 9 12 15 18 9" />
                      </svg>
                    </button>

                    {/* Rest of Badges Catalog Grid when expanded */}
                    {showAllBadges && (
                      <div className="w-full mt-5 space-y-4 animate-in fade-in duration-200">
                        {/* Filter Bar */}
                        <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-50 p-2.5 sm:px-4 rounded-xl border border-slate-200/80">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => setBadgeFilter('all')}
                              className={`px-3 py-1 rounded-lg text-xs font-bold transition cursor-pointer ${badgeFilter === 'all'
                                ? 'bg-[#0f6b5a] text-white shadow-xs'
                                : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200'
                                }`}
                            >
                              Rest of Badges ({remainingBadges.length})
                            </button>
                            <button
                              type="button"
                              onClick={() => setBadgeFilter('unlocked')}
                              className={`px-3 py-1 rounded-lg text-xs font-bold transition cursor-pointer ${badgeFilter === 'unlocked'
                                ? 'bg-emerald-600 text-white shadow-xs'
                                : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200'
                                }`}
                            >
                              All Unlocked ({unlockedBadges.length})
                            </button>
                            <button
                              type="button"
                              onClick={() => setBadgeFilter('locked')}
                              className={`px-3 py-1 rounded-lg text-xs font-bold transition cursor-pointer ${badgeFilter === 'locked'
                                ? 'bg-slate-800 text-white shadow-xs'
                                : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200'
                                }`}
                            >
                              Locked ({lockedBadges.length})
                            </button>
                          </div>

                          <span className="text-[11px] font-semibold text-slate-500">
                            Each badge awards bonus EXP toward Student Level!
                          </span>
                        </div>

                        {filteredAllBadges.length === 0 ? (
                          <div className="text-center py-6 bg-slate-50 rounded-xl border border-slate-200/70">
                            <p className="text-xs font-bold text-slate-600">
                              No badges match this filter yet.
                            </p>
                          </div>
                        ) : (
                          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
                            {filteredAllBadges.map((badge) => (
                              <div
                                key={badge.id}
                                className={`group relative flex flex-col justify-between rounded-xl border p-3.5 transition-all ${badge.unlocked
                                  ? 'border-emerald-300 bg-linear-to-b from-emerald-50/40 via-white to-amber-50/20 shadow-2xs'
                                  : 'border-slate-200 bg-slate-50/60'
                                  }`}
                              >
                                <div>
                                  {/* Top Row: Category/Rarity & EXP */}
                                  <div className="flex items-center justify-between gap-1 mb-2">
                                    <span
                                      className={`rounded-full border px-2 py-0.5 text-[9px] font-extrabold uppercase ${getRarityStyles(
                                        badge.rarity
                                      )}`}
                                    >
                                      {badge.rarity}
                                    </span>
                                    <span
                                      className={`rounded-full px-2 py-0.5 text-[10px] font-black ${badge.unlocked
                                        ? 'bg-amber-400/25 text-amber-900 border border-amber-400/60'
                                        : 'bg-slate-200/80 text-slate-700'
                                        }`}
                                    >
                                      +{badge.exp} EXP
                                    </span>
                                  </div>

                                  {/* Badge Image */}
                                  <div className="my-1 flex flex-col items-center justify-center">
                                    <div className="relative flex h-14 w-14 sm:h-16 sm:w-16 items-center justify-center">
                                      <img
                                        src={badge.icon}
                                        alt={badge.name}
                                        className={`h-14 w-14 sm:h-16 sm:w-16 object-contain transition-transform duration-300 group-hover:scale-105 ${badge.unlocked
                                          ? 'drop-shadow-sm opacity-100'
                                          : 'opacity-55 grayscale'
                                          }`}
                                      />
                                      {!badge.unlocked && (
                                        <span
                                          className="absolute -bottom-1 -right-1 flex h-5 w-5 items-center justify-center rounded-full bg-slate-800 text-white text-[10px] shadow-2xs border border-white"
                                          title="Locked Badge"
                                        >
                                          🔒
                                        </span>
                                      )}
                                      {badge.unlocked && (
                                        <span
                                          className="absolute -bottom-1 -right-1 flex h-5 w-5 items-center justify-center rounded-full bg-emerald-600 text-white text-[10px] shadow-2xs border border-white"
                                          title="Unlocked!"
                                        >
                                          ✓
                                        </span>
                                      )}
                                    </div>
                                  </div>

                                  {/* Badge Title & Description */}
                                  <div className="text-center mt-1.5">
                                    <span className="text-[9px] font-bold uppercase tracking-wider text-slate-400">
                                      {badge.category}
                                    </span>
                                    <h4 className="font-heading text-xs sm:text-sm font-extrabold text-slate-900 mt-0.5 line-clamp-1">
                                      {badge.name}
                                    </h4>
                                    <p className="text-[11px] text-slate-600 mt-0.5 line-clamp-2 leading-tight">
                                      {badge.description}
                                    </p>
                                  </div>
                                </div>

                                {/* Bottom Progress / Status Bar */}
                                <div className="mt-2.5 pt-2 border-t border-slate-200/70">
                                  {badge.unlocked ? (
                                    <div className="flex items-center justify-between text-[10px] font-bold text-emerald-700">
                                      <span className="flex items-center gap-1">
                                        <Icon type="check" className="w-3 h-3 text-emerald-600" />
                                        Unlocked!
                                      </span>
                                      <span className="text-[10px] text-slate-500">
                                        {badge.earnedAt
                                          ? new Date(badge.earnedAt).toLocaleDateString('en-US', {
                                            month: 'short',
                                            day: 'numeric',
                                          })
                                          : 'Earned'}
                                      </span>
                                    </div>
                                  ) : (
                                    <div className="space-y-1">
                                      <div className="flex items-center justify-between text-[10px] font-bold text-slate-600">
                                        <span className="truncate pr-1">{badge.progressLabel}</span>
                                        <span className="text-[#0f6b5a] shrink-0">{badge.progressPercent}%</span>
                                      </div>
                                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
                                        <div
                                          className="h-full rounded-full bg-[#0f6b5a] transition-all duration-300"
                                          style={{ width: `${badge.progressPercent}%` }}
                                        />
                                      </div>
                                    </div>
                                  )}
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </section>

                {/* ==================== 3. PERSONAL INFORMATION (Card) ==================== */}
                <section className="rounded-[20px] border border-slate-200/90 bg-white overflow-hidden shadow-sm">
                  {/* Header Row */}
                  <div className="p-6 sm:p-8 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div>
                      <h2 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
                        Personal information
                      </h2>
                      <p className="text-xs sm:text-sm text-slate-500 mt-1">
                        This information helps your teacher and school support you.
                      </p>
                    </div>
                  </div>

                  {/* Two-Column Fields */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 p-6 sm:p-8">
                    {/* Field 1: Full name */}
                    <div>
                      <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-2">
                        Full name
                      </label>
                      <input
                        type="text"
                        readOnly
                        value={profileData.name}
                        className="h-12 w-full rounded-xl border border-slate-300 bg-slate-50/50 px-4 text-sm font-medium text-slate-900 outline-none"
                      />
                    </div>

                    {/* Field 2: Email address */}
                    <div>
                      <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-2">
                        Email address
                      </label>
                      <input
                        type="email"
                        readOnly
                        value={profileData.email}
                        className="h-12 w-full rounded-xl border border-slate-300 bg-slate-50/50 px-4 text-sm font-medium text-slate-900 outline-none"
                      />
                    </div>

                    {/* Field 3: Student number */}
                    <div>
                      <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-2">
                        Student number
                      </label>
                      <input
                        type="text"
                        readOnly
                        value={profileData.studentNumber}
                        className="h-12 w-full rounded-xl border border-slate-300 bg-slate-50/50 px-4 text-sm font-medium text-slate-900 outline-none"
                      />
                    </div>

                    {/* Field 4: Birth date */}
                    <div>
                      <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-2">
                        Birth date
                      </label>
                      <input
                        type="date"
                        readOnly
                        value={profileData.birthDate}
                        className="h-12 w-full rounded-xl border border-slate-300 bg-slate-50/50 px-4 text-sm font-medium text-slate-900 outline-none"
                      />
                    </div>

                    {/* Field 5: Guardian name */}
                    <div>
                      <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-2">
                        Guardian name
                      </label>
                      <input
                        type="text"
                        readOnly
                        value={profileData.guardianName}
                        placeholder="—"
                        className="h-12 w-full rounded-xl border border-slate-300 bg-slate-50/50 px-4 text-sm font-medium text-slate-900 outline-none placeholder:text-slate-400"
                      />
                    </div>

                    {/* Field 6: Guardian contact */}
                    <div>
                      <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-2">
                        Guardian contact
                      </label>
                      <input
                        type="text"
                        readOnly
                        value={profileData.guardianContact}
                        placeholder="—"
                        className="h-12 w-full rounded-xl border border-slate-300 bg-slate-50/50 px-4 text-sm font-medium text-slate-900 outline-none placeholder:text-slate-400"
                      />
                    </div>
                  </div>

                  {/* Footer Bar */}
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-5 sm:px-8 bg-[#f4f7f6] border-t border-slate-200/80 rounded-b-[20px]">
                    <p className="text-xs sm:text-sm font-semibold text-slate-600">
                      Viewing student profile from Class Record.
                    </p>

                    <button
                      type="button"
                      onClick={() => setProfileModalStudent(null)}
                      className="inline-flex items-center justify-center gap-2 h-11 sm:h-12 px-7 rounded-xl bg-[#0f6b5a] hover:bg-[#0c5547] active:bg-[#094136] text-white font-bold text-sm shadow-sm transition-all cursor-pointer"
                    >
                      <span>Close profile</span>
                    </button>
                  </div>
                </section>
              </div>
            </div>
          );
        })()}
      </div>
    </div>
  );
}

export default function ClassRecordPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-[#F8FAFC] text-sm font-bold text-indigo-600">
          Loading Class Record System...
        </div>
      }
    >
      <ClassRecordContent />
    </Suspense>
  );
}
