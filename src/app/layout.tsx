import type { Metadata } from "next";
import Link from "next/link";
import { Geist, Geist_Mono } from "next/font/google";
import { Upload } from "lucide-react";
import { AppSidebar } from "@/components/app-shell/app-sidebar";
import { Providers } from "@/components/app-shell/providers";
import { ThemeToggle } from "@/components/app-shell/theme-toggle";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { SidebarInset, SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";
import "./globals.css";

const sans = Geist({ variable: "--font-sans", subsets: ["latin"] });
const mono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });

export const metadata: Metadata = {
  title: { default: "Agence Analyse", template: "%s · Agence Analyse" },
  description: "Suivi quotidien des ventes de mes agences.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="fr" suppressHydrationWarning className={`${sans.variable} ${mono.variable} antialiased`}>
      <body>
        <Providers>
          <SidebarProvider>
            <AppSidebar />
            {/* Beside the sidebar, the content may shrink: a wide table then scrolls in its own frame instead of widening the page. */}
            <SidebarInset className="min-w-0">
              <header className="sticky top-0 z-20 flex h-14 shrink-0 items-center gap-2 border-b bg-background/90 px-4 backdrop-blur">
                <SidebarTrigger className="-ml-1" />
                <Separator orientation="vertical" className="mr-1 data-[orientation=vertical]:h-4" />
                <span className="min-w-0 truncate text-sm font-medium md:hidden">Agence Analyse</span>
                <div className="ml-auto flex shrink-0 items-center gap-2">
                  <Button asChild size="sm" variant="outline">
                    <Link href="/imports" aria-label="Importer le rapport du jour">
                      <Upload data-icon="inline-start" />
                      <span className="hidden sm:inline">Rapport du jour</span>
                    </Link>
                  </Button>
                  <ThemeToggle />
                </div>
              </header>
              <main className="mx-auto flex w-full max-w-[1400px] flex-1 flex-col gap-6 p-4 md:p-6">{children}</main>
            </SidebarInset>
          </SidebarProvider>
        </Providers>
      </body>
    </html>
  );
}
