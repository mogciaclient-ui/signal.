import { AppError } from "./model";
export function firebaseProjectId(settings:Record<string,string|undefined>=process.env) {
  const id=settings.GOOGLE_CLOUD_PROJECT?.trim() || settings.NEXT_PUBLIC_FIREBASE_PROJECT_ID?.trim();
  if(!id) throw new AppError(503,"サーバーのFirebaseプロジェクトが未設定です。運営にお問い合わせください");
  return id;
}
