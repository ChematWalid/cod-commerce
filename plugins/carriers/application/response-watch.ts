import type { CarrierCall } from '@cod/shared';

export interface ResponseWatch {
  hasResponse: boolean;
}

export const watchedCall = ({ signal, http }: CarrierCall, watch: ResponseWatch): CarrierCall => ({
  signal,
  http: {
    request: async (url, request) => {
      const response = await http.request(url, request);
      watch.hasResponse = true;
      return response;
    },
  },
});
