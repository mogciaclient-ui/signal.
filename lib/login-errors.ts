export function loginErrorMessage(error: unknown, stage: "credentials"|"session") {
  const value=error as {code?:string;status?:number;message?:string}|null;
  switch(value?.code){
    case "auth/invalid-credential": case "auth/user-not-found": case "auth/wrong-password": case "auth/invalid-email":
      return "メールアドレスまたはパスワードをご確認ください";
    case "auth/user-disabled": return "このアカウントは無効になっています。運営にお問い合わせください";
    case "auth/too-many-requests": return "ログインの試行回数が多いため、時間を置いて再度お試しください";
    case "auth/network-request-failed": return "認証先に接続できません。通信環境をご確認ください";
    case "auth/operation-not-allowed": return "メールアドレスでのログインが有効になっていません。運営にお問い合わせください";
    case "auth/invalid-api-key": case "auth/app-not-authorized": case "auth/unauthorized-domain":
      return "ログイン画面のFirebase接続設定を確認する必要があります。運営にお問い合わせください";
  }
  if(stage==="session" && [400,401,403,409,503].includes(value?.status||0) && value?.message) return value.message;
  if(stage==="session") return "認証後のSignalへの接続に失敗しました。サーバーの設定を確認してください";
  return "ログインできませんでした。入力内容と通信環境をご確認ください";
}
