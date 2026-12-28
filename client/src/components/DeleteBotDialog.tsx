import { toast } from "sonner";
import { errorMessage } from "../lib/api";
import { type Bot, useDeleteBot } from "../lib/bots";
import { Modal } from "./Modal";
import { Button } from "./ui";

export function DeleteBotDialog({ bot, onClose }: { bot: Bot | null; onClose: () => void }) {
  const remove = useDeleteBot();

  async function confirm() {
    if (!bot) return;
    try {
      await remove.mutateAsync(bot.id);
      toast.success(`Deleted “${bot.name}”`);
      onClose();
    } catch (error) {
      toast.error(errorMessage(error));
    }
  }

  return (
    <Modal
      open={bot !== null}
      onClose={onClose}
      testId="delete-bot-dialog"
      title="Delete this bot?"
      description="Its widget stops working right away. This cannot be undone."
    >
      <p className="rounded-md bg-slate-100 px-3 py-2 text-sm font-medium text-slate-800" data-testid="delete-bot-name">
        {bot?.name}
      </p>
      <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button variant="secondary" onClick={onClose} data-testid="delete-bot-cancel-button">
          Keep bot
        </Button>
        <Button variant="danger" onClick={confirm} loading={remove.isPending} data-testid="delete-bot-confirm-button">
          Delete bot
        </Button>
      </div>
    </Modal>
  );
}
