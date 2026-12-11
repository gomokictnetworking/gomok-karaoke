"use client";

import type {
  AdjustDirection,
  PendingApprovalDTO,
  QueueEntryDTO,
  SongDTO,
  SongVersionDTO,
  YouTubeVideoResultDTO,
} from "@gomok/shared";
import { api } from "./api";

/** Every operator-facing queue mutation, one thin wrapper per real backend route. */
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

  // Performance controls (persisted on the queue row, so the display picks them up from its snapshot).
  selectVersion: (id: string, songVersionId: string) => api.post<QueueEntryDTO>(`/api/queue/${id}/version`, { songVersionId }),
  keyShift: (id: string, direction: AdjustDirection) => api.post<QueueEntryDTO>(`/api/queue/${id}/key-shift`, { direction }),
  tempo: (id: string, direction: AdjustDirection) => api.post<QueueEntryDTO>(`/api/queue/${id}/tempo`, { direction }),
  guideVocal: (id: string, enabled: boolean) => api.post<QueueEntryDTO>(`/api/queue/${id}/guide-vocal`, { enabled }),

  // Stage flow + rotation.
  callSinger: (id: string) => api.post<QueueEntryDTO>(`/api/queue/${id}/call`),
  cancelCall: (id: string) => api.post(`/api/queue/${id}/cancel-call`),
  hold: (id: string) => api.post(`/api/queue/${id}/hold`),
  releaseHold: (id: string) => api.post(`/api/queue/${id}/release-hold`),

  // Venue-wide panic control.
  emergencyStop: () => api.post("/api/queue/emergency-stop"),
  resumeOperation: () => api.post("/api/queue/resume-operation"),
};

export const approvalActions = {
  list: () => api.get<{ pending: PendingApprovalDTO[] }>("/api/admin/pending-approvals").then((r) => r.pending),
  approve: (id: string) => api.post<QueueEntryDTO>(`/api/admin/pending-approvals/${id}/approve`),
  reject: (id: string, reason?: string) => api.post(`/api/admin/pending-approvals/${id}/reject`, reason ? { reason } : {}),
};

export const songLookup = {
  versions: (songId: string) => api.get<{ versions: SongVersionDTO[] }>(`/api/admin/songs/${songId}/versions`).then((r) => r.versions),
  youtubeSearch: (q: string) =>
    api.get<{ enabled: boolean; results: YouTubeVideoResultDTO[] }>(`/api/songs/youtube-search?q=${encodeURIComponent(q)}`),
  youtubePick: (videoId: string) => api.post<{ song: SongDTO }>("/api/songs/youtube-pick", { videoId }).then((r) => r.song),
};
