import { createListParts } from '@cod/plugin-merchant-shell/shell-api';
import { errorIdOf, mayRetry } from '../model/errors';

export const { Loaded, PagedList } = createListParts({
  ...{ loadingId: 'shell.loading', retryId: 'shell.retry', moreId: 'shell.show-more' },
  ...{ errorIdOf, mayRetry },
});
