import { page } from '$app/state';

/** Whether the signed-in account may change the plan. It only decides what to show: the server refuses the rest (hooks.server.ts). */
export const canEdit = (): boolean => !!page.data.user && !page.data.user.readOnly;
