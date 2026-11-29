import type { GameRules } from '@/features/game/domain/types'
import { playerKey } from '@/features/matches/domain/player'
import { computeStandings, getStandingsLeaders } from './standings'
import type {
  Tournament,
  TournamentMatch,
  TournamentMatchResult,
  TournamentParticipant,
  TournamentStatus,
} from './types'

export const MIN_TOURNAMENT_PARTICIPANTS = 2

export const DEFAULT_PLANNED_MATCHES = 20
export const MIN_PLANNED_MATCHES = 1
export const MAX_PLANNED_MATCHES = 100

export type ParticipantNameError = 'empty' | 'duplicate'

export function getTournamentStatus(tournament: Tournament): TournamentStatus {
  if (tournament.finishedAt) return 'finished'
  if (tournament.stage === 'playoff') return 'playoff'
  if (countFinishedRegularMatches(tournament) >= tournament.plannedMatches) return 'regular_completed'
  return tournament.matches.length > 0 ? 'active' : 'draft'
}

export function isValidPlannedMatches(value: number): boolean {
  return Number.isInteger(value) && value >= MIN_PLANNED_MATCHES && value <= MAX_PLANNED_MATCHES
}

function regularMatches(tournament: Tournament): TournamentMatch[] {
  return tournament.matches.filter((m) => m.stage === 'regular')
}

export function countFinishedRegularMatches(tournament: Tournament): number {
  return regularMatches(tournament).filter((m) => m.status === 'finished').length
}

/** Состав фиксируется с первой партией: в регулярном этапе каждая партия идёт со всеми участниками. */
export function canEditParticipants(tournament: Tournament): boolean {
  return getTournamentStatus(tournament) === 'draft'
}

/** Незавершённые партии тоже занимают место в лимите, иначе партий окажется больше запланированного. */
export function canCreateMatch(tournament: Tournament): boolean {
  const status = getTournamentStatus(tournament)
  return (
    (status === 'draft' || status === 'active') &&
    tournament.participants.length >= MIN_TOURNAMENT_PARTICIPANTS &&
    regularMatches(tournament).length < tournament.plannedMatches
  )
}

export function validateParticipantName(
  participants: readonly TournamentParticipant[],
  name: string,
): ParticipantNameError | null {
  const key = playerKey(name)
  if (!key) return 'empty'
  if (participants.some((p) => playerKey(p.name) === key)) return 'duplicate'
  return null
}

export function createTournament(input: {
  id: string
  name: string
  rules: GameRules
  plannedMatches: number
  createdAt: string
}): Tournament {
  if (!isValidPlannedMatches(input.plannedMatches)) {
    throw new Error(`Invalid planned matches count: ${input.plannedMatches}`)
  }
  return {
    id: input.id,
    name: input.name.trim(),
    createdAt: input.createdAt,
    rules: { ...input.rules },
    plannedMatches: input.plannedMatches,
    stage: 'regular',
    winner: null,
    participants: [],
    matches: [],
    finishedAt: null,
  }
}

export function addParticipant(
  tournament: Tournament,
  participant: TournamentParticipant,
): Tournament {
  if (!canEditParticipants(tournament)) {
    throw new Error('Participants are locked after the first match')
  }
  if (validateParticipantName(tournament.participants, participant.name)) {
    throw new Error(`Invalid participant name: "${participant.name}"`)
  }
  return {
    ...tournament,
    participants: [
      ...tournament.participants,
      { id: participant.id, name: participant.name.trim() },
    ],
  }
}

export function removeParticipant(
  tournament: Tournament,
  participantId: string,
): Tournament {
  if (!canEditParticipants(tournament)) {
    throw new Error('Participants are locked after the first match')
  }
  return {
    ...tournament,
    participants: tournament.participants.filter((p) => p.id !== participantId),
  }
}

/** Регулярная партия (каждый участник турнира ровно один раз, меняется только порядок бросков). */
export function isFullLineup(tournament: Tournament, lineup: readonly string[]): boolean {
  const ids = new Set(tournament.participants.map((p) => p.id))
  return lineup.length === ids.size && new Set(lineup).size === ids.size && lineup.every((id) => ids.has(id))
}

export function createRegularMatch(
  tournament: Tournament,
  input: { id: string; lineup: string[]; createdAt: string },
): { tournament: Tournament; match: TournamentMatch } {
  if (!canCreateMatch(tournament)) {
    throw new Error('Tournament does not accept new matches')
  }
  if (!isFullLineup(tournament, input.lineup)) {
    throw new Error('Regular match must include every participant exactly once')
  }

  const lastNumber = tournament.matches.reduce((max, m) => Math.max(max, m.number), 0)
  const match: TournamentMatch = {
    id: input.id,
    number: lastNumber + 1,
    stage: 'regular',
    lineup: [...input.lineup],
    status: 'pending',
    createdAt: input.createdAt,
    finishedAt: null,
    results: [],
  }
  return { tournament: { ...tournament, matches: [...tournament.matches, match] }, match }
}

export function removePendingMatch(tournament: Tournament, matchId: string): Tournament {
  const match = tournament.matches.find((m) => m.id === matchId)
  if (!match || match.status !== 'pending') {
    throw new Error('Only pending matches can be removed')
  }
  return { ...tournament, matches: tournament.matches.filter((m) => m.id !== matchId) }
}

export function recordMatchResult(
  tournament: Tournament,
  input: { matchId: string; results: TournamentMatchResult[]; finishedAt: string },
): Tournament {
  const match = tournament.matches.find((m) => m.id === input.matchId)
  if (!match || match.status !== 'pending') {
    throw new Error('Result can be recorded only for a pending match')
  }
  return {
    ...tournament,
    matches: tournament.matches.map((m) =>
      m.id === input.matchId
        ? { ...m, status: 'finished', finishedAt: input.finishedAt, results: input.results.map((r) => ({ ...r })) }
        : m,
    ),
  }
}

/** Сетка плей-офф пока не реализована (этап лишь фиксирует выбор, победителя вносят вручную). */
export function startPlayoff(tournament: Tournament): Tournament {
  if (getTournamentStatus(tournament) !== 'regular_completed') {
    throw new Error('Playoff can start only after the regular stage is completed')
  }
  return { ...tournament, stage: 'playoff' }
}

export function returnToStageChoice(tournament: Tournament): Tournament {
  if (getTournamentStatus(tournament) !== 'playoff') {
    throw new Error('Only a playoff stage without a winner can be left')
  }
  return { ...tournament, stage: 'regular' }
}

/** После регулярного этапа победителем может стать только лидер таблицы, а в плей-офф - любой участник. */
export function finishTournament(
  tournament: Tournament,
  input: { winnerId: string; finishedAt: string },
): Tournament {
  const status = getTournamentStatus(tournament)

  if (status === 'regular_completed') {
    const leaders = getStandingsLeaders(computeStandings(tournament))
    if (!leaders.some((s) => s.participantId === input.winnerId)) {
      throw new Error('Winner must lead the standings')
    }
    return {
      ...tournament,
      winner: { participantId: input.winnerId, decidedBy: 'standings' },
      finishedAt: input.finishedAt,
    }
  }

  if (status === 'playoff') {
    if (!tournament.participants.some((p) => p.id === input.winnerId)) {
      throw new Error('Winner must be a tournament participant')
    }
    return {
      ...tournament,
      winner: { participantId: input.winnerId, decidedBy: 'playoff' },
      finishedAt: input.finishedAt,
    }
  }

  throw new Error(`Tournament cannot be finished in status "${status}"`)
}

export function getWinnerName(tournament: Tournament): string | null {
  const winnerId = tournament.winner?.participantId
  return tournament.participants.find((p) => p.id === winnerId)?.name ?? null
}

export function lineupNames(tournament: Tournament, lineup: readonly string[]): string[] {
  const byId = new Map(tournament.participants.map((p) => [p.id, p.name]))
  return lineup.map((id) => byId.get(id) ?? '?')
}
