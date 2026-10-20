import {privateBlob} from './privateFiles';
import {getAuthUserId} from '@convex-dev/auth/server';
import { isAllowedOrigin } from "./originRules.js";
import { auth } from "./auth";
import { httpRouter } from "convex/server";
import { registerStaticRoutes } from "@convex-dev/static-hosting";
import { httpAction } from "./_generated/server";
import { components, internal } from "./_generated/api";
import { fileError, isSessionKey, matchesFileType } from "./fileRules.js";
import type { Id } from "./_generated/dataModel";

const http = httpRouter();
auth.addHttpRoutes(http);
function cors(request: Request): Headers | null {
  const origin = request.headers.get("Origin");
  if (!isAllowedOrigin(origin, new URL(request.url).origin, process.env.APP_ORIGIN)) return null;
  const headers = new Headers({ "Cache-Control": "no-store", "Vary": "Origin",
    "X-Content-Type-Options": "nosniff" });
  if (origin) headers.set("Access-Control-Allow-Origin", origin);
  return headers;
}
function reply(message: string, status: number, headers?: Headers) {
  return new Response(JSON.stringify({ error: message }), {
    status, headers: new Headers({ ...Object.fromEntries(headers ?? []), "Content-Type": "application/json" }),
  });
}
const options = httpAction(async (_ctx, request) => {
  const headers = cors(request);
  if (!headers) return reply("This app address is not allowed.", 403);
  headers.set("Access-Control-Allow-Methods", "POST, GET, OPTIONS");
  headers.set("Access-Control-Allow-Headers", "Content-Type, Authorization");
  return new Response(null, { status: 204, headers });
});

http.route({ path: "/reports/upload", method: "OPTIONS", handler: options });
http.route({ path: "/reports/upload", method: "POST", handler: httpAction(async (ctx, request) => {
  const headers = cors(request);
  if (!headers) return reply("This app address is not allowed.", 403);
  if(!await getAuthUserId(ctx))return reply("Sign in to access your reports.",401,headers);
  let form: FormData;
  try { form = await request.formData(); }
  catch { return reply("Choose a report and try uploading again.", 400, headers); }
  const sessionKey = form.get("sessionKey");
  const file = form.get("file");
  const uploadId = form.get("uploadId");
  if (typeof sessionKey !== "string" || !isSessionKey(sessionKey))
    return reply("Open the app again to start an upload session.", 401, headers);
  if (typeof uploadId !== "string" || !/^[a-f0-9-]{36}$/.test(uploadId)) return reply("Choose your reports again and retry.", 400, headers);
  if (!file || typeof file === "string") return reply("Choose a report to upload.", 400, headers);
  const error = fileError(file.size, file.type);
  if (error) return reply(error, 400, headers);
  if (!matchesFileType(new Uint8Array(await file.slice(0, 12).arrayBuffer()), file.type))
    return reply("The file contents do not match its format. Choose a valid PDF or photo.", 400, headers);
  const existing = await ctx.runQuery(internal.reports.findUpload, { sessionKey, uploadId });
  if (existing) { headers.set("Content-Type", "application/json"); return new Response(JSON.stringify({ reportId: existing }), { status: 200, headers }); }
  if (!await ctx.runQuery(internal.reports.canUpload, { sessionKey }))
    return reply("Invalid upload session.", 400, headers);
  const name = file.name.replace(/[\u0000-\u001f\u007f]/g, "").slice(0, 200).trim() || "Untitled report";
  const storageId = await ctx.storage.store(file);
  const contentHash = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",await file.arrayBuffer())),n=>n.toString(16).padStart(2,"0")).join("");
  try {
    const saved = await ctx.runMutation(internal.reports.save, {
      sessionKey, storageId, name, contentType: file.type, size: file.size, uploadId, contentHash,
    });
    if (saved.reused) await ctx.storage.delete(storageId);
    headers.set("Content-Type", "application/json");
    return new Response(JSON.stringify({ reportId: saved.reportId }), { status: 201, headers });
  } catch {
    await ctx.storage.delete(storageId);
    return reply("The report could not be saved. Check your connection and try again.", 400, headers);
  }
}) });

http.route({ path: "/reports/open", method: "OPTIONS", handler: options });
http.route({ path: "/reports/open", method: "POST", handler: httpAction(async (ctx, request) => {
  const headers = cors(request);
  if (!headers) return reply("This app address is not allowed.", 403);
  if(!await getAuthUserId(ctx))return reply("Not found",404,headers);
  let body;
  try { body = await request.json(); }
  catch { return reply("Choose a saved report to open.", 400, headers); }
  if (typeof body?.sessionKey !== "string" || !isSessionKey(body.sessionKey))
    return reply("This browser cannot open that report.", 403, headers);
  if (typeof body?.reportId !== "string") return reply("Choose a saved report to open.", 400, headers);
  let report;
  try {
    report = await ctx.runQuery(internal.reports.getOwned, {
      sessionKey: body.sessionKey, reportId: body.reportId as Id<"reports">,
    });
  } catch { return reply("Not found", 404, headers); }
  if (!report) return reply("Not found", 404, headers);
  const file = await privateBlob(ctx,report.storageId);
  if (!file) return reply("This file is unavailable. Upload the original again.", 404, headers);
  headers.set("Content-Type", report.contentType);
  headers.set("Content-Disposition", `inline; filename*=UTF-8''${encodeURIComponent(report.name)}`);
  return new Response(file, { status: 200, headers });
}) });

http.route({path:'/evaluations/output',method:'OPTIONS',handler:options});
http.route({path:'/evaluations/output',method:'GET',handler:httpAction(async(ctx,request)=>{
 const headers=cors(request);if(!headers)return reply('Not found',404);
 if(!await getAuthUserId(ctx))return reply('Not found',404,headers);
 try{
  const runId=new URL(request.url).searchParams.get('runId') as Id<'evaluationRuns'>;
  const storageId=await ctx.runQuery(internal.evaluations.output,{runId});
  const file=storageId?await privateBlob(ctx,storageId):null;if(!file)return reply('Not found',404,headers);
  headers.set('Content-Type','application/json');return new Response(file,{headers});
 }catch{return reply('Not found',404,headers);}
})});
http.route({path:'/evaluations/scan',method:'OPTIONS',handler:options});
http.route({path:'/evaluations/scan',method:'GET',handler:httpAction(async(ctx,request)=>{
 const headers=cors(request);if(!headers)return reply('Not found',404);
 if(!await getAuthUserId(ctx))return reply('Not found',404,headers);
 try{
  const url=new URL(request.url),runId=url.searchParams.get('runId') as Id<'evaluationRuns'>,image=Number(url.searchParams.get('image')??0);
  const storageId=await ctx.runQuery(internal.privateFiles.scan,{runId,image}),file=await privateBlob(ctx,storageId);
  if(!file)return reply('Not found',404,headers);headers.set('Content-Type',file.type||'application/octet-stream');return new Response(file,{headers});
 }catch{return reply('Not found',404,headers);}
})});
registerStaticRoutes(http, components.staticHosting);

export default http;
