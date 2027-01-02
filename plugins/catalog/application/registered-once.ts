export class RegisteredOnce<Part> {
  private registered: Part | undefined;

  constructor(private readonly what: string) {}

  register(part: Part): void {
    if (this.registered !== undefined) throw new Error(`${this.what} is already registered`);
    this.registered = part;
  }

  current(): Part | undefined {
    return this.registered;
  }
}
