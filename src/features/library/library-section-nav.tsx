const librarySections = [
  { id: "games", href: "/?tab=library", label: "Biblioteca" },
  { id: "series", href: "/?tab=library&section=series", label: "Series" },
  { id: "history", href: "/?tab=journal", label: "Histórico" },
] as const;

const wishSections = [
  { id: "wishlist", href: "/?tab=wishlist", label: "Lista de deseos" },
  { id: "upcoming", href: "/?tab=upcoming", label: "Próximos" },
] as const;

type Section = (typeof librarySections)[number]["id"];
type WishSection = (typeof wishSections)[number]["id"];

function SectionNav<Id extends string>({
  label,
  sections,
  current,
  onNavigate,
}: {
  label: string;
  sections: readonly { id: Id; href: string; label: string }[];
  current: Id;
  onNavigate: (section: Id) => void;
}) {
  return (
    <nav className="library-section-nav" aria-label={label}>
      {sections.map(({ id, href, label }) => (
        <a
          key={id}
          href={href}
          aria-current={id === current ? "page" : undefined}
          onClick={(event) => {
            if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)
              return;
            event.preventDefault();
            onNavigate(id);
          }}
        >
          {label}
        </a>
      ))}
    </nav>
  );
}

export function LibrarySectionNav(props: {
  current: Section;
  onNavigate: (section: Section) => void;
}) {
  return <SectionNav label="Secciones de Biblioteca" sections={librarySections} {...props} />;
}

/** Lista de deseos and Próximos share one menu entry, like Biblioteca's sections. */
export function WishSectionNav(props: {
  current: WishSection;
  onNavigate: (section: WishSection) => void;
}) {
  return <SectionNav label="Secciones de Lista de deseos" sections={wishSections} {...props} />;
}
