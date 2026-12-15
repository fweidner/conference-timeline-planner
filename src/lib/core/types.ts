import type { ISODate } from './dates.ts';

export type Kind = 'task' | 'milestone' | 'buffer';
/** 1 light · 2 low · 3 medium · 4 high · 5 very high */
export type Workload = 1 | 2 | 3 | 4 | 5;
export type Track = 'conference' | 'journal' | 'both';
export type Visibility = 'public' | 'internal';

export const KINDS: Kind[] = ['task', 'milestone', 'buffer'];
export const WORKLOADS: Workload[] = [1, 2, 3, 4, 5];
export const TRACKS: Track[] = ['conference', 'journal', 'both'];
export const WORKLOAD_LABEL: Record<Workload, string> = { 1: '1 · Light', 2: '2 · Low', 3: '3 · Medium', 4: '4 · High', 5: '5 · Very high' };
/** Hours of work a task takes on each day it runs, per level (the workload key). */
export type WorkloadHours = Record<Workload, number>;
/** The key until an admin changes it (Admin → Plan settings). */
export const WORKLOAD_HOURS: WorkloadHours = { 1: 1, 2: 2, 3: 4, 4: 6, 5: 8 };
/** From this level up a task shows as a crunch on the timeline. */
export const WORKLOAD_HIGH: Workload = 4;
export const WORKLOAD_DEFAULT: Workload = 3;
/** A level, or an old value ('normal' | 'high' | 'very_high' from snapshots, the change log or files); anything else is medium. */
export function toWorkload(v: unknown): Workload {
	const n = typeof v === 'string' && /^\s*[1-5]\s*$/.test(v) ? Number(v) : v;
	if (typeof n === 'number' && WORKLOADS.includes(n as Workload)) return n as Workload;
	if (v === 'very_high') return 5;
	if (v === 'high') return 4;
	return WORKLOAD_DEFAULT;
}

export type ChecklistItem = { text: string; done: boolean };
export type Link = { label: string; url: string };

/** Every N weeks from the task's first occurrence until `until` (inclusive). */
export type Recurrence = {
	everyWeeks: number;
	until: ISODate;
	/** Occurrence start dates removed from the series (detached or deleted). */
	exceptions?: ISODate[];
};

export type MessageTemplate = {
	subject: string;
	body: string;
	/** Placeholder values as rendered when the text was last copied: `{{date:t063}}` → "30 May 2027". */
	copiedValues?: Record<string, string> | null;
	copiedAt?: string | null;
};

export type Handoff = {
	direction: 'out' | 'in';
	counterpart: string;
	what: string;
};

export type Task = {
	id: string;
	kind: Kind;
	title: string;
	phaseId: number;
	start: ISODate | null;
	end: ISODate | null;
	notes: string | null;
	pcsNote: string | null;
	workload: Workload;
	track: Track;
	done: boolean;
	sort: number;
	durationLocked: boolean;
	pinned: boolean;
	visibility: Visibility | null;
	aoe: boolean;
	roles: string[];
	checklist: ChecklistItem[];
	links: Link[];
	recurrence: Recurrence | null;
	messageTemplate: MessageTemplate | null;
	handoff: Handoff | null;
	reviewFlags: string[];
	sourceRow: number | null;
	version: number;
	updatedAt: string;
	updatedBy: number | null;
};

/** Fields a user may change through the editor (dates go through the rescheduling engine). */
export const EDITABLE_FIELDS = [
	'kind',
	'title',
	'phaseId',
	'notes',
	'pcsNote',
	'workload',
	'track',
	'done',
	'sort',
	'durationLocked',
	'pinned',
	'visibility',
	'aoe',
	'roles',
	'checklist',
	'links',
	'recurrence',
	'messageTemplate',
	'handoff',
	'reviewFlags'
] as const satisfies readonly (keyof Task)[];
export type EditableField = (typeof EDITABLE_FIELDS)[number];
export const DATE_FIELDS = ['start', 'end'] as const;
export type TaskPatch = Partial<Pick<Task, EditableField | 'start' | 'end'>>;

export type Dependency = { id: number; from: string; to: string; lag: number };

export type Phase = { id: number; name: string; color: number; sort: number; isHandoff: boolean };
export type Role = { code: string; name: string; description: string | null; color: string; sort: number };
/** Colours offered for roles: Okabe–Ito, colour-blind safe, plus wine (checked against the others with a simulator). Admins can also pick any other colour. */
export const ROLE_PALETTE = [
	{ name: 'blue', color: '#0072B2' },
	{ name: 'sky blue', color: '#56B4E9' },
	{ name: 'green', color: '#009E73' },
	{ name: 'yellow', color: '#F0E442' },
	{ name: 'orange', color: '#E69F00' },
	{ name: 'vermilion', color: '#D55E00' },
	{ name: 'pink', color: '#CC79A7' },
	{ name: 'wine', color: '#882255' }
] as const;
/** Role code → colour, as the role chips use it. */
export const roleColorMap = (roles: Pick<Role, 'code' | 'color'>[]): Record<string, string> => Object.fromEntries(roles.map((r) => [r.code, r.color]));

export type Holiday = {
	id: number;
	name: string;
	tradition: string;
	start: ISODate;
	end: ISODate;
	approximate: boolean;
	kind: 'holiday' | 'observance';
	note: string | null;
};

export type ConferenceType = 'submission' | 'notification' | 'conference';
export type OtherConference = {
	id: number;
	name: string;
	type: ConferenceType;
	start: ISODate;
	end: ISODate;
	url: string | null;
	note: string | null;
};

export type Plan = {
	id: number;
	name: string;
	anchorTaskId: string | null;
	confStart: ISODate | null;
	confEnd: ISODate | null;
};

export type PlanData = {
	plan: Plan;
	phases: Phase[];
	roles: Role[];
	tasks: Task[];
	deps: Dependency[];
	holidays: Holiday[];
	conferences: OtherConference[];
	workloadHours: WorkloadHours;
};

/** Number of muted pastel phase colours available (--p0 … --p{n-1}). */
export const PHASE_COLORS = 10;

export const isMilestone = (t: Pick<Task, 'kind'>): boolean => t.kind === 'milestone';
export const isScheduled = (t: Pick<Task, 'start' | 'end'>): t is { start: ISODate; end: ISODate } =>
	t.start !== null && t.end !== null;
