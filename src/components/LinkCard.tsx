import type { LinkItem } from "@/data/profile";

export default function LinkCard({ link }: { link: LinkItem }) {
  return (
    // 클릭 수를 정확히 세기 위해 미리 불러오기를 하는 next/link 대신 a 태그를 쓴다
    <a
      href={`/go/${link.id}`}
      target="_blank"
      rel="noopener"
      className="block rounded-2xl border border-border bg-surface px-5 py-4 text-center transition-colors hover:border-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
    >
      <span className="block font-semibold">{link.title}</span>
      <span className="block text-sm text-muted">
        {new URL(link.url).hostname.replace(/^www\./, "")}
      </span>
    </a>
  );
}
