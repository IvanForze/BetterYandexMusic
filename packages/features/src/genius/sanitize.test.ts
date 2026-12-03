import { describe, expect, it } from 'vitest';
import {
  extractGeniusSongMatch,
  findClosestLyricIndex,
  findGeniusReferentForLine,
  normalizeLyricsText,
  renderSafeHtmlInto,
} from './sanitize.ts';

describe('Genius normalization & matching', () => {
  it('normalizes Cyrillic, accents, and punctuation consistently', () => {
    expect(normalizeLyricsText('Ёжик, и всё — с тобой!')).toBe('ежикивсестобои');
  });

  it('picks best matching song and penalizes unrelated Genius meta pages', () => {
    const response = {
      response: {
        sections: [
          {
            hits: [
              {
                type: 'song',
                result: {
                  id: 1,
                  title: 'Tracklist Calendar',
                  url: 'https://genius.com/meta',
                  primary_artist: { name: 'Genius' },
                },
              },
              {
                type: 'song',
                result: {
                  id: 42,
                  title: 'Magic Johnson',
                  url: 'https://genius.com/Ian-magic-johnson-lyrics',
                  annotation_count: 5,
                  primary_artist: { name: 'ian' },
                },
              },
            ],
          },
        ],
      },
    };
    expect(extractGeniusSongMatch(response, 'Magic Johnson', 'ian')).toEqual({
      songId: 42,
      songUrl: 'https://genius.com/Ian-magic-johnson-lyrics',
    });
  });

  it('aligns lines across exact, Jaccard, and Levenshtein tiers', () => {
    const lrc = [
      { time: 1, text: 'Is this the real life' },
      { time: 5, text: 'Caught in a landslide no escape from reality' },
    ];
    expect(findClosestLyricIndex('Is this the real life?', lrc)).toBe(0);
    expect(findClosestLyricIndex('Caught in landslide escape from reality', lrc)).toBe(1);
    expect(findClosestLyricIndex('Completely unrelated words xyz', lrc)).toBe(-1);
  });

  it('matches referents by exact and substring lines', () => {
    const referents = [
      {
        id: '101',
        fragment: 'Line one\nSpecial quote here',
        html: '<p>Info</p>',
        authorNames: 'A',
      },
    ];
    expect(findGeniusReferentForLine('Special quote here!', referents)?.id).toBe('101');
  });
});

describe('renderSafeHtmlInto', () => {
  it('strips scripts, event handlers, and javascript: URLs while preserving safe markup', () => {
    const host = document.createElement('div');
    renderSafeHtmlInto(
      host,
      '<p onclick="alert(1)">Hello <a href="/12345/song-ref">world</a><script>evil()</script><a href="javascript:alert(1)">bad</a></p>',
    );

    expect(host.querySelector('script')).toBeNull();
    const p = host.querySelector('p');
    expect(p?.getAttribute('onclick')).toBeNull();

    const links = host.querySelectorAll('a');
    expect(links[0]?.getAttribute('data-id')).toBe('12345');
    expect(links[0]?.className).toBe('ym-lyric-annotated');
    expect(links[0]?.getAttribute('href')).toBe('https://genius.com/12345/song-ref');
    expect(links[1]?.getAttribute('href')).toBeNull();
  });

  it('normalizes protocol-relative image URLs and supports deferred proxy loading', () => {
    const host = document.createElement('div');
    renderSafeHtmlInto(host, '<p><img data-src="//images.genius.com/abc.jpg" alt="Cover" /></p>', {
      deferImageLoad: true,
    });

    const img = host.querySelector('img');
    expect(img?.getAttribute('data-bym-img-src')).toBe('https://images.genius.com/abc.jpg');
    expect(img?.getAttribute('src')).toBeNull();
    expect(img?.getAttribute('referrerpolicy')).toBe('no-referrer');
  });
});
