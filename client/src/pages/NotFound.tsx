import { Link } from "react-router-dom";
import { Logo } from "../components/Logo";

export default function NotFound() {
  return (
    <div className="flex min-h-dvh flex-col items-start justify-center gap-4 px-6 sm:items-center sm:text-center">
      <Logo />
      <h1 className="text-2xl font-bold text-slate-900">Page not found</h1>
      <p className="text-sm text-slate-600">The page you're looking for doesn't exist.</p>
      <Link to="/bots" className="text-sm font-medium text-sky-700 hover:underline" data-testid="not-found-home-link">
        Go to your bots
      </Link>
    </div>
  );
}
