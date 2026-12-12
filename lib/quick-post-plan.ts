import {AppError,assertContentEditor,type Actor,type State} from './model';
import {saveDraft} from './workflow';
export function addPostPlan(state:State,actor:Actor,input:Record<string,unknown>,now=Date.now()){
 assertContentEditor(actor);
 if(typeof input.accountId!=='string'||!state.accounts.some(a=>a.id===input.accountId&&!a.replacedBy))throw new AppError(403,'投稿先を確認してください');
 const title=typeof input.title==='string'?input.title.trim():'';
 if(!title||title.length>100)throw new AppError(400,'投稿内容を100文字以内で入力してください');
 if(typeof input.requestId!=='string'||!/^[a-f0-9-]{36}$/i.test(input.requestId))throw new AppError(400,'操作をやり直してください');
 if(typeof input.date!=='string'||!/^20\d{2}-\d{2}-\d{2}$/.test(input.date)||typeof input.time!=='string'||!/^([01]\d|2[0-3]):[0-5]\d$/.test(input.time))throw new AppError(400,'日付と時間を指定してください');
 const at=new Date(`${input.date}T${input.time}:00+09:00`);
 if(!Number.isFinite(at.getTime())||new Date(at.getTime()+9*3600000).toISOString().slice(0,10)!==input.date)throw new AppError(400,'日付を確認してください');
 if(input.format!=='image'&&input.format!=='video')throw new AppError(400,'投稿タイプを選択してください');
 const existing=state.posts.find(p=>p.calendarRequestId===input.requestId);
 if(existing){if(existing.accountId!==input.accountId||existing.title!==title||existing.scheduledAt!==at.toISOString()||existing.format!==input.format||existing.deletedAt)throw new AppError(409,'同じ操作で別の予定は登録できません');return existing;}
 if(at.getTime()<=now)throw new AppError(400,'これからの公開予定日時を指定してください');
 const post=saveDraft(state,actor,{accountId:input.accountId,title,format:input.format,scheduledAt:at.toISOString(),caption:'',media:[]});
 post.calendarOnly=true;post.calendarRequestId=input.requestId;
 return post;
}
