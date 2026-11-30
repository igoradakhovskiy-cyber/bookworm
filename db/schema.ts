import { sql } from "drizzle-orm";
import { check, integer, primaryKey, sqliteTable, text } from "drizzle-orm/sqlite-core";

export const bookRatings = sqliteTable("book_ratings", {
  bookId: text("book_id").notNull(),
  voterId: text("voter_id").notNull(),
  stars: integer("stars").notNull(),
}, (table) => [
  primaryKey({ columns: [table.bookId, table.voterId] }),
  check("book_ratings_stars", sql`${table.stars} between 1 and 5`),
]);
