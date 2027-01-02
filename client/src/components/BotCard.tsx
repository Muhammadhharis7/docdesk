import { AlertTriangle, FileText, Globe, Pencil, Trash2 } from "lucide-react";
import { Link } from "react-router-dom";
import type { Bot } from "../lib/bots";
import { CopyButton } from "./CopyButton";
import { Button } from "./ui";

const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: "medium" });

export function BotCard({ bot, onEdit, onDelete }: { bot: Bot; onEdit: () => void; onDelete: () => void }) {
  const testId = `bot-card-${bot.id}`;
  return (
    <article
      data-testid={testId}
      className="flex flex-col rounded-lg border border-slate-200 bg-white shadow-sm transition-[box-shadow,transform] duration-150 hover:-translate-y-0.5 hover:shadow-md"
    >
      <div className="flex-1 space-y-4 p-5">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h3 className="truncate text-lg font-semibold text-slate-900" data-testid={`${testId}-name`} title={bot.name}>
              {bot.name}
            </h3>
            <p className="text-xs text-slate-500">Created {dateFormat.format(new Date(bot.createdAt))}</p>
          </div>
          <span
            className="shrink-0 rounded-full bg-sky-50 px-2.5 py-1 text-xs font-medium text-sky-800"
            data-testid={`${testId}-daily-limit`}
          >
            {bot.dailyLimit.toLocaleString()} / day
          </span>
        </div>

        <div>
          <p className="mb-2 text-xs font-medium uppercase tracking-wider text-slate-500">Allowed domains</p>
          {bot.allowedDomains.length > 0 ? (
            <ul className="flex flex-wrap gap-1.5" data-testid={`${testId}-domains`}>
              {bot.allowedDomains.map((domain) => (
                <li
                  key={domain}
                  className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 font-mono text-xs text-slate-700"
                >
                  <Globe className="size-3 text-slate-400" aria-hidden />
                  {domain}
                </li>
              ))}
            </ul>
          ) : (
            <p
              className="inline-flex items-center gap-1.5 rounded-md bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-900"
              data-testid={`${testId}-no-domains`}
            >
              <AlertTriangle className="size-3.5" aria-hidden />
              No domains yet, so the widget is off everywhere
            </p>
          )}
        </div>

        <div>
          <p className="mb-2 text-xs font-medium uppercase tracking-wider text-slate-500">Widget key</p>
          <div className="flex items-center gap-2 rounded-md border border-slate-800 bg-slate-950 py-1 pl-3 pr-1">
            <code className="min-w-0 flex-1 truncate font-mono text-xs text-slate-200" data-testid={`${testId}-widget-key`}>
              {bot.widgetKey}
            </code>
            <CopyButton value={bot.widgetKey} label="Widget key" testId={`${testId}-copy-key-button`} />
          </div>
        </div>
      </div>

      <div className="flex gap-2 border-t border-slate-100 px-5 py-3">
        <Link
          to={`/bots/${bot.id}/documents`}
          data-testid={`${testId}-documents-link`}
          className="inline-flex h-8 items-center justify-center gap-2 rounded-md bg-slate-900 px-3 text-sm font-medium text-white transition-[background-color,transform] duration-150 hover:bg-slate-800 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 focus-visible:ring-offset-2"
        >
          <FileText className="size-3.5" aria-hidden />
          Documents
        </Link>
        <Button size="sm" variant="secondary" onClick={onEdit} data-testid={`${testId}-edit-button`}>
          <Pencil className="size-3.5" aria-hidden />
          Edit
        </Button>
        <Button
          size="sm"
          variant="ghost"
          onClick={onDelete}
          className="text-red-700 hover:bg-red-50 hover:text-red-800"
          data-testid={`${testId}-delete-button`}
        >
          <Trash2 className="size-3.5" aria-hidden />
          Delete
        </Button>
      </div>
    </article>
  );
}
