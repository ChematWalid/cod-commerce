import { ArchiveStoreService } from '../application/archive-store.service';
import { ChangeSubdomainService } from '../application/change-subdomain.service';
import { CheckSubdomainService } from '../application/check-subdomain.service';
import { GetBusinessService } from '../application/get-business.service';
import { GetStoresService } from '../application/get-stores.service';
import { LogoUrlService } from '../application/logo-url.service';
import type { StoreAdminPorts } from '../application/store-admin-ports';
import { StoreNamesService } from '../application/store-names.service';
import { STORE_ADMIN_PORTS } from '../application/tokens';
import { UpdateBusinessService } from '../application/update-business.service';
import { UpdateStoreService } from '../application/update-store.service';

/** The use cases built on {@link StoreAdminPorts}. */
export const STORE_USE_CASES = [
  GetBusinessService,
  UpdateBusinessService,
  LogoUrlService,
  GetStoresService,
  UpdateStoreService,
  ArchiveStoreService,
  ChangeSubdomainService,
  CheckSubdomainService,
  StoreNamesService,
].map((useCase) => ({
  provide: useCase,
  useFactory: (ports: StoreAdminPorts) => new useCase(ports),
  inject: [STORE_ADMIN_PORTS],
}));
