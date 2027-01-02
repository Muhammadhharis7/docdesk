import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "./api";

export type DocumentStatus = "processing" | "ready" | "failed";

export interface DocumentItem {
  id: string;
  botId: string;
  filename: string;
  fileType: "pdf" | "txt" | "md";
  sizeBytes: number;
  status: DocumentStatus;
  error: string | null;
  retryable: boolean;
  chunkCount: number;
  pageCount: number | null;
  createdAt: string;
  updatedAt: string;
}

export interface DocumentLimits {
  maxUploadMb: number;
  acceptedExtensions: string[];
}

interface DocumentListResponse {
  documents: DocumentItem[];
  limits: DocumentLimits;
}

export const DEFAULT_LIMITS: DocumentLimits = { maxUploadMb: 5, acceptedExtensions: [".pdf", ".txt", ".md", ".markdown"] };

export const documentsKey = (botId: string) => ["bots", botId, "documents"] as const;

export function useDocuments(botId: string) {
  return useQuery({
    queryKey: documentsKey(botId),
    queryFn: () => api<DocumentListResponse>("GET", `/bots/${botId}/documents`),
    // Poll while anything is still being indexed; stop once all are ready/failed.
    refetchInterval: (query) =>
      query.state.data?.documents.some((doc) => doc.status === "processing") ? 3000 : false,
  });
}

/** Returns an error message, or null when the file passes the client-side checks. */
export function checkFile(file: File, limits: DocumentLimits): string | null {
  const name = file.name.toLowerCase();
  if (!limits.acceptedExtensions.some((ext) => name.endsWith(ext))) {
    return "Only PDF, TXT and MD files are supported.";
  }
  if (file.size === 0) return "This file is empty.";
  if (file.size > limits.maxUploadMb * 1024 * 1024) return `File is larger than ${limits.maxUploadMb} MB.`;
  return null;
}

export function useUploadDocument(botId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (file: File) => {
      const form = new FormData();
      form.append("file", file);
      return (await api<{ document: DocumentItem }>("POST", `/bots/${botId}/documents`, form)).document;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: documentsKey(botId) }),
  });
}

export function useRetryDocument(botId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (docId: string) => api<{ document: DocumentItem }>("POST", `/bots/${botId}/documents/${docId}/retry`),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: documentsKey(botId) }),
  });
}

export function useDeleteDocument(botId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (docId: string) => api<void>("DELETE", `/bots/${botId}/documents/${docId}`),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: documentsKey(botId) }),
  });
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
