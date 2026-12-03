import { describe, expect, it } from 'vitest';
import {
  buildRztSearchUrl,
  parseRztScoresFromHtml,
  rztHasArtistMatch,
  rztNormalizeText,
} from './parser.ts';

describe('RZT helpers', () => {
  it('normalizes text and builds clean search URL', () => {
    expect(rztNormalizeText('  Magic Johnson! (feat. X) ')).toBe('magic johnson feat x');
    expect(buildRztSearchUrl('Song Title (Remix)')).toBe(
      'https://risazatvorchestvo.com/search?query=Song%20Title&type=releases',
    );
  });

  it('matches artists across arrays, feats, and punctuation', () => {
    expect(rztHasArtistMatch([{ title: 'Oxxxymiron' }], 'Oxxxymiron')).toBe(true);
    expect(rztHasArtistMatch([{ name: 'Kizaru' }], 'Big Baby Tape, Kizaru')).toBe(true);
    expect(rztHasArtistMatch([{ name: 'Other Artist' }], 'Queen')).toBe(false);
  });

  it('parses structured Next.js RSC release scores accurately', () => {
    const rscHtml = `
      <script>
        self.__next_f.push([1,"{\\"data\\":{\\"kind\\":\\"release\\",\\"title\\":\\"Magic Johnson\\",\\"artists\\":[{\\"title\\":\\"ian\\"}],\\"meta\\":{\\"total_rating\\":78,\\"score_reviews_avg\\":82,\\"users_avg_total\\":74},\\"nestEnabled\\":true}}"])
      </script>
    `;
    const scores = parseRztScoresFromHtml(rscHtml, 'Magic Johnson', 'ian');
    expect(scores).toEqual({
      flomaster: 78,
      withReviews: 82,
      withoutReviews: 74,
    });
  });

  it('falls back to circle score extraction when RSC JSON is absent', () => {
    const html = `
      <div class="card">
        <h3>Test Track</h3>
        <p>Sample Artist</p>
        <div class="rounded-full size-8"><span>85</span></div>
        <div class="rounded-full size-8"><span>79</span></div>
        <div class="rounded-full size-8"><span>90</span></div>
      </div>
    `;
    const scores = parseRztScoresFromHtml(html, 'Test Track', 'Sample Artist');
    expect(scores).toEqual({
      withReviews: 85,
      withoutReviews: 79,
      flomaster: 90,
    });
  });
});
