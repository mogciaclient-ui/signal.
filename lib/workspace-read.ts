// Retry only read requests after temporary server failures; never retry writes or permission failures.
export async function readWorkspaceResponse(url:string,request:typeof fetch=fetch,pause=(ms:number)=>new Promise<void>(resolve=>setTimeout(resolve,ms))){
 const signal=AbortSignal.timeout(10000);
 for(let attempt=0;;attempt++){
  const response=await request(url,{cache:'no-store',signal}).catch(error=>{if(signal.aborted)throw Error('読み込みに時間がかかっています。もう一度お試しください');throw error});
  if(attempt>=2||![502,503,504].includes(response.status))return response;
  await response.body?.cancel();
  await pause(attempt===0?300:800);
 }
}
