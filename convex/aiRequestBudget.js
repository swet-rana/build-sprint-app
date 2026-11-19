import {ConvexError} from 'convex/values';
import {AI_REQUEST_LIMITS,AI_REQUEST_SIZE_MESSAGES} from '../src/ai-request-limits.js';
// No report content is sent to a remote token counter. UTF-8 bytes conservatively
// bound text tokens; count the entire request including the JSON schema, then add
// 2,048 tokens for the fixed single-message/schema framing. This is deliberately
// stricter than a tokenizer estimate and never truncates or changes the request.
const FRAMING_ALLOWANCE=2048;
// GPT-4.1-mini: <=6,144 32px image patches *1.62, rounded up. Reserve the entire
// documented image budget regardless of dimensions; never trust client metadata.
// https://developers.openai.com/api/docs/guides/images-vision
export const IMAGE_INPUT_ALLOWANCE=Math.ceil(6144*1.62);
export function inputTokenUpperBound(request){
 let images=0;
 const text=JSON.stringify(request,(key,value)=>{
  if(key==='image_url'){images++;return '[image]';}
  return value;
 });
 return new TextEncoder().encode(text).length+FRAMING_ALLOWANCE+images*IMAGE_INPUT_ALLOWANCE;
}
export function assertAiRequestBudget(kind,request){
 const limit=AI_REQUEST_LIMITS[kind],message=AI_REQUEST_SIZE_MESSAGES[kind]??AI_REQUEST_SIZE_MESSAGES.summary;
 // Only our self-contained requests are supported: no hidden previous context,
 // tools, remote files, extra messages or other models with different pricing.
 const allowed=['model','store','input','text','max_output_tokens'];
 if(!limit||!request||request.model!=='gpt-4.1-mini'||Object.keys(request).some(key=>!allowed.includes(key))||request.store!==false||!Array.isArray(request.input)||request.input.length!==1||request.input[0]?.role!=='user'||!Array.isArray(request.input[0]?.content))throw new ConvexError(message);
 let images=0;
 for(const part of request.input[0].content){
  if(part.type==='input_text'&&typeof part.text==='string'&&Object.keys(part).every(key=>['type','text'].includes(key)))continue;
  if(kind==='vision'&&part.type==='input_image'&&part.detail==='high'&&typeof part.image_url==='string'&&/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(part.image_url)&&part.image_url.length<=750000&&Object.keys(part).every(key=>['type','image_url','detail'].includes(key))){images++;continue;}
  throw new ConvexError(message);
 }
 if(images!==(kind==='vision'?1:0)||!Number.isInteger(request.max_output_tokens)||request.max_output_tokens<1||request.max_output_tokens>limit.output||inputTokenUpperBound(request)>limit.input)throw new ConvexError(message);
}
