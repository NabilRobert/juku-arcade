// Choosing a mode from the start screen: a new word run starts from every answer saved so far.
import 'fake-indexeddb/auto';
import { flushPromises, shallowMount } from '@vue/test-utils';
import { afterEach, expect, it, vi } from 'vitest';
import App from '../src/App.vue';
import ModePicker from '../src/components/ModePicker.vue';
import ModeScreen from '../src/components/ModeScreen.vue';
import { localDay, makeEvent } from '../src/game/events.ts';
import type { Deck } from '../src/deck/types.ts';
import { appendEvents, deleteAllData, saveSettings } from '../src/memory/storage.ts';
import { deckWord } from './helpers/fixtures.ts';

/** Long enough for App's IndexedDB reads (settings, logs, the deck) to settle. */
const SETTLE_MS = 200;

async function settle(): Promise<void> {
  await flushPromises();
  await new Promise((resolve) => setTimeout(resolve, SETTLE_MS));
  await flushPromises();
}

afterEach(async () => {
  vi.unstubAllGlobals();
  await deleteAllData();
});

// A small deck made here: the real decks are built by `npm run build`, which CI runs after the tests.
const DECK: Deck = {
  level: 'N5',
  sourceCommit: 'test',
  kanji: {},
  words: ['あ', 'い', 'う', 'え', 'お'].map((kana, index) =>
    deckWord(`word-${index + 1}`, `語${index}`, kana),
  ),
};

async function mountOnStartScreen() {
  const deckJson = JSON.stringify(DECK);
  vi.stubGlobal('fetch', async () => new Response(deckJson, { status: 200 }));
  // The check-up is already offered today, so the app opens on the start screen.
  await saveSettings({
    playerId: 'player-1',
    level: 'N5',
    classCode: null,
    bestCombo: 0,
    playDay: null,
    playMsToday: 0,
    checkUpOfferedDay: localDay(new Date()),
  });
  const app = shallowMount(App, { global: { renderStubDefaultSlot: true } });
  await settle();
  return app;
}

it('gives a second word run in the same visit the answers the first one saved', async () => {
  const app = await mountOnStartScreen();
  app.findComponent(ModePicker).vm.$emit('choose', 'words');
  await settle();
  expect(app.findComponent(ModeScreen).props('pastEvents')).toHaveLength(0);

  // The first run saves an answer, as useRun does after each play.
  const identity = { playerId: 'player-1', sessionId: 'session-1', classCode: null };
  const answer = makeEvent(identity, new Date(), {
    kind: 'match',
    level: 1,
    set_index: 0,
    word_id: 'word-1',
    outcome: 'clean',
  });
  await appendEvents([answer]);
  app.findComponent(ModeScreen).vm.$emit('leave');
  await settle();
  app.findComponent(ModePicker).vm.$emit('choose', 'words');
  await settle();

  expect(app.findComponent(ModeScreen).props('pastEvents')).toHaveLength(1);
});
