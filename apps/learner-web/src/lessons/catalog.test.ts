import { describe, expect, it } from 'vitest';
import { categoryName, loadFavorite, parseCatalog, updateCatalog } from './catalog';

describe('lesson catalog', () => {
  it('round trips the view, page and filters separately from the topic search', () => {
    const current = parseCatalog(new URLSearchParams('q=coffee+%26+tea&channelId=journey&activity=SHADOWING&view=list&page=2'))!;
    expect(current.page).toBe(1);
    expect(current.filters.toString()).toBe('channelId=journey&activity=SHADOWING');
    expect(current.query).toBe('channelId=journey&activity=SHADOWING&q=coffee+%26+tea');
    const mine = updateCatalog(current, { tab: 'mine' });
    expect(mine.get('page')).toBe('2');
    expect(mine.get('view')).toBe('list');
    expect(current.mine).toBe(false);
    expect(updateCatalog(current, { activity: 'WATCH' }).has('page')).toBe(false);
    expect(updateCatalog(current, { channelId: '' }).has('channelId')).toBe(false);
  });

  it.each(['page=0', 'page=100002', 'page=1.2', 'categoryId=abc', 'cefr=Z9', 'activity=WRITING',
    'q=' + 'a'.repeat(201), 'channelId=' + 'b'.repeat(129), 'sourceType=y', 'view=list&view=grid'])(
    'rejects invalid input %s', query => expect(parseCatalog(new URLSearchParams(query))).toBeNull(),
  );

  it('restores only verified filter keys and isolates saved selections', () => {
    localStorage.setItem('one', 'cefr=A1&sourceType=AUDIO_TEXT&q=private&other=ignore');
    localStorage.setItem('two', 'activity=bad');
    expect(loadFavorite('one')).toEqual('cefr=A1&sourceType=AUDIO_TEXT');
    expect(loadFavorite('two')).toEqual('');
    localStorage.clear();
  });

  it('uses the locale of the learner and falls back to the published name', () => {
    const topic = { name: 'Travel', translations: { vi: 'Du lịch' }, id: 'x' };
    expect(categoryName(topic, 'vi-VN')).toBe('Du lịch');
    expect(categoryName(topic, 'en')).toBe('Travel');
  });
});
