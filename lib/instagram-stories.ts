import { AppError, jstDay, upsertMetric, type Account, type State } from "./model";
export type InstagramStory = {
  id: string; mediaType?: string | null; mediaUrl?: string | null;
  thumbnailUrl?: string | null; timestamp?: string | null; permalink?: string | null;
  expired?: boolean; metrics?: Record<string, unknown> | null;
};
export const storyMetricLabels: Record<string,string> = {
  views:"閲覧数",reach:"リーチ",replies:"返信",shares:"シェア",tapsForward:"次へタップ",tapsBack:"戻るタップ",exits:"離脱",swipesForward:"次のアカウントへ",profileVisits:"プロフィール閲覧",follows:"フォロー",linkClicks:"リンクタップ",
};
export function mergeInstagramStories(state:State, account:Account, stories:InstagramStory[], at=new Date().toISOString()) {
  if ((account.platform||"instagram")!=="instagram") throw new AppError(400,"Instagramの接続を選択してください。");
  let imported=0,metrics=0;
  for(const story of stories){
    if(typeof story.id!=="string"||!/^\d{1,100}$/.test(story.id)||!story.timestamp||!Number.isFinite(Date.parse(story.timestamp))) continue;
    let post=state.posts.find(p=>p.accountId===account.id&&p.externalId===story.id);
    if(post?.deletedAt) continue;
    if(!post){
      post={id:crypto.randomUUID(),accountId:account.id,title:"ストーリーズ",caption:"",placement:"story",format:story.mediaType==="VIDEO"?"video":"image",media:[],status:"published",scheduledAt:null,publishedAt:story.timestamp,externalId:story.id,permalink:story.permalink||null,version:1,approvedVersion:null,attempts:0,containerId:null,publishRequestedAt:null,lastError:null,updatedAt:at,source:"external",leaseUntil:null};
      state.posts.push(post);imported++;
    }
    if(post.status!=="published") continue;
    post.placement="story";post.storyExpired=story.expired===true||Date.parse(story.timestamp)+86400000<=Date.parse(at);
    if(story.mediaUrl?.startsWith("https://")) post.media=[{id:post.media[0]?.id||crypto.randomUUID(),path:`external/${account.id}/${story.id}/story`,url:story.mediaUrl,mime:story.mediaType==="VIDEO"?"video/mp4":"image/jpeg",width:1080,height:1920}];
    for(const [key,value] of Object.entries(story.metrics||{})){
      if(!(key in storyMetricLabels)||typeof value!=="number"||!Number.isFinite(value)||value<0) continue;
      upsertMetric(state,{accountId:account.id,postId:post.id,key, value, period:"lifetime",measuredOn:jstDay(new Date(at)),capturedAt:at});metrics++;
    }
  }
  return {imported,metrics};
}
