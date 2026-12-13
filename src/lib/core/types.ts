import type { ISODate } from './dates.ts';

export type Kind = 'task' | 'milestone' | 'buffer';
export type Workload = 'normal' | 'high' | 'very_high';
export type Track = 'conference' | 'journal' | 'both';
export type Visibility = 'public' | 'internal';

export const KINDS: Kind[] = ['task', 'milestone', 'buffer'];
export const WORKLOADS: Workload[] = ['normal', 'high', 'very_high'];
export const TRACKS: Track[] = ['conference', 'journal', 'both'];
export const WORKLOAD_LABEL: Record<Workload, string> = { normal: 'Normal', high: 'High', very_high: 'Very high' };
export const WORKLOAD_WEIGHT: Record<Workload, number> = { normal: 1, high: 2, very_high: 3 };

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
};

/** Number of muted pastel phase colours available (--p0 … --p{n-1}). */
export const PHASE_COLORS = 10;

export const isMilestone = (t: Pick<Task, 'kind'>): boolean => t.kind === 'milestone';
export const isScheduled = (t: Pick<Task, 'start' | 'end'>): t is { start: ISODate; end: ISODate } =>
	t.start !== null && t.end !== null;
