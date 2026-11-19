import { authTables } from "@convex-dev/auth/server";
import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

export default defineSchema({
  ...authTables,
  reports: defineTable({
    ownerId: v.optional(v.id("users")),
    sessionKey: v.string(),
    storageId: v.id("_storage"),
    name: v.string(),
    contentType: v.string(),
    size: v.number(),
    pageCount: v.optional(v.number()),
    uploadId: v.optional(v.string()),
    serial: v.optional(v.number()),
    contentHash: v.optional(v.string()),
    deleted: v.optional(v.boolean()),
    details: v.optional(v.object({ labName: v.string(), testType: v.string(), patientName: v.string(), testDate: v.string() })),
  }).index("by_owner_deleted", ["ownerId", "deleted"]).index("by_session", ["sessionKey"]).index("by_session_upload", ["sessionKey", "uploadId"]).index("by_session_deleted", ["sessionKey", "deleted"]),
  evaluationRuns: defineTable({ownerId:v.optional(v.id("users")),
    sessionKey:v.string(),kind:v.union(v.literal('report-reading'),v.literal('summary')),
    reportIds:v.array(v.id('reports')),engine:v.string(),runKey:v.optional(v.string()),
    inputs:v.array(v.object({reportId:v.id('reports'),storageId:v.id('_storage'),name:v.string(),contentType:v.string(),contentHash:v.union(v.string(),v.null())})),
    status:v.union(v.literal('running'),v.literal('succeeded'),v.literal('failed')),
    startedAt:v.number(),finishedAt:v.optional(v.number()),scanStorageIds:v.optional(v.array(v.id('_storage'))),outputStorageId:v.optional(v.id('_storage')),error:v.optional(v.string()),errorCode:v.optional(v.string()),
  }).index('by_session',['sessionKey']).index('by_session_run',['sessionKey','runKey']),
  testNameMappings: defineTable({ownerId:v.optional(v.id("users")),key:v.string(),name:v.string(),unit:v.string(),specimen:v.string(),method:v.string(),status:v.string(),startedAt:v.number(),finishedAt:v.optional(v.number()),standardId:v.optional(v.string()),error:v.optional(v.string()),errorCode:v.optional(v.string())}).index('by_owner_key',['ownerId','key']).index('by_key',['key']),
  visionReadings: defineTable({ownerId:v.optional(v.id("users")),sessionKey:v.string(),owner:v.string(),reportIds:v.array(v.id('reports')),pages:v.number(),createdAt:v.number(),requestKey:v.optional(v.string())}).index('by_session',['sessionKey']).index('by_owner',['owner']).index('by_session_request',['sessionKey','requestKey']),
  visionJobs: defineTable({ownerId:v.optional(v.id("users")),sessionKey:v.string(),readingId:v.id('visionReadings'),reportId:v.id('reports'),page:v.number(),status:v.union(v.literal('reading'),v.literal('succeeded'),v.literal('failed')),attempt:v.number(),createdAt:v.number(),startedAt:v.optional(v.number()),finishedAt:v.optional(v.number()),image:v.optional(v.string()),ocrDiagnostics:v.optional(v.string()),imageMetadata:v.optional(v.any()),result:v.optional(v.any()),error:v.optional(v.string()),errorCode:v.optional(v.string())}).index('by_session',['sessionKey']).index('by_reading',['readingId']).index('by_reading_report_page',['readingId','reportId','page']),
  visionDaily: defineTable({ownerId:v.optional(v.id("users")),owner:v.string(),day:v.string(),calls:v.number()}).index('by_owner_day',['owner','day']).index('by_day',['day']),
  aiUserDaily: defineTable({ownerId:v.id("users"),day:v.string(),calls:v.number()}).index("by_owner_day",["ownerId","day"]),
  visionAppDaily: defineTable({day:v.string(),pages:v.number()}).index('by_day',['day']),
  filePrivacyRuns:defineTable({key:v.string(),cutoff:v.number(),phase:v.string(),cursor:v.union(v.string(),v.null()),files:v.number(),bytes:v.number(),verified:v.number(),deleted:v.number(),oldLinksBlocked:v.number(),probeOldId:v.optional(v.id('_storage')),proofBefore:v.optional(v.number()),proofAfter:v.optional(v.number())}).index('by_key',['key']),
  filePrivacyCopies:defineTable({runId:v.id('filePrivacyRuns'),oldId:v.id('_storage'),newId:v.optional(v.id('_storage')),size:v.number(),sha256:v.string(),contentType:v.optional(v.string()),state:v.string(),temporary:v.optional(v.boolean()),expectedSha:v.optional(v.string()),expectedSize:v.optional(v.number())}).index('by_run_state',['runId','state']).index('by_run',['runId']).index('by_old',['oldId']),
  reportCounters: defineTable({ownerId:v.optional(v.id("users")),sessionKey:v.string(),nextSerial:v.number()}).index("by_owner_session",["ownerId","sessionKey"]).index("by_session",["sessionKey"]),
});
