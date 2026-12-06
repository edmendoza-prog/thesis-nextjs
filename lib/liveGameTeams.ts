export type ParticipationMode = 'individual' | 'teams';

export const MIN_TEAMS = 2;
export const MAX_TEAMS = 8;

export interface TeamPreset {
  name: string;
  color: string;
}

export const DEFAULT_TEAM_PRESETS: readonly TeamPreset[] = [
  { name: 'Red Rockets', color: '#ef4444' },
  { name: 'Blue Bolts', color: '#3b82f6' },
  { name: 'Green Giants', color: '#10b981' },
  { name: 'Gold Guardians', color: '#f59e0b' },
  { name: 'Purple Panthers', color: '#8b5cf6' },
  { name: 'Pink Phoenix', color: '#ec4899' },
  { name: 'Cyan Comets', color: '#06b6d4' },
  { name: 'Orange Owls', color: '#f97316' },
];

export interface GameTeamAssignment {
  id: string;
  name: string;
  color: string;
  memberIds: number[];
}

export interface ScoredTeamInput {
  id: string;
  name: string;
  color?: string;
  score: number;
  memberIds: number[];
}

export interface DistributedMemberScore {
  studentId: number;
  score: number;
  teamId: string;
  teamName: string;
}

export interface TeamSetupValidation {
  unassignedIds: number[];
  minSize: number;
  maxSize: number;
  sizeDifference: number;
  hasSizeImbalanceWarning: boolean;
  isBlockedByUnassigned: boolean;
  canStartGame: boolean;
}

function uniquePositiveIds(ids: readonly number[]): number[] {
  const seen = new Set<number>();
  const out: number[] = [];
  for (const raw of ids) {
    const n = Number(raw);
    if (Number.isFinite(n) && n > 0 && !seen.has(n)) {
      seen.add(n);
      out.push(n);
    }
  }
  return out;
}

export function clampTeamCount(count: number): number {
  if (!Number.isFinite(count)) return MIN_TEAMS;
  return Math.max(MIN_TEAMS, Math.min(MAX_TEAMS, Math.round(count)));
}

export function createDefaultTeams(count: number = 2): GameTeamAssignment[] {
  const clamped = clampTeamCount(count);
  return Array.from({ length: clamped }, (_, idx) => {
    const preset = DEFAULT_TEAM_PRESETS[idx % DEFAULT_TEAM_PRESETS.length];
    return {
      id: `team-${idx + 1}`,
      name: preset.name,
      color: preset.color,
      memberIds: [],
    };
  });
}

export function normalizeTeamsConfig(
  rawTeams: unknown,
  activeParticipantIds?: readonly number[]
): GameTeamAssignment[] {
  if (!Array.isArray(rawTeams) || rawTeams.length < MIN_TEAMS) {
    return createDefaultTeams(MIN_TEAMS);
  }

  const sliced = rawTeams.slice(0, MAX_TEAMS);
  const usedIds = new Set<string>();

  const normalized: GameTeamAssignment[] = sliced.map((raw, idx) => {
    const preset = DEFAULT_TEAM_PRESETS[idx % DEFAULT_TEAM_PRESETS.length];
    let id = typeof raw?.id === 'string' && raw.id.trim() ? raw.id.trim() : `team-${idx + 1}`;
    while (usedIds.has(id)) {
      id = `${id}-${idx + 1}`;
    }
    usedIds.add(id);

    const name =
      typeof raw?.name === 'string' && raw.name.trim() ? raw.name.trim() : preset.name;
    const color =
      typeof raw?.color === 'string' && raw.color.trim() ? raw.color.trim() : preset.color;
    const rawMembers = Array.isArray(raw?.memberIds) ? raw.memberIds : [];

    return {
      id,
      name,
      color,
      memberIds: uniquePositiveIds(rawMembers),
    };
  });

  if (activeParticipantIds) {
    return pruneRemovedRosterStudents(normalized, activeParticipantIds);
  }

  // Still deduplicate across teams even when activeParticipantIds is not supplied
  const claimed = new Set<number>();
  return normalized.map((team) => ({
    ...team,
    memberIds: team.memberIds.filter((sid) => {
      if (claimed.has(sid)) return false;
      claimed.add(sid);
      return true;
    }),
  }));
}

export function pruneRemovedRosterStudents(
  teams: readonly GameTeamAssignment[],
  activeParticipantIds: readonly number[]
): GameTeamAssignment[] {
  const allowed = new Set<number>(uniquePositiveIds(activeParticipantIds));
  const claimed = new Set<number>();

  return teams.map((team) => ({
    ...team,
    memberIds: uniquePositiveIds(team.memberIds).filter((sid) => {
      if (!allowed.has(sid) || claimed.has(sid)) return false;
      claimed.add(sid);
      return true;
    }),
  }));
}

export function addTeam(teams: readonly GameTeamAssignment[]): GameTeamAssignment[] {
  if (teams.length >= MAX_TEAMS) {
    return teams.map((t) => ({ ...t, memberIds: [...t.memberIds] }));
  }

  const existingIds = new Set(teams.map((t) => t.id));
  const existingNames = new Set(teams.map((t) => t.name.toLowerCase()));

  const chosenPreset =
    DEFAULT_TEAM_PRESETS.find((p) => !existingNames.has(p.name.toLowerCase())) ||
    DEFAULT_TEAM_PRESETS[teams.length % DEFAULT_TEAM_PRESETS.length];

  let nextIdx = teams.length + 1;
  let newId = `team-${nextIdx}`;
  while (existingIds.has(newId)) {
    nextIdx++;
    newId = `team-${nextIdx}`;
  }

  return [
    ...teams.map((t) => ({ ...t, memberIds: [...t.memberIds] })),
    {
      id: newId,
      name: chosenPreset.name,
      color: chosenPreset.color,
      memberIds: [],
    },
  ];
}

export function removeTeam(
  teams: readonly GameTeamAssignment[],
  teamIdToRemove: string
): GameTeamAssignment[] {
  if (teams.length <= MIN_TEAMS) {
    return teams.map((t) => ({ ...t, memberIds: [...t.memberIds] }));
  }
  const filtered = teams.filter((t) => t.id !== teamIdToRemove);
  if (filtered.length < MIN_TEAMS) {
    return teams.map((t) => ({ ...t, memberIds: [...t.memberIds] }));
  }
  return filtered.map((t) => ({ ...t, memberIds: [...t.memberIds] }));
}

export function setTeamCount(
  teams: readonly GameTeamAssignment[],
  targetCount: number
): GameTeamAssignment[] {
  const clamped = clampTeamCount(targetCount);
  let next = teams.map((t) => ({ ...t, memberIds: [...t.memberIds] }));
  if (next.length < MIN_TEAMS) {
    next = createDefaultTeams(MIN_TEAMS);
  }
  while (next.length < clamped) {
    next = addTeam(next);
  }
  if (next.length > clamped) {
    next = next.slice(0, clamped);
  }
  return next;
}

export function renameTeam(
  teams: readonly GameTeamAssignment[],
  teamId: string,
  newName: string
): GameTeamAssignment[] {
  return teams.map((t) => (t.id === teamId ? { ...t, name: newName } : { ...t, memberIds: [...t.memberIds] }));
}

export function recolorTeam(
  teams: readonly GameTeamAssignment[],
  teamId: string,
  newColor: string
): GameTeamAssignment[] {
  return teams.map((t) => (t.id === teamId ? { ...t, color: newColor } : { ...t, memberIds: [...t.memberIds] }));
}

export function moveStudentToTeam(
  teams: readonly GameTeamAssignment[],
  studentId: number,
  targetTeamId: string | null
): GameTeamAssignment[] {
  const sid = Number(studentId);
  if (!Number.isFinite(sid) || sid <= 0) {
    return teams.map((t) => ({ ...t, memberIds: [...t.memberIds] }));
  }

  return teams.map((team) => {
    const withoutStudent = team.memberIds.filter((id) => id !== sid);
    if (targetTeamId && team.id === targetTeamId) {
      return {
        ...team,
        memberIds: [...withoutStudent, sid],
      };
    }
    return {
      ...team,
      memberIds: withoutStudent,
    };
  });
}

export function autoAssignRandomly(
  teams: readonly GameTeamAssignment[],
  participantIds: readonly number[],
  rng: () => number = Math.random
): GameTeamAssignment[] {
  const baseTeams =
    teams.length >= MIN_TEAMS
      ? teams.slice(0, MAX_TEAMS).map((t) => ({ ...t, memberIds: [] as number[] }))
      : createDefaultTeams(MIN_TEAMS);

  const shuffled = uniquePositiveIds(participantIds);
  for (let i = shuffled.length - 1; i > 0; i--) {
    const rand = Math.max(0, Math.min(0.999999999, rng()));
    const j = Math.floor(rand * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }

  shuffled.forEach((sid, idx) => {
    baseTeams[idx % baseTeams.length].memberIds.push(sid);
  });

  return baseTeams;
}

export function balanceTeamSizes(
  teams: readonly GameTeamAssignment[],
  participantIds: readonly number[]
): GameTeamAssignment[] {
  const validParticipants = uniquePositiveIds(participantIds);
  const baseTeams =
    teams.length >= MIN_TEAMS
      ? pruneRemovedRosterStudents(teams.slice(0, MAX_TEAMS), validParticipants)
      : createDefaultTeams(MIN_TEAMS);

  const assigned = new Set<number>();
  baseTeams.forEach((t) => t.memberIds.forEach((id) => assigned.add(id)));

  // 1. Place any unassigned students into whichever team currently has the fewest members
  const unassigned = validParticipants.filter((id) => !assigned.has(id));
  for (const sid of unassigned) {
    let minIdx = 0;
    for (let i = 1; i < baseTeams.length; i++) {
      if (baseTeams[i].memberIds.length < baseTeams[minIdx].memberIds.length) {
        minIdx = i;
      }
    }
    baseTeams[minIdx].memberIds.push(sid);
  }

  // 2. Move excess members from largest teams to smallest teams until max - min <= 1
  while (baseTeams.length >= 2) {
    let maxIdx = 0;
    let minIdx = 0;
    for (let i = 1; i < baseTeams.length; i++) {
      if (baseTeams[i].memberIds.length > baseTeams[maxIdx].memberIds.length) {
        maxIdx = i;
      }
      if (baseTeams[i].memberIds.length < baseTeams[minIdx].memberIds.length) {
        minIdx = i;
      }
    }
    if (baseTeams[maxIdx].memberIds.length - baseTeams[minIdx].memberIds.length <= 1) {
      break;
    }
    const movedStudent = baseTeams[maxIdx].memberIds.pop();
    if (movedStudent !== undefined) {
      baseTeams[minIdx].memberIds.push(movedStudent);
    } else {
      break;
    }
  }

  return baseTeams;
}

export function getUnassignedParticipantIds(
  teams: readonly GameTeamAssignment[],
  participantIds: readonly number[]
): number[] {
  const assigned = new Set<number>();
  for (const team of teams) {
    for (const sid of team.memberIds) {
      assigned.add(Number(sid));
    }
  }
  return uniquePositiveIds(participantIds).filter((sid) => !assigned.has(sid));
}

export function validateTeamSetup(
  mode: ParticipationMode,
  teams: readonly GameTeamAssignment[],
  participantIds: readonly number[]
): TeamSetupValidation {
  const cleanParticipants = uniquePositiveIds(participantIds);
  if (mode === 'individual') {
    return {
      unassignedIds: [],
      minSize: 0,
      maxSize: 0,
      sizeDifference: 0,
      hasSizeImbalanceWarning: false,
      isBlockedByUnassigned: false,
      canStartGame: true,
    };
  }

  const pruned = pruneRemovedRosterStudents(teams, cleanParticipants);
  const unassignedIds = getUnassignedParticipantIds(pruned, cleanParticipants);
  const counts = pruned.map((t) => t.memberIds.length);
  const minSize = counts.length > 0 ? Math.min(...counts) : 0;
  const maxSize = counts.length > 0 ? Math.max(...counts) : 0;
  const sizeDifference = maxSize - minSize;
  const hasSizeImbalanceWarning = pruned.length >= MIN_TEAMS && sizeDifference > 1;
  const isBlockedByUnassigned = cleanParticipants.length > 0 && unassignedIds.length > 0;

  return {
    unassignedIds,
    minSize,
    maxSize,
    sizeDifference,
    hasSizeImbalanceWarning,
    isBlockedByUnassigned,
    canStartGame: !isBlockedByUnassigned,
  };
}

export function distributeTeamScoresToMembers(params: {
  teams: readonly ScoredTeamInput[];
  maxPoints: number;
  rosterStudentIds?: readonly number[];
}): DistributedMemberScore[] {
  const maxPts =
    Number.isFinite(params.maxPoints) && params.maxPoints > 0
      ? Number(params.maxPoints.toFixed(2))
      : 100;

  const allowedSet = params.rosterStudentIds
    ? new Set<number>(uniquePositiveIds(params.rosterStudentIds))
    : null;

  // Map keyed by studentId ensures that if a student moved teams before game end,
  // each student gets at most one score from their final team membership.
  const finalByStudent = new Map<number, DistributedMemberScore>();

  for (const team of params.teams) {
    const rawScore = Number(team.score ?? 0);
    const clampedScore = Number(
      Math.max(0, Math.min(maxPts, Number.isFinite(rawScore) ? rawScore : 0)).toFixed(2)
    );
    const memberIds = uniquePositiveIds(Array.isArray(team.memberIds) ? team.memberIds : []);
    for (const sid of memberIds) {
      if (allowedSet && !allowedSet.has(sid)) {
        // Absent or un-added students never receive a team score
        continue;
      }
      finalByStudent.set(sid, {
        studentId: sid,
        score: clampedScore,
        teamId: String(team.id),
        teamName: String(team.name || team.id),
      });
    }
  }

  return Array.from(finalByStudent.values());
}
