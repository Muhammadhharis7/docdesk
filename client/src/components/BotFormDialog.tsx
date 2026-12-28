import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { ApiError, errorMessage } from "../lib/api";
import { type Bot, useCreateBot, useUpdateBot } from "../lib/bots";
import { parseDomains } from "../lib/domains";
import { Modal } from "./Modal";
import { Alert, Button, Field, Input, Textarea } from "./ui";

interface BotFormDialogProps {
  open: boolean;
  bot: Bot | null;
  onClose: () => void;
}

function BotForm({ bot, onClose }: { bot: Bot | null; onClose: () => void }) {
  const [name, setName] = useState(bot?.name ?? "");
  const [domains, setDomains] = useState(bot?.allowedDomains.join("\n") ?? "");
  const [dailyLimit, setDailyLimit] = useState(String(bot?.dailyLimit ?? 100));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const create = useCreateBot();
  const update = useUpdateBot();
  const pending = create.isPending || update.isPending;

  async function submit(event: FormEvent) {
    event.preventDefault();
    const limit = Number(dailyLimit);
    const clientErrors: Record<string, string> = {};
    if (!name.trim()) clientErrors.name = "Name is required";
    if (!Number.isInteger(limit) || limit < 1 || limit > 10_000) {
      clientErrors.dailyLimit = "Enter a whole number from 1 to 10,000";
    }
    setErrors(clientErrors);
    if (Object.keys(clientErrors).length > 0) return;

    const input = { name: name.trim(), allowedDomains: parseDomains(domains), dailyLimit: limit };
    try {
      if (bot) {
        await update.mutateAsync({ id: bot.id, input });
        toast.success("Bot updated");
      } else {
        await create.mutateAsync(input);
        toast.success("Bot created");
      }
      onClose();
    } catch (error) {
      const fieldErrors = error instanceof ApiError ? error.fieldErrors() : {};
      setErrors(Object.keys(fieldErrors).length > 0 ? fieldErrors : { _form: errorMessage(error) });
    }
  }

  return (
    <form onSubmit={submit} className="space-y-4" noValidate data-testid="bot-form">
      {errors._form && <Alert testId="bot-form-error">{errors._form}</Alert>}
      <Field id="bot-name" label="Bot name" error={errors.name}>
        <Input
          id="bot-name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={80}
          placeholder="e.g. Karachi Bakes support"
          invalid={Boolean(errors.name)}
          data-testid="bot-name-input"
          autoFocus
        />
      </Field>
      <Field
        id="bot-domains"
        label="Allowed domains"
        hint="One per line or comma-separated, e.g. shop.example.com. The widget only answers on these sites; leave empty to keep it off everywhere."
        error={errors.allowedDomains}
      >
        <Textarea
          id="bot-domains"
          rows={3}
          value={domains}
          onChange={(e) => setDomains(e.target.value)}
          placeholder={"example.com\nshop.example.com"}
          invalid={Boolean(errors.allowedDomains)}
          data-testid="bot-domains-input"
        />
      </Field>
      <Field id="bot-daily-limit" label="Daily chat limit" hint="Maximum customer questions per day (1–10,000)." error={errors.dailyLimit}>
        <Input
          id="bot-daily-limit"
          type="number"
          inputMode="numeric"
          min={1}
          max={10_000}
          value={dailyLimit}
          onChange={(e) => setDailyLimit(e.target.value)}
          invalid={Boolean(errors.dailyLimit)}
          data-testid="bot-daily-limit-input"
        />
      </Field>
      <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end">
        <Button variant="secondary" onClick={onClose} data-testid="bot-form-cancel-button">
          Cancel
        </Button>
        <Button type="submit" loading={pending} data-testid="bot-form-submit-button">
          {bot ? "Save changes" : "Create bot"}
        </Button>
      </div>
    </form>
  );
}

export function BotFormDialog({ open, bot, onClose }: BotFormDialogProps) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      testId="bot-form-dialog"
      title={bot ? "Edit bot" : "Create a bot"}
      description={bot ? "Changes apply to the widget immediately." : "Each bot has its own documents, widget key and limits."}
    >
      <BotForm key={bot?.id ?? "new"} bot={bot} onClose={onClose} />
    </Modal>
  );
}
