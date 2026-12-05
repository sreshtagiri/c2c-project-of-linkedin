import type { z } from 'zod';
export const statuses: readonly ['Applied', 'Pending', 'Interview', 'Rejected'];
export interface SearchJob { title: string; company: string; location: string; country: string; type: string; description: string; skills?: string[]; experience_years?: number | null; salary_max?: number | null; is_demo?: boolean; }
export interface Filters { keyword?: string; usOnly?: boolean; location?: string; skills?: string; experience?: number | string; salary?: number | string; source?: string; }
export function matchesJob(job: SearchJob, filters?: Filters): boolean;
export function createSchemas(library: typeof z): { profile: z.ZodType; auth: z.ZodType; registration: z.ZodType; draft: z.ZodType; job: z.ZodType; status: z.ZodType };
