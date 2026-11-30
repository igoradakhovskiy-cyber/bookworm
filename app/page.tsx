import { Bookworm } from "./bookworm";
import { books } from "../lib/catalog";

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ view?: string }>;
}) {
  const { view } = await searchParams;
  const initialView = view === "read" || view === "unfinished" ? view : "candidate";
  return <Bookworm books={books} initialView={initialView} />;
}
