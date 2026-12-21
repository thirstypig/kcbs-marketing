// Shared by every browser test: Nodding (the review tools) is never contacted. Its script is
// replaced by an empty one, in every page of the test's browser context.
import { test as base, expect } from '@playwright/test';

export const test = base.extend({
  context: async ({ context }, use) => {
    await context.route('https://nodding.pasadenaworks.com/**', (route) =>
      route.fulfill({ status: 200, contentType: 'text/javascript', body: '' }));
    await use(context);
  },
});
export { expect };
