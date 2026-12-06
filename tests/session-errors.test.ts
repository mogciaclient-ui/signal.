import test from "node:test";import assert from "node:assert/strict";import {sessionVerificationError} from "../lib/session-errors";
test("expired sessions require login, but temporary Firebase verification failures keep the loading/error flow",()=>{
 for(const code of ["auth/id-token-expired","auth/invalid-id-token","auth/user-disabled"])assert.equal(sessionVerificationError({code,message:"Token is invalid"}).status,401);
 assert.equal(sessionVerificationError({code:"auth/argument-error",message:"Error while making request: getaddrinfo ENOTFOUND"}).status,503);
 assert.equal(sessionVerificationError({code:"auth/internal-error",message:"Certificate fetch failed"}).status,503);
 assert.equal(sessionVerificationError(Error("unexpected verification failure")).status,503);
});
