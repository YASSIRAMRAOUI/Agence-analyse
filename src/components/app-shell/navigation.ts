import { FileSpreadsheet, LayoutDashboard, Package, Scale, Store, Target, Users, UsersRound, type LucideIcon } from "lucide-react";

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
    label: "Suivi",
    items: [
      { title: "Tableau de bord", href: "/", icon: LayoutDashboard },
      { title: "Agences", href: "/agences", icon: Store },
      { title: "Utilisateurs", href: "/utilisateurs", icon: Users },
      { title: "Forfaits", href: "/forfaits", icon: Package },
      { title: "Autres équipes", href: "/equipes", icon: UsersRound },
      { title: "Comparaison", href: "/comparaison", icon: Scale },
    ],
  },
  {
    label: "Données",
    items: [
      { title: "Objectifs", href: "/objectifs", icon: Target },
      { title: "Rapport quotidien", href: "/imports", icon: FileSpreadsheet },
    ],
  },
];

export function isActive(href: string, pathname: string | null): boolean {
  if (!pathname) return false;
  return href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`);
}
