import type { DartThrow, MatchContext, Player, TurnRecord } from '../domain/types'

const STORAGE_KEY = 'dartsGameState'
/** Сохранение с другой версией схемы не читается: его формат несовместим с текущим. */
const SCHEMA_VERSION = 4

export interface GameStateSnapshot {
  players: Player[]
  currentPlayerIndex: number
  currentTurnThrows: DartThrow[]
  currentPlace: number
  someoneWonInThisRound: boolean
  roundNumber: number
  isGameOver: boolean
  isGameStarted: boolean
  history: TurnRecord[]
  playToLast: boolean
  startScore: number
  endWithDouble: boolean
  dartsPerTurn: number
  finishOnFirstCheckout: boolean
  context: MatchContext
}

interface StoredGameState extends GameStateSnapshot {
  version: typeof SCHEMA_VERSION
}

function isStoredGameState(value: unknown): value is StoredGameState {
  if (typeof value !== 'object' || value === null) return false
  const record = value as Record<string, unknown>
  return record.version === SCHEMA_VERSION && Array.isArray(record.players)
}

export function loadGameState(): GameStateSnapshot | null {
  const raw = localStorage.getItem(STORAGE_KEY)
  if (!raw) return null

  try {
    const parsed: unknown = JSON.parse(raw)
    if (!isStoredGameState(parsed)) return null
    const { version, ...state } = parsed
    return state
  } catch {
    return null
  }
}

export function saveGameState(state: GameStateSnapshot): void {
  const stored: StoredGameState = { version: SCHEMA_VERSION, ...state }
  localStorage.setItem(STORAGE_KEY, JSON.stringify(stored))
}

export function clearGameState(): void {
  localStorage.removeItem(STORAGE_KEY)
}
