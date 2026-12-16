// A pause asked for between sets (a hidden tab, End run, the daily cap) holds until the player resumes.
import 'fake-indexeddb/auto';
import { mount } from '@vue/test-utils';
import { afterEach, expect, it, vi } from 'vitest';
import { defineComponent, h } from 'vue';
import { useRun } from '../src/composables/useRun.ts';
import { flipCard, pause } from '../src/game/pause.ts';
import { timeUp } from '../src/game/run.ts';
import { TIMED_OUT_PAUSE_MS } from '../src/game/tuning.ts';
import type { Settings } from '../src/memory/storage.ts';
import { deckWord } from './helpers/fixtures.ts';
import { start, START_MS } from './helpers/run.ts';

const SETTINGS: Settings = {
  playerId: 'p',
  level: 'N5',
  classCode: null,
  bestCombo: 0,
  playDay: null,
  playMsToday: 0,
  checkUpOfferedDay: null,
};
const KANA = ['あ', 'い', 'う', 'え', 'お', 'か', 'き', 'く', 'け', 'こ'];
const WORDS = KANA.map((kana, index) => deckWord(`w${index}`, `語${index}`, kana));
const FIVE_MINUTES_MS = 5 * 60_000;

afterEach(() => vi.useRealTimers());

function mountRun() {
  let run!: ReturnType<typeof useRun>;
  mount(
    defineComponent({
      setup() {
        run = useRun({ words: WORDS, settings: SETTINGS, pastEvents: [] });
        return () => h('div');
      },
    }),
  );
  return run;
}

it('deals no set and logs no timeout while paused between sets', () => {
  vi.useFakeTimers();
  const run = mountRun();
  vi.advanceTimersByTime(run.state.value.setDurationMs + 200);
  expect(run.state.value.phase).toBe('timedOut');
  run.pause();
  const setIndex = run.state.value.setIndex;
  const eventCount = run.state.value.events.length;

  vi.advanceTimersByTime(FIVE_MINUTES_MS);

  expect(run.state.value.setIndex).toBe(setIndex);
  const later = run.state.value.events.slice(eventCount);
  expect(later.filter((event) => event.kind === 'timeout')).toEqual([]);
  expect(run.playMsToday.value).toBeLessThan(FIVE_MINUTES_MS);
});

it('deals the next set once the player resumes', () => {
  vi.useFakeTimers();
  const run = mountRun();
  vi.advanceTimersByTime(run.state.value.setDurationMs + 200);
  run.pause();
  const setIndex = run.state.value.setIndex;
  vi.advanceTimersByTime(FIVE_MINUTES_MS);
  run.resume();
  vi.advanceTimersByTime(TIMED_OUT_PAUSE_MS + 200);
  expect(run.state.value.setIndex).toBe(setIndex + 1);
  expect(run.state.value.phase).toBe('playing');
});

it('logs no peek for a timed-out word flipped while paused between sets', () => {
  const { state, context } = start();
  const timedOut = timeUp(state, context, START_MS + state.setDurationMs + 1);
  const paused = pause(timedOut, context, START_MS + state.setDurationMs + 2);
  const [word] = paused.set.words;
  if (word === undefined) throw new Error('the set has no words');
  const flipped = flipCard(paused, context, word, START_MS + state.setDurationMs + 3);
  expect(flipped.flippedWord?.id).toBe(word.id);
  expect(flipped.events.filter((event) => event.kind === 'peek')).toEqual([]);
  expect(flipped.peekedWordIds).toEqual([]);
});
