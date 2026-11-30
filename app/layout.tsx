import type { Metadata } from "next";
import "./bookworm.css";

export const metadata: Metadata = {
  title: "Bookworm — книжный клуб",
  description: "Книги, которые предлагали и читали в нашем клубе.",
  icons: {
    icon: "/favicon.svg",
    shortcut: "/favicon.svg",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="ru">
      <body>{children}</body>
    </html>
  );
}
