import { ArrowLeft, CheckCircle2, FileText, Loader2, RotateCw, Trash2, UploadCloud, XCircle } from "lucide-react";
import { useRef, useState, type DragEvent } from "react";
import { Link, useParams } from "react-router-dom";
import { toast } from "sonner";
import { Modal } from "../components/Modal";
import { Alert, Button, cn } from "../components/ui";
import { ApiError, errorMessage } from "../lib/api";
import { useBots } from "../lib/bots";
import {
  DEFAULT_LIMITS,
  type DocumentItem,
  type DocumentLimits,
  checkFile,
  formatBytes,
  useDeleteDocument,
  useDocuments,
  useRetryDocument,
  useUploadDocument,
} from "../lib/documents";

const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" });

function StatusBadge({ doc }: { doc: DocumentItem }) {
  const testId = `document-${doc.id}-status`;
  if (doc.status === "processing") {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-sky-50 px-2.5 py-1 text-xs font-medium text-sky-800" data-testid={testId}>
        <Loader2 className="size-3.5 animate-spin" aria-hidden />
        Processing
      </span>
    );
  }
  if (doc.status === "ready") {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-800" data-testid={testId}>
        <CheckCircle2 className="size-3.5" aria-hidden />
        Ready
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-red-50 px-2.5 py-1 text-xs font-medium text-red-800" data-testid={testId}>
      <XCircle className="size-3.5" aria-hidden />
      Failed
    </span>
  );
}

function UploadZone({ botId, limits }: { botId: string; limits: DocumentLimits }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const upload = useUploadDocument(botId);

  async function send(file: File) {
    const problem = checkFile(file, limits);
    if (problem) {
      toast.error(problem);
      return;
    }
    try {
      const doc = await upload.mutateAsync(file);
      if (doc.status === "failed") toast.error(`${doc.filename}: ${doc.error ?? "could not be processed"}`);
      else toast.success(`Uploaded ${doc.filename}. Indexing has started.`);
    } catch (error) {
      toast.error(errorMessage(error));
    }
  }

  function onDrop(event: DragEvent<HTMLLabelElement>) {
    event.preventDefault();
    setDragging(false);
    const file = event.dataTransfer.files[0];
    if (file && !upload.isPending) void send(file);
  }

  return (
    <label
      htmlFor="document-file-input"
      onDragOver={(event) => {
        event.preventDefault();
        setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={onDrop}
      data-testid="document-upload-zone"
      className={cn(
        "flex cursor-pointer flex-col items-center justify-center gap-3 rounded-lg border-2 border-dashed px-6 py-10 text-center transition-colors duration-150",
        dragging ? "border-sky-500 bg-sky-50" : "border-slate-300 bg-white hover:border-slate-400",
        upload.isPending && "pointer-events-none opacity-70",
      )}
    >
      {upload.isPending ? (
        <Loader2 className="size-7 animate-spin text-sky-600" aria-hidden />
      ) : (
        <UploadCloud className="size-7 text-slate-500" aria-hidden />
      )}
      <div>
        <p className="text-sm font-medium text-slate-900">
          {upload.isPending ? "Uploading and reading the file…" : "Drop a file here or click to choose"}
        </p>
        <p className="mt-1 text-xs text-slate-500" data-testid="document-upload-limits">
          PDF, TXT or MD · up to {limits.maxUploadMb} MB · one file at a time
        </p>
      </div>
      <input
        ref={inputRef}
        id="document-file-input"
        type="file"
        accept={limits.acceptedExtensions.join(",")}
        className="sr-only"
        disabled={upload.isPending}
        data-testid="document-file-input"
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (file) void send(file);
        }}
      />
    </label>
  );
}

function DocumentRow({ doc, botId, onDelete }: { doc: DocumentItem; botId: string; onDelete: () => void }) {
  const retry = useRetryDocument(botId);
  const testId = `document-${doc.id}`;
  const meta = [
    doc.fileType.toUpperCase(),
    formatBytes(doc.sizeBytes),
    doc.pageCount ? `${doc.pageCount} page${doc.pageCount === 1 ? "" : "s"}` : null,
    doc.status === "ready" ? `${doc.chunkCount} chunk${doc.chunkCount === 1 ? "" : "s"}` : null,
    dateFormat.format(new Date(doc.createdAt)),
  ].filter(Boolean);

  async function onRetry() {
    try {
      await retry.mutateAsync(doc.id);
      toast.success(`Retrying ${doc.filename}`);
    } catch (error) {
      toast.error(errorMessage(error));
    }
  }

  return (
    <li className="space-y-3 px-4 py-4 sm:px-5" data-testid={testId}>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 items-start gap-3">
          <span className="mt-0.5 rounded-md bg-slate-100 p-2 text-slate-600">
            <FileText className="size-4" aria-hidden />
          </span>
          <div className="min-w-0">
            <p className="truncate text-sm font-medium text-slate-900" title={doc.filename} data-testid={`${testId}-filename`}>
              {doc.filename}
            </p>
            <p className="text-xs text-slate-500" data-testid={`${testId}-meta`}>
              {meta.join(" · ")}
            </p>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-2 pl-11 sm:pl-0">
          <StatusBadge doc={doc} />
          {doc.retryable && (
            <Button size="sm" variant="secondary" onClick={onRetry} loading={retry.isPending} data-testid={`${testId}-retry-button`}>
              {!retry.isPending && <RotateCw className="size-3.5" aria-hidden />}
              Retry
            </Button>
          )}
          <Button
            size="sm"
            variant="ghost"
            onClick={onDelete}
            aria-label={`Delete ${doc.filename}`}
            className="text-red-700 hover:bg-red-50 hover:text-red-800"
            data-testid={`${testId}-delete-button`}
          >
            <Trash2 className="size-3.5" aria-hidden />
          </Button>
        </div>
      </div>
      {doc.status === "failed" && doc.error && (
        <p className="ml-11 rounded-md bg-red-50 px-3 py-2 text-xs text-red-800" data-testid={`${testId}-error`}>
          {doc.error}
        </p>
      )}
    </li>
  );
}

function DeleteDocumentDialog({ botId, doc, onClose }: { botId: string; doc: DocumentItem | null; onClose: () => void }) {
  const remove = useDeleteDocument(botId);

  async function confirm() {
    if (!doc) return;
    try {
      await remove.mutateAsync(doc.id);
      toast.success(`Deleted ${doc.filename}`);
      onClose();
    } catch (error) {
      toast.error(errorMessage(error));
    }
  }

  return (
    <Modal
      open={doc !== null}
      onClose={onClose}
      testId="delete-document-dialog"
      title="Delete this document?"
      description="The bot stops using its content right away. Its indexed chunks are deleted too."
    >
      <p className="truncate rounded-md bg-slate-100 px-3 py-2 text-sm font-medium text-slate-800" data-testid="delete-document-name">
        {doc?.filename}
      </p>
      <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button variant="secondary" onClick={onClose} data-testid="delete-document-cancel-button">
          Keep document
        </Button>
        <Button variant="danger" onClick={confirm} loading={remove.isPending} data-testid="delete-document-confirm-button">
          Delete document
        </Button>
      </div>
    </Modal>
  );
}

function ListSkeleton() {
  return (
    <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200 bg-white" data-testid="documents-loading" aria-busy="true">
      {[0, 1, 2].map((i) => (
        <li key={i} className="flex items-center gap-3 px-5 py-4">
          <div className="skeleton size-8" />
          <div className="flex-1 space-y-2">
            <div className="skeleton h-3.5 w-1/3" />
            <div className="skeleton h-3 w-1/2" />
          </div>
        </li>
      ))}
    </ul>
  );
}

export default function Documents() {
  const { botId = "" } = useParams();
  const bots = useBots();
  const documents = useDocuments(botId);
  const [deleting, setDeleting] = useState<DocumentItem | null>(null);

  const bot = bots.data?.find((item) => item.id === botId);
  const botMissing = (bots.isSuccess && !bot) || (documents.error instanceof ApiError && documents.error.status === 404);
  const limits = documents.data?.limits ?? DEFAULT_LIMITS;
  const list = documents.data?.documents ?? [];
  const showList = documents.isSuccess && !documents.isError;

  return (
    <div className="space-y-8">
      <header className="space-y-3">
        <Link
          to="/bots"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 transition-colors duration-150 hover:text-slate-900"
          data-testid="documents-back-link"
        >
          <ArrowLeft className="size-4" aria-hidden />
          All bots
        </Link>
        <div>
          <p className="text-xs font-medium uppercase tracking-wider text-sky-700" data-testid="documents-bot-name">
            {bot?.name ?? (bots.isPending ? "Loading…" : "Bot")}
          </p>
          <h1 className="mt-1 text-3xl font-bold text-slate-900 sm:text-4xl">Documents</h1>
          <p className="mt-2 max-w-xl text-sm text-slate-600">
            The bot answers only from these files. Each one is split into small passages and indexed for search.
          </p>
        </div>
      </header>

      {botMissing ? (
        <Alert testId="documents-bot-not-found">This bot doesn't exist or you don't have access to it.</Alert>
      ) : (
        <>
          <UploadZone botId={botId} limits={limits} />

          {documents.isPending && <ListSkeleton />}
          {documents.isError && (
            <Alert
              testId="documents-error"
              action={
                <Button size="sm" variant="secondary" onClick={() => void documents.refetch()} data-testid="documents-retry-load-button">
                  Retry
                </Button>
              }
            >
              Couldn't load documents. {errorMessage(documents.error)}
            </Alert>
          )}
          {showList && list.length === 0 && (
            <div className="rounded-lg border border-dashed border-slate-300 bg-white px-6 py-10 text-center" data-testid="documents-empty-state">
              <p className="text-sm font-medium text-slate-900">No documents yet</p>
              <p className="mt-1 text-sm text-slate-600">Upload your FAQ, menu, price list or policies to get started.</p>
            </div>
          )}
          {showList && list.length > 0 && (
            <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200 bg-white" data-testid="documents-list">
              {list.map((doc) => (
                <DocumentRow key={doc.id} doc={doc} botId={botId} onDelete={() => setDeleting(doc)} />
              ))}
            </ul>
          )}
        </>
      )}

      <DeleteDocumentDialog botId={botId} doc={deleting} onClose={() => setDeleting(null)} />
    </div>
  );
}
