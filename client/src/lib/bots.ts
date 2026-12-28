import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "./api";

export interface Bot {
  id: string;
  name: string;
  widgetKey: string;
  allowedDomains: string[];
  dailyLimit: number;
  createdAt: string;
  updatedAt: string;
}

export interface BotInput {
  name: string;
  allowedDomains: string[];
  dailyLimit: number;
}

export const BOTS_KEY = ["bots"] as const;

export function useBots() {
  return useQuery({
    queryKey: BOTS_KEY,
    queryFn: async () => (await api<{ bots: Bot[] }>("GET", "/bots")).bots,
  });
}

export function useCreateBot() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: BotInput) => (await api<{ bot: Bot }>("POST", "/bots", input)).bot,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: BOTS_KEY }),
  });
}

export function useUpdateBot() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, input }: { id: string; input: Partial<BotInput> }) =>
      (await api<{ bot: Bot }>("PATCH", `/bots/${id}`, input)).bot,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: BOTS_KEY }),
  });
}

export function useDeleteBot() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api<void>("DELETE", `/bots/${id}`),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: BOTS_KEY }),
  });
}
