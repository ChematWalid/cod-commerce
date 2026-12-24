/** One request to a carrier. */
export interface CarrierHttpRequest {
  readonly method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  readonly headers?: Readonly<Record<string, string>>;
  readonly body?: string | Uint8Array;
}

/** What the carrier answered, whatever its status: a redirect is an answer, never followed. */
export interface CarrierHttpResponse {
  readonly status: number;
  /** Lower-case header names. */
  readonly headers: Readonly<Record<string, string>>;
  /** Bytes, since a label is a PDF; decode text with `new TextDecoder()`. */
  readonly body: Uint8Array;
}

/** The platform's guarded HTTP client (D5122): https to public addresses only, stopped with the call it belongs to. */
export interface CarrierHttp {
  /**
   * @param url never quoted in an error or a log.
   * @throws {CarrierUnavailableError} when the request certainly was not sent.
   * @throws {CarrierNoAnswerError} when it may have been, and no whole answer came back.
   */
  request(url: string, request: CarrierHttpRequest): Promise<CarrierHttpResponse>;
}

/** What an adapter method gets for one call to its carrier. */
export interface CarrierCall {
  /** Aborted when the time is up; `http` already obeys it, so it only matters between two requests. */
  readonly signal: AbortSignal;
  readonly http: CarrierHttp;
}

/** The JSON of a carrier's body, or undefined, which no schema accepts, when it is not JSON. */
export function carrierJsonOf(body: Uint8Array): unknown {
  try {
    return JSON.parse(new TextDecoder().decode(body));
  } catch {
    // Not JSON: the caller reports it as unreadable.
    return undefined;
  }
}
