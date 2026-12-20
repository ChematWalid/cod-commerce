/**
 * The business's stored assignment settings no longer parse (a limit tightened since they were saved). Automatic
 * assignment skips the order rather than guess the settings; the merchant fixes them on the settings page.
 */
export class AssignmentSettingsInvalidError extends Error {
  constructor() {
    super('The stored assignment settings no longer parse');
    this.name = 'AssignmentSettingsInvalidError';
  }
}
