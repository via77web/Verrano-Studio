"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Home, Clapperboard, Sparkles, FolderOpen, LayoutGrid, Film, Images, Palette, LayoutTemplate, Cpu, History, Gauge, Settings, Shield,
} from "lucide-react";
import { cn } from "@/lib/cn";

const ITEMS = [
  { href: "/", label: "Home", icon: Home, exact: true },
  { href: "/create", label: "Create Video", icon: Clapperboard },
  { href: "/create?mode=director", label: "AI Director", icon: Sparkles, match: "/director" },
  { href: "/projects", label: "Projects", icon: FolderOpen },
  { href: "/projects?open=storyboard", label: "Storyboard", icon: LayoutGrid, match: "/storyboard" },
  { href: "/projects?open=editor", label: "Video Editor", icon: Film, match: "/editor" },
  { href: "/media", label: "Media Library", icon: Images },
  { href: "/brand-kits", label: "Brand Kits", icon: Palette },
  { href: "/templates", label: "Templates", icon: LayoutTemplate },
  { href: "/models", label: "AI Models", icon: Cpu },
  { href: "/history", label: "Generation History", icon: History },
  { href: "/usage", label: "Usage and Credits", icon: Gauge },
  { href: "/settings", label: "Settings", icon: Settings },
];

export function StudioNav({ isAdmin, free = false }: { isAdmin: boolean; free?: boolean }) {
  const path = usePathname();
  const base = free ? ITEMS.filter((i) => i.href !== "/usage" && !i.href.includes("mode=director")) : ITEMS;
  const items = isAdmin ? [...base, { href: "/admin", label: "Administration", icon: Shield }] : base;
  return (
    <nav aria-label="Main" className="flex flex-col gap-px">
      {items.map(({ href, label, icon: Icon, ...rest }) => {
        const base = href.split("?")[0];
        const active = "exact" in rest && rest.exact ? path === base : ("match" in rest && rest.match ? path.endsWith(rest.match as string) : path.startsWith(base) && !href.includes("?"));
        return (
          <Link key={label} href={href}
            className={cn("group flex items-center gap-2.5 h-8 px-2.5 rounded-sm text-[13px] transition-colors",
              active ? "bg-ink-800 text-ink-100" : "text-ink-300 hover:text-ink-100 hover:bg-ink-850")}>
            <Icon className={cn("size-4 shrink-0", active ? "text-brass-500" : "text-ink-400 group-hover:text-ink-200")} strokeWidth={1.75} />
            <span className="truncate">{label}</span>
          </Link>
        );
      })}
    </nav>
  );
}
