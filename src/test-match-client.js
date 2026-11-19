import {isAiRequestSizeMessage} from './ai-request-limits.js';
import {USER_AI_LIMIT_MESSAGE} from './ai-user-limit.js';
import {safeErrorMessage} from './safe-errors.js';
import {authClient} from './auth-client.js';
import {api} from '../convex/_generated/api';
export function testMatching(reportIds,{onLimit=()=>{},onSizeLimit=()=>{}}={}){
 const sessionKey=localStorage.getItem('health-history-upload-session');if(!import.meta.env.VITE_CONVEX_URL||!sessionKey)return null;
 const client=authClient();return async entries=>{try{return await client.action(api.testMatching.match,{sessionKey,reportIds,entries});}catch(error){if(isAiRequestSizeMessage(safeErrorMessage(error)))onSizeLimit(safeErrorMessage(error));if(safeErrorMessage(error)===USER_AI_LIMIT_MESSAGE)onLimit();return entries.map(entry=>({...entry,status:'failed',error:safeErrorMessage(error,'Name matching unavailable; original results retained.')}));}};
}
