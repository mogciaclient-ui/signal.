/** Keep auth polling sequential, accounting for time already spent waiting on the server. */
export function nativePollDelay(startedAt:number,scanned:boolean,now=Date.now()){
 return Math.max(200,(scanned?500:1000)-Math.max(0,now-startedAt));
}
