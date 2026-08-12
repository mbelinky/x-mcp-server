import { searchTweetsWithXquik } from '../../src/xquik.js';
import { XError } from '../../src/types.js';

describe('Xquik backend', () => {
  const originalFetch = global.fetch;
  const originalXquikApiKey = process.env.XQUIK_API_KEY;
  const originalXquikBaseUrl = process.env.XQUIK_API_BASE_URL;

  afterEach(() => {
    global.fetch = originalFetch;
    if (originalXquikApiKey === undefined) {
      delete process.env.XQUIK_API_KEY;
    } else {
      process.env.XQUIK_API_KEY = originalXquikApiKey;
    }
    if (originalXquikBaseUrl === undefined) {
      delete process.env.XQUIK_API_BASE_URL;
    } else {
      process.env.XQUIK_API_BASE_URL = originalXquikBaseUrl;
    }
  });

  it('should surface Xquik HTTP errors as typed errors', async () => {
    process.env.XQUIK_API_KEY = 'test-key';
    process.env.XQUIK_API_BASE_URL = 'https://example.test/api';

    global.fetch = (async () => new Response(
      JSON.stringify({ message: 'invalid key' }),
      {
        headers: { 'Content-Type': 'application/json' },
        status: 401,
        statusText: 'Unauthorized'
      }
    )) as typeof fetch;

    await expect(searchTweetsWithXquik('agentic ai', 10)).rejects.toMatchObject({
      code: 'authentication_failed',
      message: 'Xquik search failed with HTTP 401: invalid key',
      status: 401
    } satisfies Partial<XError>);
  });

  it('should surface missing Xquik API keys as typed errors', async () => {
    delete process.env.XQUIK_API_KEY;

    await expect(searchTweetsWithXquik('agentic ai', 10)).rejects.toMatchObject({
      code: 'authentication_failed',
      message: 'XQUIK_API_KEY is required when X_MCP_SEARCH_BACKEND=xquik'
    } satisfies Partial<XError>);
  });

  it('should map Xquik rate limits to the existing rate limit path', async () => {
    process.env.XQUIK_API_KEY = 'test-key';

    global.fetch = (async () => new Response(
      JSON.stringify({ error: 'slow down' }),
      {
        headers: { 'Content-Type': 'application/json' },
        status: 429,
        statusText: 'Too Many Requests'
      }
    )) as typeof fetch;

    await expect(searchTweetsWithXquik('typescript', 10)).rejects.toMatchObject({
      code: 'rate_limit_exceeded',
      message: 'Xquik search failed with HTTP 429: slow down',
      status: 429
    } satisfies Partial<XError>);
  });
});
