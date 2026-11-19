export const AI_REQUEST_LIMITS=Object.freeze({
 summary:Object.freeze({input:24000,output:1600}),
 matching:Object.freeze({input:24000,output:6000}),
 vision:Object.freeze({input:16000,output:10000}),
});
export const AI_REQUEST_SIZE_MESSAGES=Object.freeze({
 summary:'This summary is too large to prepare at once. Select fewer reports and try again.',
 matching:'There are too many test details to match at once. Select fewer reports and try again.',
 vision:'This page is too large to read safely. Upload a smaller clear copy.',
});
export function isAiRequestSizeMessage(message){return Object.values(AI_REQUEST_SIZE_MESSAGES).includes(message);}
