const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '::1', '[::1]']);
const PROD_HOSTNAME_REGEX = /(^|[.-])(prod|production)([.-]|$)/i;

export function validateExternalPlaywrightTarget(rawUrl, env = process.env) {
  if ((env.NODE_ENV ?? '').trim().toLowerCase() === 'production') {
    throw new Error('Playwright E2E abort: refusing external browser tests in NODE_ENV=production.');
  }

  let parsed;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error(`Playwright E2E abort: invalid PLAYWRIGHT_BASE_URL "${rawUrl}".`);
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error(
      `Playwright E2E abort: PLAYWRIGHT_BASE_URL must use http or https (got "${parsed.protocol}").`,
    );
  }

  const hostname = parsed.hostname.toLowerCase();
  if (PROD_HOSTNAME_REGEX.test(hostname)) {
    throw new Error(
      `Playwright E2E abort: refusing to target production-like hostname "${hostname}".`,
    );
  }

  if ((env.ALLOW_EXTERNAL_PLAYWRIGHT ?? '').trim().toLowerCase() !== 'true') {
    throw new Error(
      `Playwright E2E abort: external target "${hostname}" requires ALLOW_EXTERNAL_PLAYWRIGHT=true.`,
    );
  }

  if ((env.CONFIRM_DISPOSABLE_E2E_TARGET ?? '').trim().toLowerCase() !== 'true') {
    throw new Error(
      `Playwright E2E abort: external target "${hostname}" requires CONFIRM_DISPOSABLE_E2E_TARGET=true to confirm a disposable test environment.`,
    );
  }

  const allowedHosts = new Set(
    (env.ALLOW_EXTERNAL_PLAYWRIGHT_HOSTS ?? '')
      .split(',')
      .map((h) => h.trim().toLowerCase())
      .filter(Boolean),
  );

  if (allowedHosts.size === 0 || !allowedHosts.has(hostname)) {
    throw new Error(
      `Playwright E2E abort: host "${hostname}" is not explicitly allowlisted in ALLOW_EXTERNAL_PLAYWRIGHT_HOSTS.`,
    );
  }

  return { url: rawUrl, hostname, isLoopback: LOOPBACK_HOSTS.has(hostname) };
}
