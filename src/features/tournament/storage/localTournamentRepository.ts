import type { Tournament, TournamentMatchResult } from '../domain/types'
import type { TournamentRepository } from '../domain/tournamentRepository'
import { DEFAULT_PLANNED_MATCHES } from '../domain/tournament'

const STORAGE_KEY = 'dartsTournaments'
const SCHEMA_VERSION = 4

interface StoredTournaments {
  version: typeof SCHEMA_VERSION
  tournaments: Tournament[]
}

/** Схема v3: этапа и победителя не было. */
type TournamentV3 = Omit<Tournament, 'stage' | 'winner'>

/** Схема v2: количество партий турнира не задавалось. */
type TournamentV2 = Omit<TournamentV3, 'plannedMatches'>

/** В схеме v1 после общего места следующее шло подряд (1, 1, 2); с v2 — после всех разделивших (1, 1, 3). */
function migrateResultsFromV1(results: TournamentMatchResult[]): TournamentMatchResult[] {
  return results.map((result) => ({
    ...result,
    place:
      result.place === null
        ? null
        : 1 + results.filter((other) => other.place !== null && other.place < result.place!).length,
  }))
}

function migrateFromV1(tournaments: TournamentV2[]): TournamentV2[] {
  return tournaments.map((tournament) => ({
    ...tournament,
    matches: tournament.matches.map((match) => ({
      ...match,
      results: migrateResultsFromV1(match.results),
    })),
  }))
}

/**
 * Уже идущим турнирам назначается количество партий по умолчанию;
 * если партий создано больше, лимит расширяется до их числа, чтобы ни одна не потерялась.
 */
function migrateFromV2(tournaments: TournamentV2[]): TournamentV3[] {
  return tournaments.map((tournament) => {
    const regularCount = tournament.matches.filter((m) => m.stage === 'regular').length
    return { ...tournament, plannedMatches: Math.max(DEFAULT_PLANNED_MATCHES, regularCount) }
  })
}

/**
 * Идущие турниры продолжаются как есть и после последней партии получат выбор этапа.
 * Турниры, которые v3 завершила автоматически, остаются завершёнными без победителя.
 */
function migrateFromV3(tournaments: TournamentV3[]): Tournament[] {
  return tournaments.map((tournament) => ({ ...tournament, stage: 'regular', winner: null }))
}

function readAll(): Tournament[] {
  const raw = localStorage.getItem(STORAGE_KEY)
  if (!raw) return []

  try {
    const parsed = JSON.parse(raw) as { version?: number; tournaments?: unknown } | null
    if (!parsed || !Array.isArray(parsed.tournaments)) return []

    switch (parsed.version) {
      case SCHEMA_VERSION:
        return parsed.tournaments as Tournament[]
      case 3:
        return migrateFromV3(parsed.tournaments as TournamentV3[])
      case 2:
        return migrateFromV3(migrateFromV2(parsed.tournaments as TournamentV2[]))
      case 1:
        return migrateFromV3(migrateFromV2(migrateFromV1(parsed.tournaments as TournamentV2[])))
      default:
        return []
    }
  } catch {
    return []
  }
}

function writeAll(tournaments: Tournament[]): void {
  const stored: StoredTournaments = { version: SCHEMA_VERSION, tournaments }
  localStorage.setItem(STORAGE_KEY, JSON.stringify(stored))
}

export function createLocalTournamentRepository(): TournamentRepository {
  return {
    async list() {
      return readAll()
    },

    async save(tournament) {
      const all = readAll()
      const index = all.findIndex((t) => t.id === tournament.id)
      if (index === -1) all.push(tournament)
      else all[index] = tournament
      writeAll(all)
    },

    async remove(id) {
      writeAll(readAll().filter((t) => t.id !== id))
    },
  }
}
