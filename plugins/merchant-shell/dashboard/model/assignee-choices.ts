/** A team member as the assignee filters list them. */
export interface MemberOption {
  readonly administratorId: string | null;
  readonly name: string | null;
  readonly email: string;
}

/**
 * Me and Unassigned, then each member who has signed in, named or else by email. Without a member list (an agent may
 * not read the team) the two built-ins are all there is, and they still work.
 */
export function assigneeChoicesOf(
  members: readonly MemberOption[] | undefined,
  builtIn: { readonly me: string; readonly none: string },
): readonly { readonly value: string; readonly label: string }[] {
  const listed = (members ?? []).flatMap((member) =>
    member.administratorId === null ? [] : [{ value: member.administratorId, label: member.name ?? member.email }],
  );
  return [{ value: 'me', label: builtIn.me }, { value: 'none', label: builtIn.none }, ...listed];
}
