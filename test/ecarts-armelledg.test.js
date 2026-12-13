// ArmelleDG : vérifie les écarts à sveltia-cms-auth après chaque mise à jour.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import worker from '../src/index.js';

const env = { ALLOWED_DOMAINS: 'armelledg.com', GITHUB_CLIENT_ID: 'id', GITHUB_CLIENT_SECRET: 's' };
const base = 'https://worker.example';
let githubCalls = 0;

/**
 * Simule GitHub, qui renvoie un jeton d’accès et un jeton de rafraîchissement.
 * @returns {Promise<Response>} Réponse.
 */
globalThis.fetch = async () => {
  githubCalls += 1;

  return Response.json({ access_token: 'ghu_test', refresh_token: 'ghr_test' });
};

test('le jeton de rafraîchissement ne quitte pas le Worker', async () => {
  const auth = await worker.fetch(
    new Request(`${base}/auth?provider=github&site_id=armelledg.com`),
    env,
  );

  const state = new URL(auth.headers.get('Location')).searchParams.get('state');
  const Cookie = auth.headers.get('Set-Cookie').split(';')[0];
  const callback = new Request(`${base}/callback?code=c&state=${state}`, { headers: { Cookie } });
  const html = await (await worker.fetch(callback, env)).text();

  assert.match(html, /ghu_test/);
  assert.doesNotMatch(html, /ghr_|refreshToken/);
});

test('les routes de rafraîchissement restent fermées', async () => {
  githubCalls = 0;

  const requests = ['/auth', '/oauth/access_token'].flatMap((path) =>
    ['POST', 'OPTIONS'].map((method) => ({ path, method })),
  );

  const statuses = await Promise.all(
    requests.map(async ({ path, method }) => {
      const body = method === 'POST' ? '{"grant_type":"refresh_token","refresh_token":"x"}' : null;
      const headers = { Origin: 'https://armelledg.com' };

      return (await worker.fetch(new Request(`${base}${path}`, { method, headers, body }), env))
        .status;
    }),
  );

  assert.deepEqual(statuses, [404, 404, 404, 404]);
  assert.equal(githubCalls, 0);
});
