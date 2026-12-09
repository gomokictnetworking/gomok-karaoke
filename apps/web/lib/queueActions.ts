"use client";

import type { QueueEntryDTO } from "@gomok/shared";
import { api } from "./api";

export const queueActions = {
  reorder: (id: string, direction: "UP" | "DOWN") => api.post(`/api/queue/${id}/reorder`, { direction }),
  move: (id: string, targetIndex: number) => api.post(`/api/queue/${id}/move`, { targetIndex }),
  start: (id: string) => api.post<QueueEntryDTO>(`/api/queue/${id}/start`),
  complete: (id: string) => api.post(`/api/queue/${id}/complete`),
  skip: (id: string) => api.post(`/api/queue/${id}/skip`),
  noShow: (id: string) => api.post(`/api/queue/${id}/no-show`),
  remove: (id: string) => api.delete(`/api/queue/${id}`),
  replay: (id: string) => api.post<QueueEntryDTO>(`/api/queue/${id}/replay`),
  manualAdd: (songId: string, singerName: string, tableCode?: string | null) =>
    api.post<QueueEntryDTO>("/api/queue/manual", { songId, singerName, tableCode }),
};
