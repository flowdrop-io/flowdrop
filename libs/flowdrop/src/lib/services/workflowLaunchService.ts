/**
 * Workflow Launch Service
 *
 * Starts a workflow run with named inputs — the explicit verb for "run this",
 * as opposed to posting a chat message and relying on a run starting as a side
 * effect.
 *
 * Why this matters beyond tidiness: launching by message fabricates a user turn
 * that enters the conversation and is fed back as input on the next turn. A
 * launch has no message, so nothing is fabricated.
 *
 * Like {@link pipelineSignalService}, this returns a typed result rather than
 * throwing — invalid inputs and an invalid stored workflow are expected
 * outcomes with distinct, per-field presentation, not exceptional ones.
 *
 * @module services/workflowLaunchService
 */

import type { EndpointConfig } from '../config/endpoints.js';
import { buildEndpointUrl } from '../config/endpoints.js';
import { authenticatedFetch } from '../utils/fetchWithAuth.js';
import type { AuthProvider } from '../types/auth.js';
import type { Workflow } from '../types/index.js';
import { validateLaunchInputs } from '../utils/workflowInterface.js';
import { logger } from '../utils/logger.js';

/** A single per-input validation failure reported by the backend. */
export interface LaunchInputError {
  /** Machine-readable error code. */
  code: string;
  /** Human-readable explanation. */
  message: string;
  /** Which input the error belongs to, when the backend can attribute it. */
  locator?: string;
}

export type LaunchResult =
  /** The run was created. `status` is the backend's own lifecycle value. */
  | { status: 'launched'; pipelineId: string; runStatus?: string; queued?: boolean }
  /** Inputs were refused — unknown key, wrong type, missing required. */
  | { status: 'invalid-input'; message: string }
  /**
   * The *stored workflow* is structurally invalid, with per-error locators.
   * Distinct from bad inputs: nothing the caller passed is at fault.
   */
  | { status: 'invalid-workflow'; message: string; errors: LaunchInputError[] }
  | { status: 'failed'; message: string }
  | { status: 'unsupported' };

export interface LaunchOptions {
  /**
   * Named inputs, resolved server-side against the workflow's declared
   * manifest. Keys are `WorkflowInterfaceEntry.id`s — the same identity the
   * server matches on as the manifest's `name`.
   */
  inputs?: Record<string, unknown>;
  /** Attribute the run to a session, so its messages land in that conversation. */
  sessionId?: string;
  /**
   * The workflow being launched. When it declares an `interface`, inputs are
   * pre-validated against it client-side — unknown keys and missing required
   * inputs return `invalid-input` without a network round-trip, mirroring the
   * server's own refusal. Value type/schema checking stays with the server.
   */
  workflow?: Workflow;
  /**
   * Tell the backend where the run was started from, so its run page can say
   * so. Only `'editor'` is sent today; a backend that does not know the field
   * ignores it.
   */
  origin?: 'editor';
}

/** The `error_code` of a launch refused for its inputs, when the status is 422 (MAN-15). */
const INVALID_INPUTS_CODE = 'INVALID_INPUTS';

class WorkflowLaunchService {
  /** True when this configuration exposes an explicit launch verb. */
  isSupported(config: EndpointConfig | null): boolean {
    return config?.endpoints?.workflows?.run != null;
  }

  /**
   * Launch a workflow run.
   *
   * An empty `inputs` is meaningful and supported — it means "run with no
   * inputs", which is a legitimate thing to want and is why this verb exists.
   */
  async launch(
    config: EndpointConfig | null,
    workflowId: string,
    options: LaunchOptions = {},
    authProvider?: AuthProvider
  ): Promise<LaunchResult> {
    const endpoint = config?.endpoints?.workflows?.run;
    if (!config || !endpoint) return { status: 'unsupported' };

    const preflight = validateLaunchInputs(options.workflow?.interface, options.inputs ?? {});
    if (preflight.length > 0) {
      return {
        status: 'invalid-input',
        message: preflight.map((issue) => issue.message).join(' ')
      };
    }

    const url = buildEndpointUrl(config, endpoint, { workflowId });

    const body: Record<string, unknown> = {};
    if (options.inputs && Object.keys(options.inputs).length > 0) body.inputs = options.inputs;
    if (options.sessionId) body.sessionId = options.sessionId;
    if (options.origin) body.origin = options.origin;

    const response = await authenticatedFetch(
      url,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      },
      { config, endpointKey: 'workflows', urlSource: 'host-configured', authProvider }
    );

    const payload = (await response.json().catch(() => ({}))) as {
      data?: { execution_id?: string; pipelineId?: string; status?: string; queued?: boolean };
      error?: string;
      message?: string;
      error_code?: string;
      details?: unknown;
    };

    if (response.ok) {
      // API-10 answers `{execution_id, status: "queued"}`; older backends `pipelineId` and `queued`.
      const pipelineId = payload.data?.execution_id ?? payload.data?.pipelineId;
      if (!pipelineId) {
        return { status: 'failed', message: 'Launch succeeded but returned no pipeline id' };
      }
      return {
        status: 'launched',
        pipelineId,
        runStatus: payload.data?.status,
        // API-10 always says `status: "queued"`, live worker or not: only an explicit flag means cron.
        queued: payload.data?.queued
      };
    }

    const message =
      payload.error ?? payload.message ?? `HTTP ${response.status}: ${response.statusText}`;

    logger.warn(`Workflow launch refused for ${workflowId}:`, message);

    // `details` is a list here, but the envelope allows an object: then only the message counts.
    const details = Array.isArray(payload.details) ? (payload.details as LaunchInputError[]) : [];

    // Refused inputs are 400, or 422 with the code `INVALID_INPUTS`. Any other 422
    // is a structurally invalid stored definition, with per-error locators: a
    // different problem from the caller passing bad inputs.
    const inputsRefused =
      response.status === 400 ||
      (response.status === 422 && payload.error_code === INVALID_INPUTS_CODE);

    if (inputsRefused) {
      // Per-input details, when the backend names them, are the useful message.
      const detail = details.map((item) => item?.message).filter(Boolean);
      return { status: 'invalid-input', message: detail.length > 0 ? detail.join(' ') : message };
    }

    if (response.status === 422) {
      return { status: 'invalid-workflow', message, errors: details };
    }

    return { status: 'failed', message };
  }
}

export const workflowLaunchService = new WorkflowLaunchService();
export { WorkflowLaunchService };
