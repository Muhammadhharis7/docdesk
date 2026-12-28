import { FileText, Languages, ShieldCheck } from "lucide-react";
import type { ReactNode } from "react";
import { Logo } from "./Logo";

const POINTS = [
  { icon: FileText, title: "Grounded in your documents", text: "Answers cite the PDF, TXT or Markdown page they came from." },
  { icon: Languages, title: "English and Roman Urdu", text: "“Delivery kitni der mein hoti hai?” gets the same quality answer." },
  { icon: ShieldCheck, title: "Honest when unsure", text: "Questions your docs don't cover are saved for you to answer." },
];

export function AuthLayout({ title, subtitle, children }: { title: string; subtitle: string; children: ReactNode }) {
  return (
    <div className="grid min-h-dvh lg:grid-cols-[1.1fr_1fr]">
      <section className="relative hidden overflow-hidden bg-slate-900 px-12 py-12 text-slate-100 lg:flex lg:flex-col lg:justify-between">
        <div
          aria-hidden
          className="pointer-events-none absolute -right-24 -top-24 size-96 rounded-full bg-sky-500/20 blur-3xl"
        />
        <Logo inverse />
        <div className="relative max-w-md space-y-8">
          <h1 className="text-4xl font-bold leading-tight text-white">
            A support desk that reads your docs, so you don't answer the same question twice.
          </h1>
          <ul className="space-y-5">
            {POINTS.map(({ icon: Icon, title, text }) => (
              <li key={title} className="flex gap-4">
                <span className="mt-0.5 rounded-md bg-slate-800 p-2 text-sky-400">
                  <Icon className="size-4" aria-hidden />
                </span>
                <span>
                  <span className="block text-sm font-semibold text-white">{title}</span>
                  <span className="block text-sm text-slate-400">{text}</span>
                </span>
              </li>
            ))}
          </ul>
        </div>
        <p className="relative text-xs text-slate-500">One script tag on your website. Your data stays per-bot.</p>
      </section>

      <section className="flex items-center justify-center px-4 py-10 sm:px-8">
        <div className="w-full max-w-sm animate-fade-up">
          <Logo className="mb-10 lg:hidden" />
          <h2 className="text-2xl font-bold text-slate-900">{title}</h2>
          <p className="mt-1.5 text-sm text-slate-600">{subtitle}</p>
          <div className="mt-8">{children}</div>
        </div>
      </section>
    </div>
  );
}
