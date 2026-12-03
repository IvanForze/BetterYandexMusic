import { describe, expect, it } from 'vitest';
import { compareSemver, isSafeGithubUrl } from './data.ts';

describe('release-notes helpers', () => {
  it('compares SemVer versions accurately', () => {
    expect(compareSemver('1.4.2', '1.4.1')).toBe(1);
    expect(compareSemver('v2.0.0', '1.9.9')).toBe(1);
    expect(compareSemver('1.4.1', '1.4.1')).toBe(0);
    expect(compareSemver('1.4.0', '1.4.1')).toBe(-1);
    expect(compareSemver('v1.4.1-beta.1', '1.4.1')).toBe(0);
  });

  it('allows only HTTPS github.com URLs', () => {
    expect(isSafeGithubUrl('https://github.com/IvanForze/BetterYandexMusic/releases')).toBe(true);
    expect(isSafeGithubUrl('http://github.com/IvanForze/BetterYandexMusic')).toBe(false);
    expect(isSafeGithubUrl('https://evil.example/releases')).toBe(false);
    expect(isSafeGithubUrl('javascript:alert(1)')).toBe(false);
  });
});
