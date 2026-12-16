/**
 * Short-term memory within a run: missed and peeked words come back soon
 * (R3), and missed words collect in the tray (L9). The long-term schedule
 * across days is the review engine's job (slice 3).
 */
import type { DeckWord } from '../deck/types.ts';
import { MISSED_TRAY_SIZE } from './tuning.ts';

/**
 * The words themselves are queued, not their ids: the review engine rebuilds
 * the pool before each deal, and a word answered today has left it, so an id
 * could no longer be turned back into a word to deal.
 */
export function withComeback(comebacks: readonly DeckWord[], word: DeckWord): DeckWord[] {
  return comebacks.some((queued) => queued.id === word.id) ? [...comebacks] : [...comebacks, word];
}

/** The tray with this word at the front, without duplicates, capped at its size. */
export function withTrayWord(tray: readonly DeckWord[], word: DeckWord): DeckWord[] {
  return [word, ...tray.filter((other) => other.id !== word.id)].slice(0, MISSED_TRAY_SIZE);
}
