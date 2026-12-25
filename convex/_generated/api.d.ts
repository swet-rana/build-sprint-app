/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type * as aiRequestBudget from "../aiRequestBudget.js";
import type * as aiUsage from "../aiUsage.js";
import type * as aiUsageDev from "../aiUsageDev.js";
import type * as auth from "../auth.js";
import type * as evaluations from "../evaluations.js";
import type * as filePrivacy from "../filePrivacy.js";
import type * as fileRules from "../fileRules.js";
import type * as guestRecovery from "../guestRecovery.js";
import type * as guestRecoveryLocal from "../guestRecoveryLocal.js";
import type * as http from "../http.js";
import type * as originRules from "../originRules.js";
import type * as ownership from "../ownership.js";
import type * as privateFileRules from "../privateFileRules.js";
import type * as privateFiles from "../privateFiles.js";
import type * as profiles from "../profiles.js";
import type * as reportDetails from "../reportDetails.js";
import type * as reports from "../reports.js";
import type * as smartSummary from "../smartSummary.js";
import type * as testMappingRules from "../testMappingRules.js";
import type * as testMatching from "../testMatching.js";
import type * as testMatchingRequest from "../testMatchingRequest.js";
import type * as vision from "../vision.js";
import type * as visionJobs from "../visionJobs.js";
import type * as visionRules from "../visionRules.js";

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";

declare const fullApi: ApiFromModules<{
  aiRequestBudget: typeof aiRequestBudget;
  aiUsage: typeof aiUsage;
  aiUsageDev: typeof aiUsageDev;
  auth: typeof auth;
  evaluations: typeof evaluations;
  filePrivacy: typeof filePrivacy;
  fileRules: typeof fileRules;
  guestRecovery: typeof guestRecovery;
  guestRecoveryLocal: typeof guestRecoveryLocal;
  http: typeof http;
  originRules: typeof originRules;
  ownership: typeof ownership;
  privateFileRules: typeof privateFileRules;
  privateFiles: typeof privateFiles;
  profiles: typeof profiles;
  reportDetails: typeof reportDetails;
  reports: typeof reports;
  smartSummary: typeof smartSummary;
  testMappingRules: typeof testMappingRules;
  testMatching: typeof testMatching;
  testMatchingRequest: typeof testMatchingRequest;
  vision: typeof vision;
  visionJobs: typeof visionJobs;
  visionRules: typeof visionRules;
}>;

/**
 * A utility for referencing Convex functions in your app's public API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = api.myModule.myFunction;
 * ```
 */
export declare const api: FilterApi<
  typeof fullApi,
  FunctionReference<any, "public">
>;

/**
 * A utility for referencing Convex functions in your app's internal API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = internal.myModule.myFunction;
 * ```
 */
export declare const internal: FilterApi<
  typeof fullApi,
  FunctionReference<any, "internal">
>;

export declare const components: {
  staticHosting: import("@convex-dev/static-hosting/_generated/component.js").ComponentApi<"staticHosting">;
};
