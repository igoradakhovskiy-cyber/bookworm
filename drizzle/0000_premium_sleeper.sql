CREATE TABLE `book_ratings` (
	`book_id` text NOT NULL,
	`voter_id` text NOT NULL,
	`stars` integer NOT NULL,
	PRIMARY KEY(`book_id`, `voter_id`),
	CONSTRAINT "book_ratings_stars" CHECK("book_ratings"."stars" between 1 and 5)
);
