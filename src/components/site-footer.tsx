import Link from "next/link";

/** The foot of every page: the privacy page is always one tap away. */
export function SiteFooter() {
  return (
    <footer className="mx-auto w-full max-w-md px-4 pb-6">
      <Link href="/privacy" className="inline-flex h-touch min-w-touch items-center justify-center text-small text-ink-2 underline underline-offset-2 hover:text-ink">Privacy</Link>
    </footer>
  );
}
