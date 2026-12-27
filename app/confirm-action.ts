// Native dialog provides focus trapping; every destructive flow uses the same UI.
export function confirmAction(message:string,options:{onSave?:()=>Promise<void>;saveLabel?:string}={}):Promise<boolean>{
 return new Promise(resolve=>{
  const previous=document.activeElement,dialog=document.createElement('dialog');
  dialog.className='signal-confirm-dialog';dialog.setAttribute('aria-label','操作の確認');
  const heading=document.createElement('h2');heading.textContent='確認してください';
  const text=document.createElement('p');text.textContent=message;
  const actions=document.createElement('div');actions.className='signal-confirm-actions';
  let settled=false;
  const finish=(ok:boolean)=>{if(settled)return;settled=true;dialog.close();dialog.remove();if(previous instanceof HTMLElement)previous.focus();resolve(ok)};
  const button=(label:string,primary:boolean,run:()=>void)=>{const el=document.createElement('button');el.type='button';el.className=primary?'button primary':'button';el.textContent=label;el.onclick=run;actions.append(el);return el};
  const cancel=button('キャンセル',false,()=>finish(false));
  button(options.onSave?'破棄して開く':'続ける',!options.onSave,()=>finish(true));
  if(options.onSave)button(options.saveLabel||'保存してから開く',true,()=>{actions.querySelectorAll('button').forEach(b=>b.disabled=true);void options.onSave!().then(()=>finish(true)).catch(()=>{text.textContent='保存できませんでした。キャンセルして入力内容を確認してください';actions.querySelectorAll('button').forEach(b=>b.disabled=false)})});
  dialog.oncancel=e=>{e.preventDefault();finish(false)};
  dialog.append(heading,text,actions);document.body.append(dialog);dialog.showModal();cancel.focus();
 });
}
