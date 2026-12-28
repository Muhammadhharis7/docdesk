import { Bot as BotIcon, LogOut, Menu, X } from "lucide-react";
import { useState } from "react";
import { NavLink, Outlet, useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { useLogout, useMe } from "../lib/auth";
import { Logo } from "./Logo";
import { cn } from "./ui";

const NAV_ITEMS = [{ to: "/bots", label: "Bots", icon: BotIcon, testId: "nav-bots-link" }];

function NavItems({ onNavigate }: { onNavigate?: () => void }) {
  return (
    <nav className="space-y-1" aria-label="Main">
      {NAV_ITEMS.map(({ to, label, icon: Icon, testId }) => (
        <NavLink
          key={to}
          to={to}
          onClick={onNavigate}
          data-testid={testId}
          className={({ isActive }) =>
            cn(
              "flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium transition-colors duration-150",
              isActive ? "bg-slate-900 text-white" : "text-slate-600 hover:bg-slate-100 hover:text-slate-900",
            )
          }
        >
          <Icon className="size-4" aria-hidden />
          {label}
        </NavLink>
      ))}
    </nav>
  );
}

function UserBlock() {
  const me = useMe();
  const logout = useLogout();
  const navigate = useNavigate();

  async function signOut() {
    try {
      await logout.mutateAsync();
    } catch {
      toast.error("Sign-out request failed, but you've been signed out on this device.");
    }
    navigate("/login", { replace: true });
  }

  return (
    <div className="space-y-3 border-t border-slate-200 pt-4">
      <p className="truncate px-3 text-xs text-slate-500" data-testid="current-user-email" title={me.data?.email}>
        {me.data?.email}
      </p>
      <button
        type="button"
        onClick={signOut}
        disabled={logout.isPending}
        data-testid="sign-out-button"
        className="flex w-full items-center gap-3 rounded-md px-3 py-2 text-sm font-medium text-slate-600 transition-colors duration-150 hover:bg-slate-100 hover:text-slate-900 disabled:opacity-60"
      >
        <LogOut className="size-4" aria-hidden />
        Sign out
      </button>
    </div>
  );
}

export function AppLayout() {
  const [menuOpen, setMenuOpen] = useState(false);

  return (
    <div className="flex min-h-dvh flex-col md:flex-row">
      <aside className="sticky top-0 hidden h-dvh w-60 shrink-0 flex-col justify-between border-r border-slate-200 bg-white px-3 py-6 md:flex">
        <div className="space-y-8">
          <Logo className="px-3" />
          <NavItems />
        </div>
        <UserBlock />
      </aside>

      <header className="sticky top-0 z-40 border-b border-slate-200 bg-white/90 backdrop-blur md:hidden">
        <div className="flex items-center justify-between px-4 py-3">
          <Logo />
          <button
            type="button"
            onClick={() => setMenuOpen((open) => !open)}
            aria-expanded={menuOpen}
            aria-label={menuOpen ? "Close menu" : "Open menu"}
            data-testid="mobile-menu-button"
            className="rounded-md p-2 text-slate-700 transition-colors duration-150 hover:bg-slate-100"
          >
            {menuOpen ? <X className="size-5" aria-hidden /> : <Menu className="size-5" aria-hidden />}
          </button>
        </div>
        {menuOpen && (
          <div className="animate-fade-up space-y-4 border-t border-slate-200 px-3 py-4" data-testid="mobile-menu">
            <NavItems onNavigate={() => setMenuOpen(false)} />
            <UserBlock />
          </div>
        )}
      </header>

      <main className="w-full flex-1 px-4 py-6 sm:px-8 sm:py-10">
        <div className="mx-auto max-w-6xl animate-fade-up">
          <Outlet />
        </div>
      </main>
    </div>
  );
}
