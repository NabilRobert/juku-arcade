/**
 * What the dojo asks (D62): only what the player has already met, so it
 * tests rather than teaches. Words they've matched before, as a pick of
 * one reading among four; kanji they've found perfectly at least once, as
 * a kanji-mode hand; and grammar points they've built right, as one
 * Bunpou sentence. Repeats are allowed. Each question's kind is picked at
 * random among the kinds the player has something for.
 */
import { pickOne } from '../game/random.ts';
import type { DeckWord } from '../deck/types.ts';
import { shuffled, type RandomSource } from '../game/deal.ts';
import type { GameEvent } from '../game/events.ts';
import { fillTemplate } from '../grammar/fill.ts';
import type { GrammarEvent } from '../grammar/grammar-events.ts';
import { pickSetting, type Tale } from '../grammar/tale.ts';
import { TEMPLATES, type Template } from '../grammar/templates.ts';
import { dealKanjiRound, type KanjiPool, type KanjiRound } from '../kanji/kanji-round.ts';
import type { KanjiRoundRecord } from '../memory/play-log.ts';
import type { QuestionKind } from './dojo-run.ts';

/** Words the player must have met before the dojo opens: enough for varied questions. */
export const MIN_DOJO_WORDS = 10;
const CHOICES_PER_WORD = 4;

export interface WordQuestion {
  kind: 'word';
  word: DeckWord;
  /** The reading, and three wrong ones, in random order. */
  choices: string[];
}
export interface KanjiQuestion {
  kind: 'kanji';
  round: KanjiRound;
}
export interface GrammarQuestion {
  kind: 'grammar';
  /** A one-line tale, so Bunpou's rules can run it. */
  tale: Tale;
}
export type DojoQuestion = WordQuestion | KanjiQuestion | GrammarQuestion;

export interface DojoPools {
  /** Words met before; every deck word, for wrong readings. */
  words: readonly DeckWord[];
  allWords: readonly DeckWord[];
  kanjiPool: KanjiPool;
  kanji: ReadonlySet<string>;
  templates: readonly Template[];
}

export function dojoPools(
  allWords: readonly DeckWord[],
  kanjiPool: KanjiPool,
  history: {
    wordEvents: readonly GameEvent[];
    kanjiRounds: readonly KanjiRoundRecord[];
    grammarEvents: readonly GrammarEvent[];
  },
): DojoPools {
  const metIds = new Set(
    history.wordEvents.filter((event) => event.kind === 'match').map((event) => event.word_id),
  );
  const kanji = new Set(
    history.kanjiRounds.filter((round) => round.isPerfect).map((round) => round.kanji),
  );
  const points = new Set(
    history.grammarEvents
      .filter((event) => event.outcome === 'right')
      .map((event) => event.point_id),
  );
  return {
    words: allWords.filter((word) => metIds.has(word.id)),
    allWords,
    kanjiPool,
    kanji: new Set([...kanji].filter((character) => kanjiPool.readings.has(character))),
    // A follow-on line leans on the line before it, so it can't stand alone.
    templates: TEMPLATES.filter(
      (template) => points.has(template.point) && template.followOn !== true,
    ),
  };
}

export const isDojoOpen = (pools: DojoPools): boolean => pools.words.length >= MIN_DOJO_WORDS;

export function availableKinds(pools: DojoPools): QuestionKind[] {
  const kinds: QuestionKind[] = [];
  if (pools.words.length > 0) kinds.push('word');
  if (pools.kanji.size > 0) kinds.push('kanji');
  if (pools.templates.length > 0) kinds.push('grammar');
  return kinds;
}

/** The word's reading and three wrong ones: its own decoys first (they test error types), then other words'. */
export function wordQuestion(
  word: DeckWord,
  allWords: readonly DeckWord[],
  random: RandomSource,
): WordQuestion {
  const taken = new Set([word.reading, ...word.otherReadings]);
  const wrong: string[] = [];
  const candidates = [
    ...Object.values(word.decoys),
    ...shuffled(allWords, random).map((other) => other.reading),
  ];
  for (const reading of candidates) {
    if (wrong.length === CHOICES_PER_WORD - 1) break;
    if (reading === undefined || taken.has(reading)) continue;
    taken.add(reading);
    wrong.push(reading);
  }
  return { kind: 'word', word, choices: shuffled([word.reading, ...wrong], random) };
}

function kanjiQuestion(pools: DojoPools, random: RandomSource): KanjiQuestion {
  // Every kanji the player hasn't found perfectly is left out of the draw, so
  // the round is always about a known one; its wrong cards still come from
  // the whole level. (Redrawing until a known kanji came up failed on real
  // decks: with 400 kanji and a few known, most draws ran out of tries.)
  const unknown = [...pools.kanjiPool.readings.keys()].filter((kanji) => !pools.kanji.has(kanji));
  return { kind: 'kanji', round: dealKanjiRound(pools.kanjiPool, random, unknown) };
}

function grammarQuestion(pools: DojoPools, random: RandomSource): GrammarQuestion | null {
  for (const template of shuffled(pools.templates, random)) {
    const setting = pickSetting(random);
    const sentence = fillTemplate(template, setting);
    if (sentence !== null) return { kind: 'grammar', tale: { setting, lines: [sentence] } };
  }
  return null;
}

/** The next question: a kind the player has something for, then one of it. */
export function nextQuestion(pools: DojoPools, random: RandomSource): DojoQuestion {
  const kind = pickOne(availableKinds(pools), random) ?? 'word';
  if (kind === 'kanji') return kanjiQuestion(pools, random);
  if (kind === 'grammar') {
    const question = grammarQuestion(pools, random);
    if (question !== null) return question;
  }
  const word = pickOne(pools.words, random) ?? pools.allWords[0];
  if (word === undefined) throw new Error('Practice mode has no words to ask: the deck is empty.');
  return wordQuestion(word, pools.allWords, random);
}

/** A word question laid out as a hand of cards, so it plays on the kanji board: the word on top, its readings below. */
export function roundOfWord(question: WordQuestion): KanjiRound {
  const cards = question.choices.map((text) => ({ text, isRight: text === question.word.reading }));
  // No meanings: the question is the reading, and the meaning would give it away too easily.
  return { kanji: question.word.word, meanings: [], cards };
}

/**
 * A card question after the thrown cards land: wrong as soon as one wrong
 * card is thrown, right once every right card is, or still open (null).
 */
export function judgeCards(round: KanjiRound, thrown: readonly number[]): boolean | null {
  const isWrongThrown = thrown.some((index) => round.cards[index]?.isRight === false);
  if (isWrongThrown) return false;
  const rights = round.cards.flatMap((card, index) => (card.isRight ? [index] : []));
  return rights.every((index) => thrown.includes(index)) ? true : null;
}
