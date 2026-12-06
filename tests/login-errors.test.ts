import test from "node:test";
import assert from "node:assert/strict";
import { firebaseProjectId } from "../lib/firebase-project";
import { loginErrorMessage } from "../lib/login-errors";
test("local Firebase verification uses the configured client project when server-only project is absent",()=>{
 assert.equal(firebaseProjectId({NEXT_PUBLIC_FIREBASE_PROJECT_ID:"signal-9b304"}),"signal-9b304");
 assert.equal(firebaseProjectId({GOOGLE_CLOUD_PROJECT:"server-project",NEXT_PUBLIC_FIREBASE_PROJECT_ID:"client-project"}),"server-project");
 assert.throws(()=>firebaseProjectId({}),/未設定/);
});
test("login distinguishes incorrect credentials, unavailable authorization and server errors without raw provider details",()=>{
 assert.match(loginErrorMessage({code:"auth/invalid-credential"},"credentials"),/パスワード/);
 assert.match(loginErrorMessage({code:"auth/operation-not-allowed"},"credentials"),/有効/);
 assert.equal(loginErrorMessage({status:403,message:"ワークスペースへの招待が必要です"},"session"),"ワークスペースへの招待が必要です");
 assert.match(loginErrorMessage({status:500,message:"private connection string"},"session"),/サーバー/);
 assert.doesNotMatch(loginErrorMessage({message:"private Firebase credential"},"credentials"),/private/);
});
