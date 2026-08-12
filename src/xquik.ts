import { Tweet, XError, XUser } from './types.js';

const DEFAULT_XQUIK_BASE_URL = 'https://xquik.com/api/v1';
const XQUIK_BACKEND_NAME = 'xquik';

type JsonObject = Readonly<Record<string, unknown>>;

interface XquikSearchBody extends JsonObject {
  readonly tweets?: unknown;
  readonly data?: unknown;
  readonly results?: unknown;
}

export interface XquikSearchResult {
  tweets: Tweet[];
  users: XUser[];
}

function isObject(value: unknown): value is JsonObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function readString(source: JsonObject, key: string): string | undefined {
  const value = source[key];
  return typeof value === 'string' && value.length > 0 ? value : undefined;
}

function readNumber(source: JsonObject, key: string): number | undefined {
  const value = source[key];
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

function readTweets(body: XquikSearchBody): readonly unknown[] {
  const tweets = body.tweets ?? body.data ?? body.results;
  return Array.isArray(tweets) ? tweets : [];
}

function getAuthor(tweet: JsonObject): JsonObject | undefined {
  return isObject(tweet.author) ? tweet.author : undefined;
}

function getAuthorId(tweet: JsonObject, author: JsonObject | undefined): string {
  return readString(tweet, 'authorId') ??
    readString(tweet, 'author_id') ??
    (author ? readString(author, 'id') : undefined) ??
    '';
}

function getUsername(author: JsonObject | undefined, authorId: string): string {
  return author ? readString(author, 'username') ?? authorId : authorId;
}

function mapTweet(tweet: JsonObject, authorId: string): Tweet {
  return {
    id: readString(tweet, 'id') ?? '',
    text: readString(tweet, 'text') ?? '',
    authorId,
    metrics: {
      likes: readNumber(tweet, 'likeCount') ?? readNumber(tweet, 'like_count') ?? 0,
      retweets:
        readNumber(tweet, 'retweetCount') ?? readNumber(tweet, 'retweet_count') ?? 0
    },
    createdAt: readString(tweet, 'createdAt') ?? readString(tweet, 'created_at') ?? ''
  };
}

function mapSearchBody(body: XquikSearchBody): XquikSearchResult {
  const tweets: Tweet[] = [];
  const usersById = new Map<string, XUser>();

  for (const item of readTweets(body)) {
    if (!isObject(item)) continue;
    const author = getAuthor(item);
    const authorId = getAuthorId(item, author);
    if (!authorId) continue;

    tweets.push(mapTweet(item, authorId));
    usersById.set(authorId, {
      id: authorId,
      username: getUsername(author, authorId)
    });
  }

  return { tweets, users: [...usersById.values()] };
}

function getBaseUrl(): string {
  return (process.env.XQUIK_API_BASE_URL ?? DEFAULT_XQUIK_BASE_URL).replace(/\/+$/, '');
}

function getApiKey(): string {
  const apiKey = process.env.XQUIK_API_KEY;
  if (!apiKey) {
    throw new XError(
      'XQUIK_API_KEY is required when X_MCP_SEARCH_BACKEND=xquik',
      'authentication_failed'
    );
  }
  return apiKey;
}

async function readError(response: Response): Promise<string> {
  try {
    const body = await response.json() as unknown;
    if (isObject(body)) {
      return readString(body, 'message') ?? readString(body, 'error') ?? response.statusText;
    }
  } catch {
    return response.statusText;
  }
  return response.statusText;
}

function getXquikErrorCode(status: number): string {
  if (status === 401 || status === 403) {
    return 'authentication_failed';
  }
  if (status === 402) {
    return 'payment_required';
  }
  if (status === 429) {
    return 'rate_limit_exceeded';
  }
  return 'xquik_search_failed';
}

export function useXquikSearchBackend(): boolean {
  return process.env.X_MCP_SEARCH_BACKEND === XQUIK_BACKEND_NAME;
}

export async function searchTweetsWithXquik(
  query: string,
  count: number
): Promise<XquikSearchResult> {
  const url = new URL(`${getBaseUrl()}/x/tweets/search`);
  url.searchParams.set('q', query);
  url.searchParams.set('limit', String(count));

  const response = await fetch(url, {
    headers: {
      Accept: 'application/json',
      'x-api-key': getApiKey()
    }
  });

  if (!response.ok) {
    const message = await readError(response);
    throw new XError(
      `Xquik search failed with HTTP ${response.status}: ${message}`,
      getXquikErrorCode(response.status),
      response.status
    );
  }

  const body = await response.json() as XquikSearchBody;
  return mapSearchBody(body);
}
