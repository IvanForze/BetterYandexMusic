import type { LyricLine, LyricVoice } from './lrc.ts';

export function getCreditedArtists(artist: string): string[] {
  return artist
    .split(',')
    .map((name) => name.trim())
    .filter(Boolean);
}

export function artistNameKey(name: string): string {
  return name
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, '');
}

export function getLeadVoice(lines: readonly LyricLine[], artist: string): LyricVoice | undefined {
  const soloVoices = new Map<string, LyricVoice>();
  for (const { voice } of lines) {
    if (voice && !voice.group) soloVoices.set(voice.id, voice);
  }
  if (soloVoices.size < 2) return;

  const leadName = artistNameKey(getCreditedArtists(artist)[0] ?? '');
  return (
    (leadName &&
      [...soloVoices.values()].find(
        (voice) => voice.name && artistNameKey(voice.name) === leadName,
      )) ||
    soloVoices.get('v1') ||
    soloVoices.get('voice1') ||
    soloVoices.values().next().value
  );
}
