import { describe, expect, it } from 'vitest';
import { isEligiblePlaylistHeader } from './dom-extract.ts';

function makeHeader(opts: { entityName?: string; hasPlayBtn?: boolean; extraText?: string }) {
  const header = document.createElement('div');
  header.setAttribute('data-test-id', 'ENTITY_HEADER');
  header.className = 'PageHeaderBase_root__123';
  if (opts.entityName) {
    const nameEl = document.createElement('span');
    nameEl.className = 'PageHeaderBase_entityName__abc';
    nameEl.textContent = opts.entityName;
    header.appendChild(nameEl);
  }
  if (opts.hasPlayBtn) {
    const btn = document.createElement('button');
    btn.setAttribute('data-test-id', 'PLAY_BUTTON');
    header.appendChild(btn);
  }
  if (opts.extraText) {
    const p = document.createElement('p');
    p.textContent = opts.extraText;
    header.appendChild(p);
  }
  return header;
}

describe('track-downloader/dom-extract isEligiblePlaylistHeader', () => {
  it('rejects concert pages even when rendered with ENTITY_HEADER', () => {
    const concertHeader = makeHeader({
      entityName: 'Концерт',
      extraText: 'Fortuna 812 от 4 500 ₽',
    });
    expect(
      isEligiblePlaylistHeader(concertHeader, {
        pathname: '/concert/fdd053aa-9fe1-4b10-8a7f-0d3149e8ea86',
        href: 'https://music.yandex.ru/concert/fdd053aa-9fe1-4b10-8a7f-0d3149e8ea86',
        hash: '',
      }),
    ).toBe(false);

    expect(
      isEligiblePlaylistHeader(concertHeader, {
        pathname: '/concert',
        href: 'music-application://desktop/concert?concertId=fdd053aa',
        hash: '',
      }),
    ).toBe(false);
  });

  it('rejects artist headers and headers without a play button', () => {
    const artistHeader = makeHeader({ entityName: 'Исполнитель', hasPlayBtn: true });
    expect(
      isEligiblePlaylistHeader(artistHeader, {
        pathname: '/artist/12345',
        href: 'https://music.yandex.ru/artist/12345',
        hash: '',
      }),
    ).toBe(false);

    const noPlayHeader = makeHeader({ entityName: 'Мероприятие', hasPlayBtn: false });
    expect(
      isEligiblePlaylistHeader(noPlayHeader, {
        pathname: '/some-page',
        href: 'https://music.yandex.ru/some-page',
        hash: '',
      }),
    ).toBe(false);
  });

  it('allows album, playlist, and liked collection headers', () => {
    const albumHeader = makeHeader({ entityName: 'Альбом', hasPlayBtn: true });
    expect(
      isEligiblePlaylistHeader(albumHeader, {
        pathname: '/album/999',
        href: 'https://music.yandex.ru/album/999',
        hash: '',
      }),
    ).toBe(true);

    const playlistHeader = makeHeader({ entityName: 'Плейлист', hasPlayBtn: true });
    expect(
      isEligiblePlaylistHeader(playlistHeader, {
        pathname: '/playlists/lk.abc',
        href: 'https://music.yandex.ru/playlists/lk.abc',
        hash: '',
      }),
    ).toBe(true);

    const likedHeader = makeHeader({ extraText: 'Мне нравится', hasPlayBtn: true });
    expect(
      isEligiblePlaylistHeader(likedHeader, {
        pathname: '/collection',
        href: 'https://music.yandex.ru/collection',
        hash: '',
      }),
    ).toBe(true);
  });
});
