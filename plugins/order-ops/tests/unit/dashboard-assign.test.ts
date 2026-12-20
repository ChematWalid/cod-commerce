import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  ASSIGN_OUTCOMES,
  ASSIGNEE_STATES,
  ASSIGNMENT_HOWS,
  ASSIGNMENT_REASONS,
  type AssignmentSummaryMember,
  assignRequestSchema,
  ORDER_BULK_MAX,
} from '@cod/shared';
import { describe, expect, it } from 'vitest';
import {
  assignBodyOf,
  assignTallyOf,
  canAssignOf,
  isTargetRefused,
  MEMBER_HINTS,
  OUTCOME_LABEL_IDS,
  pickableMembers,
  shownOutcomesOf,
  UNASSIGN_CHOICE,
} from '../../dashboard/model/assign';
import { fitsBulk } from '../../dashboard/model/bulk-status';
import type { OrderDetailDto } from '../../dashboard/order-detail/dto';
import {
  assignmentPanelOf,
  HOW_MESSAGE_IDS,
  REASON_PRESENTATION,
  UNKNOWN_HOW_ID,
  UNKNOWN_REASON_ID,
} from '../../dashboard/order-detail/model/assignment';

const catalogue = (language: 'en' | 'ar'): string =>
  readFileSync(join(__dirname, `../../dashboard/i18n/${language}.po`), 'utf8');
const EN = catalogue('en');
const AR = catalogue('ar');

/** The English words of a catalogue id, read from the `.po` the dashboard ships. */
const englishOf = (id: string): string | undefined => new RegExp(`msgid "${id}"\\nmsgstr "([^"]*)"`, 'u').exec(EN)?.[1];

const member = (administratorId: string, state: AssignmentSummaryMember['state'], name: string | null) =>
  ({ administratorId, memberId: `m${administratorId}`, name, openOrders: 2, maxOpenOrders: 5, state }) as const;

const ORDER = {
  assigneeId: '7',
  people: [
    { id: '7', name: 'Yacine' },
    { id: '9', name: 'Amina' },
  ],
  assignment: {
    how: 'manual',
    reason: 'manual',
    ruleId: null,
    hops: 0,
    flagged: false,
    assignedAt: '2026-12-20T10:00:00.000Z',
    history: [
      {
        at: '2026-12-20T10:00:00.000Z',
        fromAssigneeId: null,
        toAssigneeId: '7',
        how: 'manual',
        reason: 'manual',
        actorKind: 'staff',
        actorId: '9',
      },
    ],
  },
} as unknown as OrderDetailDto;

describe('the reason map', () => {
  it('words every shared reason code, in both languages', () => {
    expect(Object.keys(REASON_PRESENTATION).toSorted()).toEqual([...ASSIGNMENT_REASONS].toSorted());
    for (const { messageId } of Object.values(REASON_PRESENTATION)) {
      expect(EN).toContain(`msgid "${messageId}"`);
      expect(AR).toContain(`msgid "${messageId}"`);
    }
  });

  it('words every way an assignee is set, and the unknown ones', () => {
    expect(Object.keys(HOW_MESSAGE_IDS).toSorted()).toEqual([...ASSIGNMENT_HOWS].toSorted());
    for (const id of [...Object.values(HOW_MESSAGE_IDS), UNKNOWN_HOW_ID, UNKNOWN_REASON_ID]) {
      expect(EN).toContain(`msgid "${id}"`);
      expect(AR).toContain(`msgid "${id}"`);
    }
  });

  it('reads an automatic even hand-out as "Automatically: evenly"', () => {
    const auto = {
      ...ORDER,
      assignment: {
        ...ORDER.assignment,
        how: 'auto',
        reason: 'evenly',
        history: [
          { ...ORDER.assignment.history[0], how: 'auto', reason: 'evenly', actorKind: 'system', actorId: null },
        ],
      },
    } as unknown as OrderDetailDto;

    const { headline } = assignmentPanelOf(auto);

    expect(englishOf(headline?.messageId ?? '')).toBe('Automatically: evenly');
    expect(headline?.byActor).toBe(false);
  });

  it('names who made a manual change, from the people on the page', () => {
    const view = assignmentPanelOf(ORDER);

    expect(view.headline).toMatchObject({ byActor: true, actor: 'Amina' });
    expect(view.assignee).toEqual({ name: 'Yacine' });
    expect(view.history[0]).toMatchObject({ from: null, to: { name: 'Yacine' }, howId: HOW_MESSAGE_IDS.manual });
  });

  it('never shows a code the page does not know', () => {
    const odd = {
      ...ORDER,
      assignment: {
        ...ORDER.assignment,
        reason: 'from-the-future',
        history: [{ ...ORDER.assignment.history[0], how: 'telepathy', reason: 'from-the-future' }],
      },
    } as unknown as OrderDetailDto;

    const view = assignmentPanelOf(odd);

    expect(view.headline?.messageId).toBe(UNKNOWN_REASON_ID);
    expect(view.history[0]?.reason.messageId).toBe(UNKNOWN_REASON_ID);
    expect(view.history[0]?.howId).toBe(UNKNOWN_HOW_ID);
  });

  it('reads an order never assigned as nobody, with no headline', () => {
    const fresh = {
      ...ORDER,
      assigneeId: null,
      assignment: { how: null, reason: null, ruleId: null, hops: 0, flagged: false, assignedAt: null, history: [] },
    } as unknown as OrderDetailDto;

    expect(assignmentPanelOf(fresh)).toMatchObject({ assignee: null, headline: null, history: [] });
  });

  it('keeps a person the page has no name for as someone, not as nobody', () => {
    const stranger = { ...ORDER, people: [] } as unknown as OrderDetailDto;

    expect(assignmentPanelOf(stranger).assignee).toEqual({ name: null });
  });
});

describe('the assign picker', () => {
  const MEMBERS = [
    member('1', 'eligible', 'Amina'),
    member('2', 'paused', 'Yacine'),
    member('3', 'at-limit', 'Samir'),
    member('4', 'inactive', 'Karim'),
    member('5', 'eligible', null),
  ];

  it('leaves the inactive out and keeps the paused and the full ones selectable', () => {
    expect(pickableMembers(MEMBERS, '').map((one) => one.administratorId)).toEqual(['1', '2', '3', '5']);
  });

  it('narrows by the name, ignoring case and spaces around the text', () => {
    expect(pickableMembers(MEMBERS, '  yAC ').map((one) => one.administratorId)).toEqual(['2']);
  });

  it('hints a paused or full member, and no other state, with words in both languages', () => {
    expect(MEMBER_HINTS.eligible).toBeUndefined();
    expect(Object.keys(MEMBER_HINTS).toSorted()).toEqual([...ASSIGNEE_STATES].toSorted());
    for (const hint of [MEMBER_HINTS.paused, MEMBER_HINTS['at-limit']]) {
      for (const id of [hint?.stateId ?? '', hint?.hintId ?? '']) {
        expect(EN).toContain(`msgid "${id}"`);
        expect(AR).toContain(`msgid "${id}"`);
      }
    }
  });

  it('builds a body the API schema accepts, null for Unassign', () => {
    const ids = ['1111111111111111111', '1111111111111111112'];

    expect(assignRequestSchema.parse(assignBodyOf(ids, '4242'))).toEqual({ orderIds: ids, assigneeId: '4242' });
    expect(assignRequestSchema.parse(assignBodyOf(ids, UNASSIGN_CHOICE)).assigneeId).toBeNull();
  });

  it('offers Assign to managers only, and for at most the bulk cap of rows', () => {
    expect(canAssignOf(new Set(['orders.edit', 'orders.view-all', 'team.members.view']))).toBe(true);
    // The picker lists members from the summary, which needs team.members.view (D4419, as the detail's assign).
    expect(canAssignOf(new Set(['orders.edit', 'orders.view-all']))).toBe(false);
    expect(canAssignOf(new Set(['orders.edit']))).toBe(false);
    expect(canAssignOf(new Set(['orders.view-all']))).toBe(false);
    expect(fitsBulk(1)).toBe(true);
    expect(fitsBulk(ORDER_BULK_MAX + 1)).toBe(false);
  });

  it('tells a refused target (422) from other failures', () => {
    expect(isTargetRefused({ status: 422 })).toBe(true);
    expect(isTargetRefused({ status: 403 })).toBe(false);
    expect(isTargetRefused(new Error('x'))).toBe(false);
  });
});

describe('the bulk assign result', () => {
  const RESULT = {
    results: [
      { orderId: 'a', outcome: 'assigned' },
      { orderId: 'b', outcome: 'assigned' },
      { orderId: 'c', outcome: 'unchanged' },
      { orderId: 'd', outcome: 'refused' },
      { orderId: 'e', outcome: 'not-found' },
      { orderId: 'f', outcome: 'failed' },
    ],
  } as const;

  it('counts each outcome, failed included, and keeps the unassigned ones to retry', () => {
    const tally = assignTallyOf(RESULT);

    expect(tally.counts).toEqual({ assigned: 2, unchanged: 1, refused: 1, 'not-found': 1, failed: 1 });
    expect(tally.retryIds).toEqual(['d', 'e', 'f']);
  });

  it('lists Assigned always and any other outcome only when it happened', () => {
    expect(shownOutcomesOf(assignTallyOf({ results: [{ orderId: 'a', outcome: 'assigned' }] }))).toEqual(['assigned']);
    expect(shownOutcomesOf(assignTallyOf({ results: [] }))).toEqual(['assigned']);
    expect(shownOutcomesOf(assignTallyOf(RESULT))).toEqual([...ASSIGN_OUTCOMES]);
  });

  it('words every outcome in both languages', () => {
    expect(Object.keys(OUTCOME_LABEL_IDS).toSorted()).toEqual([...ASSIGN_OUTCOMES].toSorted());
    for (const id of Object.values(OUTCOME_LABEL_IDS)) {
      expect(EN).toContain(`msgid "${id}"`);
      expect(AR).toContain(`msgid "${id}"`);
    }
  });
});
