import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ApiError, api } from "./api";

export interface User {
  id: string;
  email: string;
}

export interface Credentials {
  email: string;
  password: string;
}

export const ME_KEY = ["me"] as const;

/** Current user, or null when signed out. Network errors surface as query errors. */
export function useMe() {
  return useQuery({
    queryKey: ME_KEY,
    queryFn: async (): Promise<User | null> => {
      try {
        const { user } = await api<{ user: User }>("GET", "/auth/me");
        return user;
      } catch (error) {
        if (error instanceof ApiError && error.status === 401) return null;
        throw error;
      }
    },
    staleTime: 5 * 60 * 1000,
    retry: false,
  });
}

function useSessionStart() {
  const queryClient = useQueryClient();
  return (user: User) => {
    // Drop anything cached for a previous account before showing the new one.
    queryClient.clear();
    queryClient.setQueryData(ME_KEY, user);
  };
}

export function useLogin() {
  const start = useSessionStart();
  return useMutation({
    mutationFn: (input: Credentials) => api<{ user: User }>("POST", "/auth/login", input),
    onSuccess: ({ user }) => start(user),
  });
}

export function useRegister() {
  const start = useSessionStart();
  return useMutation({
    mutationFn: (input: Credentials) => api<{ user: User }>("POST", "/auth/register", input),
    onSuccess: ({ user }) => start(user),
  });
}

export function useLogout() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => api<void>("POST", "/auth/logout"),
    onSettled: () => {
      queryClient.clear();
      queryClient.setQueryData(ME_KEY, null);
    },
  });
}
