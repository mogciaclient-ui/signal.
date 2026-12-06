import test from "node:test";
import assert from "node:assert/strict";
import { formatPerformance } from "../lib/insight-breakdown";
import type { Post, Metric } from "../lib/model";
test("format comparison uses only eligible posts, newest lifetime metrics and observed denominators", () => {
 const post=(id:string, extra:Partial<Post>={})=>({id,format:"image",status:"published",publishedAt:"2026-12-04T10:00:00Z",...extra}) as Post;
 const metric=(postId:string,value:number,measuredOn="2026-12-06")=>({postId,value,measuredOn,key:"reach",period:"lifetime"}) as Metric;
 const groups=formatPerformance([post("a"),post("missing"),post("draft",{status:"draft"}),post("old",{publishedAt:"2025-01-01"}),post("future",{publishedAt:"2027-01-01"}),post("story",{placement:"story"})],[metric("a",100,"2026-12-05"),metric("a",200),metric("story",0),metric("draft",999)],"reach",Date.parse("2026-12-01"),Date.parse("2026-12-07"));
 assert.deepEqual(groups,[{format:"image",posts:2,measured:1,total:200,average:200},{format:"story",posts:1,measured:1,total:0,average:0}]);
 assert.equal(formatPerformance([post("missing")],[],"reach",0,Date.parse("2027-01-01"))[0].average,null);
});
