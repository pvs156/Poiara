/** The store searches for a part, labelled as what they are. */
export function SearchLinks({ links }: { links: { label: string; url: string }[] }) {
  return (
    <span className="src-links">
      Search (not an approved listing):{" "}
      {links.map((l, i) => (
        <span key={l.url}>
          {i > 0 && " · "}
          <a href={l.url} target="_blank" rel="noreferrer">
            {l.label}
          </a>
        </span>
      ))}
    </span>
  );
}
