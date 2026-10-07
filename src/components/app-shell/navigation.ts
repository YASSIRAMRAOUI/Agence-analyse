import { ClipboardList, LayoutDashboard, Store, Upload, Users, type LucideIcon } from "lucide-react";

export interface NavItem {
  title: string;
  href: string;
  icon: LucideIcon;
}

export interface NavGroup {
  label: string;
  items: NavItem[];
}

/** Sidebar entries. A new tab = a route folder under src/app + an entry here. */
export const NAVIGATION: NavGroup[] = [
  {
    label: "Analyse",
    items: [
      { title: "Tableau de bord", href: "/", icon: LayoutDashboard },
      { title: "Agences", href: "/agences", icon: Store },
      { title: "Vendeurs", href: "/vendeurs", icon: Users },
      { title: "Commandes", href: "/commandes", icon: ClipboardList },
    ],
  },
  {
    label: "Données",
    items: [{ title: "Imports", href: "/imports", icon: Upload }],
  },
];

export function isActive(href: string, pathname: string | null): boolean {
  if (!pathname) return false;
  return href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`);
}
