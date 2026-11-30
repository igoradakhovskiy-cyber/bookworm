"use client";

import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { BookOpen, Check, Copy, Download, Search, Star, X } from "lucide-react";
import type { Book, Rating } from "../lib/catalog";
import coverInventory from "../lib/cover-inventory.json";

type View = Book["status"];
type RatingPhase = "loading" | "ready" | "error";
type DateField = "proposalDates" | "pollDates";
const pageSize = 12;
const dateFormatter = new Intl.DateTimeFormat("ru-RU", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const ratingFormatter = new Intl.NumberFormat("ru-RU", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const heroBookIds = ["monday", "crawdads", "lessons"];
const covers = new Set(coverInventory);

function labelDate(value: string) {
  return dateFormatter.format(new Date(`${value}T00:00:00Z`)).replace(/ г\.$/, "");
}

function normal(text: string) {
  return text.toLocaleLowerCase("ru").replaceAll("ё", "е").trim();
}

function voteWord(value: number) {
  const tens = value % 100;
  if (tens >= 11 && tens <= 14) return "оценок";
  if (value % 10 === 1) return "оценка";
  return [2, 3, 4].includes(value % 10) ? "оценки" : "оценок";
}

function Cover({ book, featured = false, priority = false }: { book: Book; featured?: boolean; priority?: boolean }) {
  const [broken, setBroken] = useState(false);
  const missing = broken || !covers.has(book.id);
  return (
    <div className={`cover${missing ? " cover-missing" : ""}`}>
      {missing ? (
        <div className="cover-placeholder">
          <BookOpen aria-hidden="true" size={21} strokeWidth={1.4} />
          <span>{book.title}</span>
          <em>Обложка недоступна</em>
        </div>
      ) : (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={`/covers/${book.id}.jpg`}
          alt={featured ? "" : `Обложка книги «${book.title}»`}
          loading={featured || priority ? "eager" : "lazy"}
          decoding="async"
          onError={() => setBroken(true)}
        />
      )}
    </div>
  );
}

function CopyBook({ book, description }: { book: Book; description: string }) {
  const [result, setResult] = useState<"copy" | "done" | "error">("copy");
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
  async function copy() {
    const text = `«${book.title}»\n${book.author}\n\n${description}`;
    try {
      await navigator.clipboard.writeText(text);
      setResult("done");
    } catch {
      const selection = document.createElement("textarea");
      selection.value = text;
      selection.className = "copy-buffer";
      document.body.appendChild(selection);
      selection.select();
      try { setResult(document.execCommand("copy") ? "done" : "error"); }
      catch { setResult("error"); }
      finally { selection.remove(); }
    }
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setResult("copy"), 2600);
  }
  return (
    <button className="copy-button" type="button" onClick={copy} aria-live="polite">
      {result === "done" ? <Check size={17} aria-hidden /> : <Copy size={17} aria-hidden />}
      {result === "done" ? "Скопировано" : result === "error" ? "Повторить копирование" : "Скопировать для чата"}
    </button>
  );
}

function RatingControl({ rating, canVote, phase, busy, vote, title }: {
  rating?: Rating;
  canVote: boolean;
  phase: RatingPhase;
  busy: boolean;
  vote: (stars: number) => void;
  title: string;
}) {
  const [hovered, setHovered] = useState(0);
  const marked = hovered || rating?.mine || 0;
  const label = rating?.votes
    ? `${ratingFormatter.format(rating.average)} · ${rating.votes} ${voteWord(rating.votes)}`
    : phase === "error" ? "Рейтинг недоступен" : phase === "ready" ? "Пока без оценок" : "Загрузка оценок";
  return (
    <div className="rating">
      <div className="rating-heading">
        <span className="rating-average"><Star size={14} fill="currentColor" aria-hidden />{label}</span>
        {rating?.mine && <span className="rating-yours">Ваша · {rating.mine}/5</span>}
      </div>
      {phase === "ready" && !canVote ? (
        <a className="login-link" href="/signin-with-chatgpt?return_to=%2F%3Fview%3Dread" target="_top">Войти, чтобы оценить</a>
      ) : (
        <div className="star-row" role="group" aria-label={`Оценить «${title}»`} onMouseLeave={() => setHovered(0)}>
          {[1, 2, 3, 4, 5].map((value) => (
            <button key={value} type="button" aria-label={`Поставить ${value} из 5`} title={`${value} из 5`}
              aria-pressed={rating?.mine === value} className={value <= marked ? "star active" : "star"}
              disabled={!canVote || phase !== "ready" || busy}
              onMouseEnter={() => setHovered(value)} onFocus={() => setHovered(value)} onBlur={() => setHovered(0)}
              onClick={() => vote(value)}>
              <Star size={21} fill={value <= marked ? "currentColor" : "none"} strokeWidth={1.65} aria-hidden />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function Downloads({ book }: { book: Book }) {
  return (
    <div className="downloads">
      {book.files.length ? (
        <ul aria-label="Скачать книгу">
          {book.files.map((file) => (
            <li key={file.url}>
              <a href={file.url} download={file.filename} aria-label={`Скачать «${book.title}», ${file.format}, ${file.language}`}>
                <Download size={15} aria-hidden />
                {file.format} <abbr title={file.language === "UA" ? "Українська" : "Русский"}>{file.language}</abbr>
              </a>
            </li>
          ))}
        </ul>
      ) : <p>В экспорте нет файла</p>}
    </div>
  );
}

function BookCard({ book, dateField, priority, rating, canVote, phase, busy, vote, annotationIndex, readerId, readerOpen, toggleReader }: {
  book: Book; priority: boolean; rating?: Rating; canVote: boolean; phase: RatingPhase;
  busy: boolean; dateField: DateField; vote: (stars: number) => void;
  annotationIndex: number; readerId: string; readerOpen: boolean; toggleReader: (trigger: HTMLButtonElement) => void;
}) {
  const isRead = book.status === "read";
  const isUnfinished = book.status === "unfinished";
  const dates = [...book[dateField]].reverse();
  const annotation = book.annotations[annotationIndex];
  const description = annotation?.text ?? book.summary;
  const canOpenReader = book.annotations.length > 1 || (!!annotation && (description.length > 150 || description.split("\n").length > 3));
  const visibleDescription = canOpenReader && description.length > 320
    ? `${description.slice(0, 320).replace(/\s+\S*$/u, "")}…`
    : description;
  return (
    <article className="book-card">
      <div className="book-stage"><Cover book={book} priority={priority} /></div>
      <div className="book-body">
        <div className="book-meta">
          {isRead ? (
            book.readContext ?? (book.readDate ? `Обсудили ${labelDate(book.readDate)}` : "Прочитано в клубе")
          ) : isUnfinished ? (
            book.readDate ? `Выбрали ${labelDate(book.readDate)} · не дочитали` : "Не дочитали"
          ) : dates.length === 1 ? (
            <time dateTime={dates[0]}>{labelDate(dates[0])}</time>
          ) : (
            <details className="poll-dates">
              <summary>
                <time dateTime={dates[0]}>{labelDate(dates[0])}</time>
                <span aria-label={`Ещё дат: ${dates.length - 1}`}>+{dates.length - 1}</span>
              </summary>
              <ul aria-label="Другие даты">
                {dates.slice(1).map((date) => <li key={date}><time dateTime={date}>{labelDate(date)}</time></li>)}
              </ul>
            </details>
          )}
        </div>
        <header className="book-heading">
          <h3>{book.title}</h3>
          <p className="book-author">{book.author}</p>
        </header>
        <div className="book-description">
          {!annotation && <span className="summary-source">Описание из таблицы</span>}
          <p className={canOpenReader ? "book-summary summary-preview" : "book-summary"}>{visibleDescription}</p>
          {canOpenReader && (
            <button type="button" className="description-toggle" aria-expanded={readerOpen} aria-haspopup="dialog"
              aria-controls={readerOpen ? readerId : undefined} onClick={(event) => toggleReader(event.currentTarget)}>
              Читать описание
            </button>
          )}
        </div>
        <div className="book-actions">
          {isRead ? <>
            <RatingControl rating={rating} title={book.title} canVote={canVote} phase={phase} busy={busy} vote={vote} />
            <Downloads book={book} />
          </> : isUnfinished ? <Downloads book={book} /> : <CopyBook key={annotationIndex} book={book} description={description} />}
        </div>
      </div>
    </article>
  );
}

function BookReader({ book, id, annotationIndex, selectAnnotation, close }: {
  book: Book; id: string; annotationIndex: number; selectAnnotation: (index: number) => void; close: () => void;
}) {
  const closeButton = useRef<HTMLButtonElement>(null);
  const description = book.annotations[annotationIndex]?.text ?? book.summary;

  useEffect(() => {
    closeButton.current?.focus({ preventScroll: true });
  }, [book.id]);

  useEffect(() => {
    function handleEscape(event: KeyboardEvent) {
      if (event.key === "Escape" && !event.defaultPrevented) {
        event.preventDefault();
        close();
      }
    }
    document.addEventListener("keydown", handleEscape);
    return () => document.removeEventListener("keydown", handleEscape);
  }, [close]);

  return (
    <aside id={id} className="book-reader" role="dialog" aria-labelledby={`${id}-title`}>
      <header className="reader-header">
        <div className="reader-cover" aria-hidden="true"><Cover key={book.id} book={book} priority /></div>
        <div className="reader-heading">
          <h2 id={`${id}-title`}>{book.title}</h2>
          <p className="book-author">{book.author}</p>
        </div>
        <button className="reader-close" type="button" aria-label="Закрыть описание" onClick={close} ref={closeButton}>
          <X size={21} aria-hidden />
        </button>
      </header>
      <div className="reader-body" key={book.id} role="region" aria-label="Полное описание" tabIndex={0}>
        {book.annotations.length > 1 && (
          <label className="annotation-choice">
            <span>Описание из предложения</span>
            <select value={annotationIndex} onChange={(event) => selectAnnotation(Number(event.currentTarget.value))}>
              {book.annotations.map((item, index) => (
                <option key={index} value={index}>{item.dates.map(labelDate).join(" · ")}</option>
              ))}
            </select>
          </label>
        )}
        <p className="book-summary reader-description">{description}</p>
      </div>
      {book.status === "candidate" && (
        <footer className="reader-footer"><CopyBook key={`${book.id}-${annotationIndex}`} book={book} description={description} /></footer>
      )}
    </aside>
  );
}

export function Bookworm({ books, initialView }: { books: Book[]; initialView: View }) {
  const [view, setView] = useState(initialView);
  const [query, setQuery] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [dateField, setDateField] = useState<DateField>("proposalDates");
  const [visible, setVisible] = useState(pageSize);
  const [phase, setPhase] = useState<RatingPhase>("loading");
  const [retry, setRetry] = useState(0);
  const [ratings, setRatings] = useState<Record<string, Rating>>({});
  const [canVote, setCanVote] = useState(false);
  const [busy, setBusy] = useState<string[]>([]);
  const [announcement, setAnnouncement] = useState("");
  const [readerBook, setReaderBook] = useState<Book | null>(null);
  const [annotationIndices, setAnnotationIndices] = useState<Record<string, number>>({});
  const readerId = useId();
  const readerTrigger = useRef<HTMLButtonElement | null>(null);
  const inflight = useRef(new Set<string>());
  const invalidDates = !!(from && to && from > to);
  const filtered = useMemo(() => {
    const terms = normal(query).split(/\s+/).filter(Boolean);
    return books.filter((book) => {
      if (book.status !== view) return false;
      if (view === "candidate" && (invalidDates || !book[dateField].some((date) => (!from || from <= date) && (!to || date <= to)))) return false;
      const searchable = normal(`${book.title} ${book.author}`);
      return terms.every((term) => searchable.includes(term));
    }).sort((a, b) => {
      const aDate = view !== "candidate" ? a.readDate ?? "" : a[dateField].at(-1) ?? "";
      const bDate = view !== "candidate" ? b.readDate ?? "" : b[dateField].at(-1) ?? "";
      return bDate.localeCompare(aDate) || a.title.localeCompare(b.title, "ru");
    });
  }, [books, dateField, from, invalidDates, query, to, view]);

  useEffect(() => {
    if (!announcement) return;
    const timer = setTimeout(() => setAnnouncement(""), 4200);
    return () => clearTimeout(timer);
  }, [announcement]);

  useEffect(() => {
    if (view !== "read") return;
    const controller = new AbortController();
    fetch("/api/ratings", { signal: controller.signal, cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) throw new Error("ratings error");
        const result: { ratings: Record<string, Rating>; canVote: boolean } = await response.json();
        return result;
      })
      .then((result) => {
        if (controller.signal.aborted) return;
        setRatings(result.ratings);
        setCanVote(result.canVote);
        setPhase("ready");
      })
      .catch(() => { if (!controller.signal.aborted) setPhase("error"); });
    return () => controller.abort();
  }, [retry, view]);

  const closeReader = useCallback(() => {
    setReaderBook(null);
    readerTrigger.current?.focus({ preventScroll: true });
    readerTrigger.current = null;
  }, []);

  function toggleReader(book: Book, trigger: HTMLButtonElement) {
    if (readerBook?.id === book.id) {
      closeReader();
    } else {
      readerTrigger.current = trigger;
      setReaderBook(book);
    }
  }

  function selectView(next: View) {
    if (next === view) return;
    setReaderBook(null);
    readerTrigger.current = null;
    setVisible(pageSize);
    setView(next);
    setPhase("loading");
    const url = new URL(window.location.href);
    if (next === "candidate") url.searchParams.delete("view");
    else url.searchParams.set("view", next);
    window.history.replaceState(null, "", url);
  }

  async function rate(book: Book, stars: number) {
    if (inflight.current.has(book.id)) return;
    inflight.current.add(book.id);
    setBusy([...inflight.current]);
    setAnnouncement("");
    try {
      const response = await fetch("/api/ratings", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ bookId: book.id, stars }),
      });
      if (!response.ok) throw new Error("rating save error");
      const { rating }: { rating: Rating } = await response.json();
      setRatings((old) => ({ ...old, [book.id]: rating }));
      setAnnouncement(`Оценка для «${book.title}» сохранена.`);
    } catch {
      setAnnouncement("Оценка не сохранилась. Попробуйте ещё раз.");
    } finally {
      inflight.current.delete(book.id);
      setBusy([...inflight.current]);
    }
  }

  function reset() {
    setQuery("");
    setFrom("");
    setTo("");
    setVisible(pageSize);
  }

  const featured = heroBookIds.map((id) => books.find((book) => book.id === id)).filter((book): book is Book => !!book);
  const countRead = books.filter((book) => book.status === "read").length;
  const countUnfinished = books.filter((book) => book.status === "unfinished").length;
  const countCandidate = books.filter((book) => book.status === "candidate").length;
  return (
    <>
      <a className="skip-link" href="#catalog">К каталогу</a>
      <header className="masthead shell">
        <a className="brand" href="/" aria-label="Bookworm, главная"><span className="brand-mark" aria-hidden><BookOpen size={22} strokeWidth={1.65} /></span>Bookworm</a>
        <span className="archive-years">Архив клуба <b>2023–2026</b></span>
      </header>
      <main>
        <section className="hero shell" aria-labelledby="hero-title">
          <div className="hero-copy">
            <h1 id="hero-title">Книжная полка клуба</h1>
            <p>Вернитесь к книгам из голосований или оцените то, что уже прочитали вместе.</p>
          </div>
          <div className="hero-library" aria-hidden="true">
            {featured.map((book, index) => <div className={`hero-book hero-book-${index}`} key={book.id}><Cover book={book} featured /></div>)}
          </div>
        </section>

        <section id="catalog" className="catalog shell" aria-label="Каталог книг">
          <nav className="view-switch" aria-label="Разделы каталога">
            <button type="button" aria-pressed={view === "candidate"} onClick={() => selectView("candidate")}>Не выбраны <span>{countCandidate}</span></button>
            <button type="button" aria-pressed={view === "read"} onClick={() => selectView("read")}>Прочитаны <span>{countRead}</span></button>
            <button type="button" aria-pressed={view === "unfinished"} onClick={() => selectView("unfinished")}>Не дочитали <span>{countUnfinished}</span></button>
          </nav>
          <div className="catalog-intro">
            <div>
              <h2>{view === "candidate" ? "Книги из голосований" : view === "read" ? "Прочитанное клубом" : "Выбрали, но не дочитали"}</h2>
              {view === "read" && <p>Поставьте от одной до пяти звёзд. Свою оценку можно изменить.</p>}
              {view === "unfinished" && <p>Эти книги победили в голосовании, но клуб не закончил их читать. Файлы остались, если захочется вернуться.</p>}
            </div>
            <span className="result-count" aria-live="polite">Показано {Math.min(filtered.length, visible)} из {filtered.length}</span>
          </div>
          <form className="filters" role="search" onSubmit={(event) => event.preventDefault()}>
            <label className="search-field">
              <span>Поиск книги</span>
              <div className="input-wrap">
                <Search size={19} aria-hidden />
                <input type="search" value={query} placeholder="Название или автор" onChange={(event) => { setQuery(event.target.value); setVisible(pageSize); }} />
              </div>
            </label>
            {view === "candidate" && (
              <fieldset className="date-fields">
                <legend>Даты</legend>
                <div>
                  <select aria-label="Тип даты" value={dateField}
                    onChange={(event) => { setDateField(event.currentTarget.value === "pollDates" ? "pollDates" : "proposalDates"); setVisible(pageSize); }}>
                    <option value="proposalDates">Когда предложили</option>
                    <option value="pollDates">Когда голосовали</option>
                  </select>
                  <label><span>С</span><input type="date" aria-label="Дата с" value={from} onInput={(event) => { setFrom(event.currentTarget.value); setVisible(pageSize); }} /></label>
                  <label><span>По</span><input type="date" aria-label="Дата по" value={to} onInput={(event) => { setTo(event.currentTarget.value); setVisible(pageSize); }} /></label>
                </div>
              </fieldset>
            )}
            {(query || (view === "candidate" && (from || to))) && (
              <button type="button" className="reset-button" onClick={reset}><X size={16} aria-hidden />Сбросить</button>
            )}
          </form>
          {view === "read" && phase === "error" && <button className="more-button rating-retry" onClick={() => { setPhase("loading"); setRetry((value) => value + 1); }}>Повторить загрузку оценок</button>}
          {filtered.length ? (
            <div className="book-grid">
              {filtered.slice(0, visible).map((book, i) => (
                <BookCard key={book.id} book={book} dateField={dateField} priority={i < 4} rating={ratings[book.id]} canVote={canVote}
                  phase={phase} busy={busy.includes(book.id)} vote={(value) => rate(book, value)}
                  annotationIndex={annotationIndices[book.id] ?? 0} readerId={readerId} readerOpen={readerBook?.id === book.id}
                  toggleReader={(trigger) => toggleReader(book, trigger)} />
              ))}
            </div>
          ) : (
            <div className="empty">
              <BookOpen size={30} aria-hidden />
              <p>{view === "candidate" && invalidDates ? "Дата начала должна быть раньше даты окончания." : "По этому запросу книг нет."}</p>
              <button className="more-button" type="button" onClick={reset}>Сбросить фильтры</button>
            </div>
          )}
          {visible < filtered.length && <div className="more-row"><button type="button" className="more-button" onClick={() => setVisible((value) => value + pageSize)}>Показать ещё книги</button></div>}
        </section>
      </main>
      <footer className="footer shell"><a className="brand footer-brand" href="/">Bookworm</a><span>Книжный клуб</span></footer>
      <div className={announcement ? "rating-toast" : "announcer"} role="status">{announcement}</div>
      {readerBook && (
        <BookReader book={readerBook} id={readerId} annotationIndex={annotationIndices[readerBook.id] ?? 0} close={closeReader}
          selectAnnotation={(index) => setAnnotationIndices((current) => ({ ...current, [readerBook.id]: index }))} />
      )}
    </>
  );
}
