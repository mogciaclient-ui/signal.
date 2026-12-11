export const metaObjectives={awareness:'認知度',traffic:'トラフィック',engagement:'エンゲージメント',leads:'リード',app_promotion:'アプリの宣伝',sales:'売上'} as const;
export function metaObjective(key:string):keyof typeof metaObjectives{
 if(Object.hasOwn(metaObjectives,key))return key as keyof typeof metaObjectives;
 return ['inquiries','recruitment','leads'].includes(key)?'leads':['sales','bookings','events'].includes(key)?'sales':key==='video'?'engagement':'traffic';
}
export const adCtas=['詳しくはこちら','お問い合わせ','応募する','予約する','購入する','登録する','ダウンロード','メッセージを送信','なし'] as const;
export type AdCopy={primaryText:string;headline:string;description:string;cta:typeof adCtas[number];visualBrief:string};
export const specialAdCategories=['雇用','住宅','金融商品・サービス','社会問題・選挙・政治'] as const;
export type MetaAdSettings={
 purchaseType:'auction'|'reservation';budgetLevel:'campaign'|'adset';abTest:boolean;specialCategories:string[];
 conversionLocation:'website'|'messages'|'form'|'phone'|'app';optimization:'link_clicks'|'landing_page_views'|'reach'|'conversions'|'engagement'|'video_views';
 gender:'all'|'male'|'female';language:string;audienceNotes:string;advantageAudience:boolean;
 format:'image'|'video'|'carousel'|'collection';utm:string;pixel:string;advantageCreative:boolean;
};
export const blankMetaSettings=():MetaAdSettings=>({purchaseType:'auction',budgetLevel:'adset',abTest:false,specialCategories:[],conversionLocation:'website',optimization:'link_clicks',gender:'all',language:'',audienceNotes:'',advantageAudience:false,format:'image',utm:'',pixel:'',advantageCreative:false});
