import { env } from "cloudflare:workers";
import { getChatGPTUser } from "../../chatgpt-auth";
import { books, type Rating } from "../../../lib/catalog";

export const dynamic = "force-dynamic";

const readable = new Set(books.filter((book) => book.status === "read").map((book) => book.id));
const summaryQuery = `
  SELECT book_id, COUNT(*) AS votes, AVG(stars) AS average,
         MAX(CASE WHEN voter_id = ? THEN stars END) AS mine
  FROM book_ratings`;

type RatingRow = Rating & { book_id: string };

function json(data: unknown, status = 200) {
  return Response.json(data, { status, headers: { "Cache-Control": "private, no-store" } });
}

function publicRating({ votes, average, mine }: RatingRow): Rating {
  return { votes, average, mine };
}

export async function GET() {
  const user = await getChatGPTUser();
  if (!env.DB) return json({ error: "Рейтинг временно недоступен." }, 503);
  const { results } = await env.DB.prepare(`${summaryQuery} GROUP BY book_id`)
    .bind(user?.userId ?? "").all<RatingRow>();
  const ratings = Object.fromEntries(results
    .filter((row) => readable.has(row.book_id))
    .map((row) => [row.book_id, publicRating(row)]));
  return json({ ratings, canVote: !!user });
}

export async function POST(request: Request) {
  const origin = request.headers.get("origin");
  if (origin && origin !== new URL(request.url).origin) return json({ error: "Недопустимый источник запроса." }, 403);
  const user = await getChatGPTUser();
  if (!user) return json({ error: "Войдите, чтобы поставить оценку." }, 401);
  if (!env.DB) return json({ error: "Рейтинг временно недоступен." }, 503);
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return json({ error: "Проверьте оценку." }, 400);
  }
  if (!body || typeof body !== "object" || !("bookId" in body) || !("stars" in body)
    || typeof body.bookId !== "string" || !readable.has(body.bookId)
    || typeof body.stars !== "number" || !Number.isInteger(body.stars) || body.stars < 1 || body.stars > 5) {
    return json({ error: "Выберите от 1 до 5 звёзд для прочитанной книги." }, 400);
  }
  const { bookId, stars } = body;
  const [, aggregate] = await env.DB.batch<RatingRow>([
    env.DB.prepare(
      "INSERT INTO book_ratings (book_id, voter_id, stars) VALUES (?, ?, ?) ON CONFLICT(book_id, voter_id) DO UPDATE SET stars = excluded.stars",
    ).bind(bookId, user.userId, stars),
    env.DB.prepare(`${summaryQuery} WHERE book_id = ? GROUP BY book_id`).bind(user.userId, bookId),
  ]);
  const latest = aggregate.results[0];
  if (!latest) return json({ error: "Не удалось прочитать оценку." }, 503);
  return json({ rating: publicRating(latest) });
}
