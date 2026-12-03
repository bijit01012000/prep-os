export const MAX_REMINDER: number;
export function remQKey(topicId: string, qid: string): string;
export function remUKey(topicId: string, unitId: string): string;
export function cleanReminder(s: unknown): string;
export function cardRemKey(card: { id: string; type: string; topic: string; anchor?: string } | null | undefined): string;
export function reminderOf(notes: Record<string, { md: string }> | undefined, key: string): string;
export function topicReminders(notes: Record<string, { md: string }> | undefined, topicId: string): { key: string; kind: 'q' | 'u'; id: string; text: string }[];
