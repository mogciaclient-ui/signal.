export function studioReadiness(input:{mediaCount:number;format:string;caption:string;when:'now'|'later';at:string;connected:boolean;tiktokReady:boolean;now:number}){
 const errors:Partial<Record<'media'|'caption'|'at'|'connection'|'tiktok',string>>={};
 const minimum=input.format==='carousel'?2:1;
 if(input.mediaCount<minimum)errors.media=input.format==='video'?'動画を1本追加してください':`画像を${minimum}枚以上追加してください`;
 if([...input.caption].length>2200)errors.caption='キャプションを2,200文字以内にしてください';
 if((input.caption.match(/#[^\s#]+/gu)||[]).length>5)errors.caption='ハッシュタグは5個以内にしてください';
 if(input.when==='later'){const at=Date.parse(input.at+':00+09:00');if(!Number.isFinite(at)||at<=input.now)errors.at='未来の公開日時を指定してください'}
 if(!input.connected)errors.connection='Settingsで投稿先のSNSを接続してください';
 if(!input.tiktokReady)errors.tiktok='TikTokの公開設定と同意を確認してください';
 return errors;
}
