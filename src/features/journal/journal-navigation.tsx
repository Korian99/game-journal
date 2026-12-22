import {
  ChartNoAxesCombined,
  Compass,
  Heart,
  Library,
  LogOut,
  Menu,
  Settings,
  Users,
  X,
  type LucideIcon,
} from "lucide-react";
import { menuViewOf, type JournalView } from "@/features/journal/journal-location";

/** The menu, in order. An entry with a `phoneLabel` is also in the phone's bar. */
const entries: {
  view: JournalView;
  label: string;
  phoneLabel?: string;
  Icon: LucideIcon;
}[] = [
  { view: "library", label: "Biblioteca", phoneLabel: "Biblioteca", Icon: Library },
  { view: "wishlist", label: "Lista de deseos", phoneLabel: "Deseos", Icon: Heart },
  { view: "friends", label: "Amigos", phoneLabel: "Amigos", Icon: Users },
  { view: "suggestions", label: "¿Qué juego ahora?", Icon: Compass },
  { view: "statistics", label: "Estadísticas", Icon: ChartNoAxesCombined },
  { view: "settings", label: "Configuración", Icon: Settings },
];
const phoneEntries = entries.filter(({ phoneLabel }) => phoneLabel);
const menuId = "journal-full-navigation";

/** Opens the full menu on narrow screens, where it starts hidden. */
export function MenuButton({
  open,
  onToggle,
}: {
  open: boolean;
  onToggle: () => void;
}) {
  return (
    <button
      className="icon-button mobile-only"
      aria-label="Abrir menú"
      aria-expanded={open}
      aria-controls={menuId}
      onClick={onToggle}
    >
      <Menu size={21} />
    </button>
  );
}

/** The side menu, and the bar at the foot of the screen on phones. */
export function JournalNavigation({
  view,
  memberName,
  discountedWishes,
  open,
  onOpenChange,
  onNavigate,
  onSignOut,
}: {
  view: JournalView;
  memberName: string;
  discountedWishes: number;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onNavigate: (view: JournalView) => void;
  onSignOut: () => void;
}) {
  const current = menuViewOf(view);
  return (
    <>
      <aside id={menuId} className={"sidebar " + (open ? "open" : "")}>
        <a href="/" className="brand">
          <span className="brand-icon">gj.</span>
          <span>Game Journal</span>
        </a>
        <button
          type="button"
          className="notebook-menu-close"
          aria-label="Cerrar menú"
          onClick={() => onOpenChange(false)}
        >
          <X size={20} aria-hidden="true" />
        </button>
        <nav aria-label="Navegación principal">
          {entries.map(({ view, label, Icon }) => (
            <button
              key={view}
              onClick={() => onNavigate(view)}
              className={view === current ? "active" : ""}
              aria-current={view === current ? "page" : undefined}
            >
              <Icon size={18} />
              {label}
              {view === "wishlist" && (
                <span className="nav-count" title="Juegos en descuento">
                  {discountedWishes}
                </span>
              )}
            </button>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <p>{memberName}</p>
          <button className="text-button" onClick={onSignOut}>
            <LogOut size={15} />
            Cerrar sesión
          </button>
        </div>
      </aside>
      {open && (
        <button
          type="button"
          className="notebook-menu-scrim"
          aria-label="Cerrar menú"
          onClick={() => onOpenChange(false)}
        />
      )}
      <nav className="notebook-bottom-nav" aria-label="Navegación móvil">
        {phoneEntries.map(({ view, phoneLabel, Icon }) => (
          <button
            key={view}
            type="button"
            aria-current={view === current ? "page" : undefined}
            onClick={() => onNavigate(view)}
          >
            <Icon size={20} aria-hidden="true" />
            <span>{phoneLabel}</span>
          </button>
        ))}
        <button
          type="button"
          aria-expanded={open}
          aria-controls={menuId}
          aria-current={
            phoneEntries.some(({ view }) => view === current) ? undefined : "page"
          }
          onClick={() => onOpenChange(!open)}
        >
          <Menu size={20} aria-hidden="true" />
          <span>Más</span>
        </button>
      </nav>
    </>
  );
}
