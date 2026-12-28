import { createApiRequest } from '@cod/plugin-merchant-shell/shell-api';
import { SimulationApiError } from './model/errors';

export const simulationRequest = createApiRequest((status, code) => new SimulationApiError(status, code));
