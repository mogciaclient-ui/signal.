import {AppError,type Actor,type Campaign} from './model';
/** Reject obsolete clients; stored review history is retained for compatibility. */
export function reviewDirection(_campaign:Campaign,_actor:Actor,_revision:unknown,_action:unknown,_message:unknown=''):never{void _campaign;void _actor;void _revision;void _action;void _message;throw new AppError(410,'確認依頼の機能は終了しました。保存した内容から制作できます。');}
