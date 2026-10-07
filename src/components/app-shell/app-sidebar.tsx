"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense } from "react";
import { ChartNoAxesColumn } from "lucide-react";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
  useSidebar,
} from "@/components/ui/sidebar";
import { NAVIGATION, isActive } from "./navigation";

export function AppSidebar() {
  return (
    <Sidebar collapsible="icon">
      <SidebarHeader>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton size="lg" asChild>
              <Link href="/">
                <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground">
                  <ChartNoAxesColumn className="size-4" />
                </span>
                <span className="grid leading-tight">
                  <span className="font-semibold">Agence Analyse</span>
                  <span className="text-xs text-muted-foreground">Suivi des agences</span>
                </span>
              </Link>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>
      <SidebarContent>
        {/* The active entry depends on the URL, which is only known at request time. */}
        <Suspense fallback={<NavigationMenu pathname={null} />}>
          <CurrentNavigationMenu />
        </Suspense>
      </SidebarContent>
      <SidebarFooter>
        <p className="px-2 text-xs text-muted-foreground group-data-[collapsible=icon]:hidden">
          Source : rapports Salesforce exportés en texte.
        </p>
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  );
}

function CurrentNavigationMenu() {
  return <NavigationMenu pathname={usePathname()} />;
}

function NavigationMenu({ pathname }: { pathname: string | null }) {
  const { isMobile, setOpenMobile } = useSidebar();
  return NAVIGATION.map((group) => (
    <SidebarGroup key={group.label}>
      <SidebarGroupLabel>{group.label}</SidebarGroupLabel>
      <SidebarMenu>
        {group.items.map((item) => (
          <SidebarMenuItem key={item.href}>
            <SidebarMenuButton asChild isActive={isActive(item.href, pathname)} tooltip={item.title}>
              <Link href={item.href} onClick={() => isMobile && setOpenMobile(false)}>
                <item.icon />
                <span>{item.title}</span>
              </Link>
            </SidebarMenuButton>
          </SidebarMenuItem>
        ))}
      </SidebarMenu>
    </SidebarGroup>
  ));
}
