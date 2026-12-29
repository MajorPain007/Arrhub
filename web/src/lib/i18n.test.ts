import { test } from 'node:test';
import assert from 'node:assert/strict';
import { langOf, own as texts, saveLang, translate, useApp, useLang, type Text } from './i18n.ts';
import { appKeys } from '../lang/apps.ts';
import { appMenu, overviewSidebar } from './menu.ts';

function storeWith(value: string | null): Pick<Storage, 'getItem'> {
  return { getItem: (k) => (k === 'arrhub.lang' ? value : null) };
}

const locked = {
  getItem: () => {
    throw new Error('SecurityError');
  },
  setItem: () => {
    throw new Error('SecurityError');
  },
};

function placeholders(text: Text): string[] {
  const parts = typeof text === 'string' ? [text] : [text.one, text.other];
  const names = new Set<string>();
  for (const part of parts) for (const m of part.matchAll(/\{(\w+)\}/g)) names.add(m[1]);
  return [...names].sort();
}

function withKey(lang: 'en' | 'de', key: string, text: Text, run: () => void): void {
  const table = texts[lang] as Record<string, Text>;
  table[key] = text;
  try {
    run();
  } finally {
    delete table[key];
  }
}

test('without a stored choice a German browser gets German', () => {
  assert.equal(langOf(storeWith(null), ['de-DE']), 'de');
  assert.equal(langOf(storeWith(null), ['de']), 'de');
  assert.equal(langOf(storeWith(null), ['de-AT', 'en-US']), 'de');
});

test('without a stored choice every other browser gets English', () => {
  assert.equal(langOf(storeWith(null), ['en-US']), 'en');
  assert.equal(langOf(storeWith(null), ['fr']), 'en');
  assert.equal(langOf(storeWith(null), []), 'en');
});

test('only the first browser language counts', () => {
  assert.equal(langOf(storeWith(null), ['en-US', 'de']), 'en');
  assert.equal(langOf(storeWith(null), ['fr', 'de-DE']), 'en');
});

test('a stored choice wins over the browser language', () => {
  assert.equal(langOf(storeWith('en'), ['de-DE']), 'en');
  assert.equal(langOf(storeWith('de'), ['en-US']), 'de');
  assert.equal(langOf(storeWith('de'), []), 'de');
});

test('a stored language arrhub does not offer, or an empty value, is no choice', () => {
  assert.equal(langOf(storeWith('fr'), ['de-DE']), 'de');
  assert.equal(langOf(storeWith('pt_BR'), ['en-US']), 'en');
  assert.equal(langOf(storeWith(''), ['de']), 'de');
});

test('locked storage falls back to the browser language', () => {
  assert.equal(langOf(locked, ['de-DE']), 'de');
  assert.equal(langOf(locked, ['en-US']), 'en');
  assert.equal(langOf(locked, []), 'en');
});

test('saveLang writes under arrhub.lang and never throws', () => {
  const written: Record<string, string> = {};
  saveLang({ setItem: (k, v) => void (written[k] = v) }, 'de');
  assert.deepEqual(written, { 'arrhub.lang': 'de' });
  assert.doesNotThrow(() => saveLang(locked, 'en'));
});

test('a saved language is read back', () => {
  const m = new Map<string, string>();
  saveLang({ setItem: (k, v) => void m.set(k, v) }, 'de');
  assert.equal(langOf({ getItem: (k) => m.get(k) ?? null }, ['en']), 'de');
});

test('every own English text has a German one, unless the apps bring it', () => {
  const missing = Object.keys(texts.en).filter((k) => !(k in texts.de) && !(k in appKeys));
  assert.deepEqual(missing, []);
});

test('the texts of the open app win, then Sonarr, then Radarr, then the own text', () => {
  const names = Object.entries(appKeys).find(([, v]) => !v!.includes('|'))!;
  const apps = { sonarr: { [names[1]!]: 'from Sonarr' }, radarr: { [names[1]!]: 'from Radarr' } };
  try {
    useLang('en', apps);
    assert.equal(translate('en', names[0] as never), 'from Sonarr');
    useApp('radarr');
    assert.equal(translate('en', names[0] as never), 'from Radarr');
    useApp('sabnzbd');
    assert.equal(translate('en', names[0] as never), 'from Sonarr');
    useLang('en', {});
    assert.equal(translate('en', names[0] as never), (texts.en as Record<string, Text>)[names[0]]);
  } finally {
    useApp();
    useLang('en');
  }
});

test('the menu of arrhub keeps its words whichever app is open, the menu of the app uses its own', () => {
  try {
    useLang('de', { sonarr: { Overview: 'Überblick', Logs: 'Protokolle', AddNew: 'Neue hinzufügen' }, radarr: { Overview: 'Übersicht', Logs: 'Logs', AddNew: 'Neu hinzufügen' } });
    const menu = () => overviewSidebar({ page: 'overview' }).top.map((e) => e.label);
    const before = menu();
    assert.ok(before.includes('Überblick') && before.includes('Protokolle'));
    useApp('radarr');
    assert.deepEqual(menu(), before);
    assert.equal(appMenu('radarr')[0].children![0].label, 'Neu hinzufügen');
  } finally {
    useApp();
    useLang('en');
  }
});

test('a text with alternatives takes the first name an app knows', () => {
  const [key, names] = Object.entries(appKeys).find(([, v]) => v!.includes('|'))!;
  try {
    useLang('en', { radarr: { [names!.split('|')[1]]: 'second name' } });
    assert.equal(translate('en', key as never), 'second name');
  } finally {
    useLang('en');
  }
});

test('every German key exists in English', () => {
  const extra = Object.keys(texts.de).filter((k) => !(k in texts.en));
  assert.deepEqual(extra, []);
});

test('each key has the same form in both languages', () => {
  const en = texts.en as Record<string, Text>;
  const de = texts.de as Record<string, Text>;
  const differing = Object.keys(en).filter((k) => k in de && typeof en[k] !== typeof de[k]);
  assert.deepEqual(differing, []);
  const incomplete = Object.keys(de).filter((k) => typeof de[k] === 'object' && !('one' in (de[k] as object) && 'other' in (de[k] as object)));
  assert.deepEqual(incomplete, []);
});

test('each key has the same placeholders in both languages', () => {
  const en = texts.en as Record<string, Text>;
  const de = texts.de as Record<string, Text>;
  const differing = Object.keys(en)
    .filter((k) => k in de && placeholders(en[k]).join(',') !== placeholders(de[k]).join(','))
    .map((k) => `${k}: en {${placeholders(en[k]).join(',')}} de {${placeholders(de[k]).join(',')}}`);
  assert.deepEqual(differing, []);
});

test('translate returns the text of the language', () => {
  withKey('en', 'test.hello', 'Hello', () => {
    withKey('de', 'test.hello', 'Hallo', () => {
      assert.equal(translate('en', 'test.hello' as never), 'Hello');
      assert.equal(translate('de', 'test.hello' as never), 'Hallo');
    });
  });
});

test('translate replaces placeholders with the given values', () => {
  withKey('en', 'test.greet', 'Hello {name}, you have {n} items', () => {
    assert.equal(translate('en', 'test.greet' as never, { name: 'Anna', n: 3 }), 'Hello Anna, you have 3 items');
  });
});

test('a placeholder without a value stays in the text', () => {
  withKey('en', 'test.greet', 'Hello {name}, you have {n} items', () => {
    assert.equal(translate('en', 'test.greet' as never, { name: 'Anna' }), 'Hello Anna, you have {n} items');
    assert.equal(translate('en', 'test.greet' as never), 'Hello {name}, you have {n} items');
  });
});

test('a missing German text falls back to English with the value filled in', () => {
  withKey('en', 'test.greet', 'Hello {name}', () => {
    assert.equal('test.greet' in texts.de, false);
    assert.equal(translate('de', 'test.greet' as never, { name: 'Anna' }), 'Hello Anna');
  });
});

test('a missing German plural falls back to the English plural form', () => {
  withKey('en', 'test.episodes', { one: '{count} episode', other: '{count} episodes' }, () => {
    assert.equal(translate('de', 'test.episodes' as never, { count: 1 }), '1 episode');
    assert.equal(translate('de', 'test.episodes' as never, { count: 3 }), '3 episodes');
  });
});

test('German plurals follow Intl.PluralRules', () => {
  withKey('en', 'test.episodes', { one: '{count} episode', other: '{count} episodes' }, () => {
    withKey('de', 'test.episodes', { one: '{count} Folge', other: '{count} Folgen' }, () => {
      assert.equal(translate('de', 'test.episodes' as never, { count: 1 }), '1 Folge');
      assert.equal(translate('de', 'test.episodes' as never, { count: 3 }), '3 Folgen');
      assert.equal(translate('de', 'test.episodes' as never, { count: 0 }), '0 Folgen');
    });
  });
});

test('English plurals follow Intl.PluralRules', () => {
  withKey('en', 'test.episodes', { one: '{count} episode', other: '{count} episodes' }, () => {
    assert.equal(translate('en', 'test.episodes' as never, { count: 1 }), '1 episode');
    assert.equal(translate('en', 'test.episodes' as never, { count: 2 }), '2 episodes');
    assert.equal(translate('en', 'test.episodes' as never, { count: 0 }), '0 episodes');
  });
});
