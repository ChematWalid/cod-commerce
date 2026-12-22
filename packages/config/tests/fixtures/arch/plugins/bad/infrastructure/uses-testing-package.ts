import { testHelper } from '@cod/testing';

/** Forbidden: production code importing the test helpers (D5122). */
export const adapterUsesTestHelper = testHelper;
