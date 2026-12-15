/** Customer-facing errors never expose internal identity/provider configuration. */
export function displayError(message:string){
 if(/kagimo|postgres|database|DATABASE_URL|secret|token|OpenAI.*(key|キー)|API.?key/i.test(message))return '設定を確認できませんでした。時間をおいて再試行し、続く場合は運営にお問い合わせください';
 return message;
}
