import type { Workflows } from './answers';

/**
 * The id of the state `name` in the account's default workflow, or in all of them when none is marked so; null when it
 * is not there, or stands for more than one id, since a wrong state could send a parcel out.
 */
export function stateIdOf(workflows: Workflows, name: string): string | null {
  const defaults = workflows.filter(({ isDefault }) => isDefault === true);
  const states = (defaults.length > 0 ? defaults : workflows).flatMap((workflow) => workflow.states);
  const [id, ...others] = new Set(states.filter((state) => state.name === name).map((state) => state.id));
  return id === undefined || others.length > 0 ? null : id;
}
