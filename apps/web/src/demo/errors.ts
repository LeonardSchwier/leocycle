export class DemoError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
  }
}
