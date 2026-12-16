// The Node test environment has no workerd module. Supply only its base class.
export class DurableObject {
  constructor(
    protected ctx: unknown,
    protected env: unknown,
  ) {}
}
