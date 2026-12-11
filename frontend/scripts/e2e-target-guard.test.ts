import { describe, expect, it } from 'vitest';
import { validateExternalPlaywrightTarget } from './e2e-target-guard.mjs';

describe('validateExternalPlaywrightTarget', () => {
  it('rejects unauthorized loopback targets unless explicit disposable confirmation and host allowlist are provided', () => {
    expect(() => validateExternalPlaywrightTarget('http://127.0.0.1:5173', {})).toThrow(
      /ALLOW_EXTERNAL_PLAYWRIGHT=true/,
    );
    expect(() => validateExternalPlaywrightTarget('http://localhost:4173', {})).toThrow(
      /ALLOW_EXTERNAL_PLAYWRIGHT=true/,
    );

    expect(() =>
      validateExternalPlaywrightTarget('http://127.0.0.1:5173', {
        ALLOW_EXTERNAL_PLAYWRIGHT: 'true',
      }),
    ).toThrow(/CONFIRM_DISPOSABLE_E2E_TARGET=true/);

    expect(() =>
      validateExternalPlaywrightTarget('http://127.0.0.1:5173', {
        ALLOW_EXTERNAL_PLAYWRIGHT: 'true',
        CONFIRM_DISPOSABLE_E2E_TARGET: 'true',
      }),
    ).toThrow(/ALLOW_EXTERNAL_PLAYWRIGHT_HOSTS/);

    expect(
      validateExternalPlaywrightTarget('http://127.0.0.1:5173', {
        ALLOW_EXTERNAL_PLAYWRIGHT: 'true',
        CONFIRM_DISPOSABLE_E2E_TARGET: 'true',
        ALLOW_EXTERNAL_PLAYWRIGHT_HOSTS: '127.0.0.1',
      }),
    ).toEqual({
      url: 'http://127.0.0.1:5173',
      hostname: '127.0.0.1',
      isLoopback: true,
    });
  });

  it('allows explicitly authorized and allowlisted staging targets while refusing production hosts and NODE_ENV=production', () => {
    expect(() =>
      validateExternalPlaywrightTarget('https://staging.stagepass.dev', {}),
    ).toThrow(/ALLOW_EXTERNAL_PLAYWRIGHT=true/);

    expect(() =>
      validateExternalPlaywrightTarget('https://staging.stagepass.dev', {
        ALLOW_EXTERNAL_PLAYWRIGHT: 'true',
        CONFIRM_DISPOSABLE_E2E_TARGET: 'true',
      }),
    ).toThrow(/ALLOW_EXTERNAL_PLAYWRIGHT_HOSTS/);

    expect(
      validateExternalPlaywrightTarget('https://staging.stagepass.dev', {
        ALLOW_EXTERNAL_PLAYWRIGHT: 'true',
        CONFIRM_DISPOSABLE_E2E_TARGET: 'true',
        ALLOW_EXTERNAL_PLAYWRIGHT_HOSTS: 'staging.stagepass.dev',
      }),
    ).toEqual({
      url: 'https://staging.stagepass.dev',
      hostname: 'staging.stagepass.dev',
      isLoopback: false,
    });

    for (const prodHost of [
      'https://stagepass-prod.example.com',
      'https://production.stagepass.dev',
      'https://prod.api.internal',
    ]) {
      expect(() =>
        validateExternalPlaywrightTarget(prodHost, {
          ALLOW_EXTERNAL_PLAYWRIGHT: 'true',
          CONFIRM_DISPOSABLE_E2E_TARGET: 'true',
          ALLOW_EXTERNAL_PLAYWRIGHT_HOSTS: new URL(prodHost).hostname,
        }),
      ).toThrow(/production/i);
    }

    expect(() =>
      validateExternalPlaywrightTarget('http://127.0.0.1:5173', {
        NODE_ENV: 'production',
        ALLOW_EXTERNAL_PLAYWRIGHT: 'true',
        CONFIRM_DISPOSABLE_E2E_TARGET: 'true',
        ALLOW_EXTERNAL_PLAYWRIGHT_HOSTS: '127.0.0.1',
      }),
    ).toThrow(/production/i);

    expect(() => validateExternalPlaywrightTarget('ftp://127.0.0.1:5173', {})).toThrow(
      /http or https/i,
    );
  });
});
