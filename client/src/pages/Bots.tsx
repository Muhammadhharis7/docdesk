import { Bot as BotIcon, Plus } from "lucide-react";
import { useState } from "react";
import { BotCard } from "../components/BotCard";
import { BotFormDialog } from "../components/BotFormDialog";
import { DeleteBotDialog } from "../components/DeleteBotDialog";
import { Alert, Button } from "../components/ui";
import { errorMessage } from "../lib/api";
import { type Bot, useBots } from "../lib/bots";

function SkeletonGrid() {
  return (
    <div className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3" data-testid="bots-loading" aria-busy="true">
      {[0, 1, 2].map((i) => (
        <div key={i} className="space-y-4 rounded-lg border border-slate-200 bg-white p-5">
          <div className="skeleton h-5 w-2/3" />
          <div className="skeleton h-3 w-1/3" />
          <div className="skeleton h-6 w-full" />
          <div className="skeleton h-8 w-full" />
        </div>
      ))}
    </div>
  );
}

function EmptyState({ onCreate }: { onCreate: () => void }) {
  return (
    <div
      className="flex flex-col items-start gap-4 rounded-lg border border-dashed border-slate-300 bg-white px-6 py-12 sm:items-center sm:text-center"
      data-testid="bots-empty-state"
    >
      <span className="rounded-lg bg-slate-900 p-3 text-sky-400">
        <BotIcon className="size-6" aria-hidden />
      </span>
      <div>
        <h2 className="text-lg font-semibold text-slate-900">No support bots yet</h2>
        <p className="mt-1 max-w-md text-sm text-slate-600">
          A bot holds one business's documents and powers the chat widget on their website. Create one to get started.
        </p>
      </div>
      <Button onClick={onCreate} data-testid="bots-empty-create-button">
        <Plus className="size-4" aria-hidden />
        Create your first bot
      </Button>
    </div>
  );
}

function Stat({ label, value, testId }: { label: string; value: string; testId: string }) {
  return (
    <div className="rounded-lg border border-slate-200 bg-white px-4 py-3">
      <p className="text-xs font-medium uppercase tracking-wider text-slate-500">{label}</p>
      <p className="mt-1 font-heading text-2xl font-bold text-slate-900" data-testid={testId}>
        {value}
      </p>
    </div>
  );
}

export default function Bots() {
  const bots = useBots();
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Bot | null>(null);
  const [deleting, setDeleting] = useState<Bot | null>(null);

  const openCreate = () => {
    setEditing(null);
    setFormOpen(true);
  };
  const openEdit = (bot: Bot) => {
    setEditing(bot);
    setFormOpen(true);
  };

  const list = bots.data ?? [];
  const showData = !bots.isPending && !bots.isError;

  return (
    <div className="space-y-8">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-medium uppercase tracking-wider text-sky-700">Workspace</p>
          <h1 className="mt-1 text-3xl font-bold text-slate-900 sm:text-4xl">Support bots</h1>
          <p className="mt-2 max-w-xl text-sm text-slate-600">
            Each bot answers only from its own documents and only on the domains you allow.
          </p>
        </div>
        <Button onClick={openCreate} data-testid="create-bot-button" className="self-start sm:self-auto">
          <Plus className="size-4" aria-hidden />
          New bot
        </Button>
      </header>

      {showData && list.length > 0 && (
        <section className="grid grid-cols-2 gap-3 sm:grid-cols-3" aria-label="Summary">
          <Stat label="Bots" value={String(list.length)} testId="stat-total-bots" />
          <Stat
            label="Daily capacity"
            value={list.reduce((sum, b) => sum + b.dailyLimit, 0).toLocaleString()}
            testId="stat-daily-capacity"
          />
          <Stat
            label="Live domains"
            value={String(new Set(list.flatMap((b) => b.allowedDomains)).size)}
            testId="stat-live-domains"
          />
        </section>
      )}

      {bots.isPending && <SkeletonGrid />}
      {bots.isError && (
        <Alert
          testId="bots-error"
          action={
            <Button size="sm" variant="secondary" onClick={() => void bots.refetch()} data-testid="bots-retry-button">
              Retry
            </Button>
          }
        >
          Couldn't load your bots. {errorMessage(bots.error)}
        </Alert>
      )}
      {showData && list.length === 0 && <EmptyState onCreate={openCreate} />}
      {showData && list.length > 0 && (
        <div className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3" data-testid="bots-grid">
          {list.map((bot) => (
            <BotCard key={bot.id} bot={bot} onEdit={() => openEdit(bot)} onDelete={() => setDeleting(bot)} />
          ))}
        </div>
      )}

      <BotFormDialog open={formOpen} bot={editing} onClose={() => setFormOpen(false)} />
      <DeleteBotDialog bot={deleting} onClose={() => setDeleting(null)} />
    </div>
  );
}
