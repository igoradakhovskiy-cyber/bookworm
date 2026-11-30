import source from "./catalog-data.json";

export type BookFile = {
  url: string;
  filename: string;
  format: string;
  language: string;
  size: number;
};

export type Book = {
  id: string;
  title: string;
  author: string;
  summary: string;
  annotations: { text: string; dates: string[] }[];
  status: "candidate" | "read" | "unfinished";
  proposalDates: string[];
  pollDates: string[];
  readDate: string | null;
  readContext: string | null;
  files: BookFile[];
};

export type Rating = {
  votes: number;
  average: number;
  mine: number | null;
};

export const books = source as Book[];
