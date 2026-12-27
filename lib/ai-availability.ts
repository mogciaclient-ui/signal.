export type AIAvailabilityInput={ready:boolean;readOnly?:boolean;productionMemoReady?:boolean;usage?:{remainingRequests?:number;spentOrReservedUsd?:number;budgetUsd?:number}};
/** Configuration is unknown while loading; absence is never a failed connection. */
export function aiAvailability(config:AIAvailabilityInput|null){
 if(!config)return {state:'loading',message:'AIの利用状況を確認中です'} as const;
 if(config.usage?.remainingRequests===0)return {state:'unavailable',message:'今月のAI利用回数を使い切りました。翌月に利用回数が更新されます'} as const;
 if(config.usage?.budgetUsd!==undefined&&config.usage.spentOrReservedUsd!==undefined&&config.usage.spentOrReservedUsd>=config.usage.budgetUsd)return {state:'unavailable',message:'今月のAI利用上限に達しました。運営にお問い合わせください'} as const;
 if(config.readOnly)return config.productionMemoReady?{state:'limited',message:'この確認環境では制作メモのみAI生成できます。その他のAI生成は本番で利用できます'} as const:{state:'unavailable',message:'この確認環境ではAI生成を利用できません'} as const;
 return config.ready?{state:'available',message:'AIを利用できます'} as const:{state:'unavailable',message:'AIを利用できません。運営に接続設定の確認を依頼してください'} as const;
}
