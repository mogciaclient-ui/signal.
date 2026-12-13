type SessionCookies={get:(name:string)=>{value:string}|undefined;delete:(name:string)=>unknown};
export const signalSessionCookies=['signal-session','signal-workspace','signal-kagimo-session','signal-kagimo-flow','signal-kagimo-native','signal-kagimo-popup','signal-connect','signal-ads-connect'] as const;
export async function clearSignalSession(jar:SessionCookies,revokeLegacy:(token:string)=>Promise<unknown>){
 const token=jar.get('signal-kagimo-session')?.value;
 try{if(token)await revokeLegacy(token);}
 finally{for(const name of signalSessionCookies)jar.delete(name);}
}
