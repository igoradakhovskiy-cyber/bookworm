import { Bookworm } from "./bookworm";
import { books } from "../lib/catalog";

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ view?: string }>;
}) {
  const { view } = await searchParams;
  return <Bookworm books={books} initialView={view === "read" ? "read" : "candidate"} />;
}
