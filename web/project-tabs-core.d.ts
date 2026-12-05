// Types for web/project-tabs-core.js (T209 E), for the tests.
export type PageTab = 'overview' | 'plan' | 'build' | 'write' | 'ship' | 'people' | 'chats' | 'map' | 'workspace';
export const HOME_TABS: PageTab[];
export const PAGE_TABS: PageTab[];
export function normTab(name: unknown): PageTab | '';
export function projectKind(briefKind: string | null | undefined, hasWorkspace: boolean): 'doc' | 'code';
export function tabsFor(o?: { kind?: 'doc' | 'code'; owner?: boolean; workspace?: boolean; member?: boolean }): PageTab[];
export function pickTab(shown: string[], ...wants: unknown[]): string;
export function isHomeTab(name: string): boolean;
export function tabFromHash(hash: unknown): { id: number; tab: PageTab | '' } | null;
export function tabLink(id: number, tab?: string): string;
export function rememberKey(id: number): string;
export function mainAction(kind: string, nextKey?: string):
  | { key: 'build-next'; tab: 'build' }
  | { key: 'write-next'; tab: 'write' }
  | { key: 'brief-goal'; tab: 'plan' };
export function nextCard<C extends { id: number }>(data: { cards?: C[]; runs?: { taskId: number; state: string }[] } | null | undefined): C | null;
export function nextSection<S extends { stage: string }>(doc: { sections?: S[] } | null | undefined): S | null;
