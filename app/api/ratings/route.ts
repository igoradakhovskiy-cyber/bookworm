import { env } from "cloudflare:workers";
import { books, type Rating } from "../../../lib/catalog";

export const dynamic = "force-dynamic";

// Ratings work without sign-in: each browser gets an anonymous voter id in a cookie,
// so a member can change their own rating but not vote twice from the same browser.
const VOTER_COOKIE = "bw_voter";
const VOTER_MAX_AGE = 60 * 60 * 24 * 365 * 2;
const VOTER_ID = /^[0-9a-f-]{36}$/;

// Books chosen by vote can be rated, whether the club finished them or not.
const readable = new Set(books.filter((book) => book.status !== "candidate").map((book) => book.id));
const summaryQuery = `
  SELECT book_id, COUNT(*) AS votes, AVG(stars) AS average,
         MAX(CASE WHEN voter_id = ? THEN stars END) AS mine
  FROM book_ratings`;

// Same table as drizzle/0000_premium_sleeper.sql, created on first use so a fresh D1 needs no manual migration.
const createTable = `CREATE TABLE IF NOT EXISTS book_ratings (
  book_id text NOT NULL,
  voter_id text NOT NULL,
  stars integer NOT NULL,
  PRIMARY KEY(book_id, voter_id),
  CONSTRAINT book_ratings_stars CHECK(stars between 1 and 5)
)`;

let tableReady: Promise<unknown> | null = null;

function ensureTable(db: D1Database) {
  tableReady ??= db.prepare(createTable).run().catch((error) => {
    tableReady = null;
    throw error;
  });
  return tableReady;
}

type RatingRow = Rating & { book_id: string };

function voter(request: Request) {
  const cookie = request.headers.get("cookie") ?? "";
  const match = cookie.match(new RegExp(`(?:^|;\\s*)${VOTER_COOKIE}=([^;]+)`));
  const existing = match?.[1];
  if (existing && VOTER_ID.test(existing)) return { id: existing, isNew: false };
  return { id: crypto.randomUUID(), isNew: true };
}

function json(data: unknown, status = 200, voterId?: { id: string; isNew: boolean }) {
  const headers = new Headers({ "Cache-Control": "private, no-store" });
  if (voterId?.isNew) {
    headers.append("Set-Cookie",
      `${VOTER_COOKIE}=${voterId.id}; Path=/; Max-Age=${VOTER_MAX_AGE}; HttpOnly; Secure; SameSite=Lax`);
  }
  return Response.json(data, { status, headers });
}

function publicRating({ votes, average, mine }: RatingRow): Rating {
  return { votes, average, mine };
}

export async function GET(request: Request) {
  if (!env.DB) return json({ error: "Рейтинг временно недоступен." }, 503);
  const user = voter(request);
  await ensureTable(env.DB);
  const { results } = await env.DB.prepare(`${summaryQuery} GROUP BY book_id`)
    .bind(user.id).all<RatingRow>();
  const ratings = Object.fromEntries(results
    .filter((row) => readable.has(row.book_id))
    .map((row) => [row.book_id, publicRating(row)]));
  return json({ ratings, canVote: true }, 200, user);
}

export async function POST(request: Request) {
  const origin = request.headers.get("origin");
  if (origin && origin !== new URL(request.url).origin) return json({ error: "Недопустимый источник запроса." }, 403);
  if (!env.DB) return json({ error: "Рейтинг временно недоступен." }, 503);
  const user = voter(request);
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return json({ error: "Проверьте оценку." }, 400);
  }
  if (!body || typeof body !== "object" || !("bookId" in body) || !("stars" in body)
    || typeof body.bookId !== "string" || !readable.has(body.bookId)
    || typeof body.stars !== "number" || !Number.isInteger(body.stars) || body.stars < 1 || body.stars > 5) {
    return json({ error: "Выберите от 1 до 5 звёзд для выбранной клубом книги." }, 400);
  }
  const { bookId, stars } = body;
  await ensureTable(env.DB);
  const [, aggregate] = await env.DB.batch<RatingRow>([
    env.DB.prepare(
      "INSERT INTO book_ratings (book_id, voter_id, stars) VALUES (?, ?, ?) ON CONFLICT(book_id, voter_id) DO UPDATE SET stars = excluded.stars",
    ).bind(bookId, user.id, stars),
    env.DB.prepare(`${summaryQuery} WHERE book_id = ? GROUP BY book_id`).bind(user.id, bookId),
  ]);
  const latest = aggregate.results[0];
  if (!latest) return json({ error: "Не удалось прочитать оценку." }, 503);
  return json({ rating: publicRating(latest) }, 200, user);
}
