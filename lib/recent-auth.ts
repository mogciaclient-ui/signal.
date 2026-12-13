import {AppError,type Actor} from './model';
export class RecentAuthenticationRequired extends AppError{code='REAUTH_REQUIRED';constructor(){super(403,'この操作には、もう一度メール・パスワードでログインしてください')}}
export function requireRecentAuthentication(actor:Pick<Actor,'authAt'>,now=Date.now()){
 if(actor.authAt&&(!Number.isFinite(Date.parse(actor.authAt))||now-Date.parse(actor.authAt)>600000))throw new RecentAuthenticationRequired();
}
