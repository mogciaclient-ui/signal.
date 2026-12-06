import test from "node:test";
import assert from "node:assert/strict";
import sharp from "sharp";
import {normalizedImage,videoInfo} from "../lib/media";
import {inspectMp4} from "../lib/mp4";
test("Images are oriented, resized without cropping, flattened and stripped of source metadata",async()=>{
 const source=await sharp({create:{width:2400,height:3000,channels:4,background:{r:255,g:0,b:0,alpha:0.4}}}).png().toBuffer();
 const result=await normalizedImage(source);assert.equal(result.info.width,1080);assert.equal(result.info.height,1350);assert.ok(result.data.length<3*1024*1024);
 const meta=await sharp(result.data).metadata();assert.equal(meta.format,"jpeg");assert.equal(meta.hasAlpha,false);assert.equal(meta.exif,undefined);
 const rotated=await sharp({create:{width:1600,height:1280,channels:3,background:"white"}}).jpeg().withMetadata({orientation:6}).toBuffer();
 const oriented=await normalizedImage(rotated);assert.equal(oriented.info.width,1080);assert.equal(oriented.info.height,1350);
 const portrait=await sharp({create:{width:1080,height:1920,channels:3,background:"white"}}).png().toBuffer();
 await assert.rejects(normalizedImage(portrait),/縦横比/);assert.equal((await normalizedImage(portrait,true)).info.height,1920);
 await assert.rejects(normalizedImage(Buffer.from("not an image")),/読み込めません/);
});
function box(type:string,...data:Buffer[]){const body=Buffer.concat(data),b=Buffer.alloc(body.length+8);b.writeUInt32BE(b.length);b.write(type,4);body.copy(b,8);return b}
function mp4(codec="avc1",duration=10000){
 const handler=Buffer.alloc(12);handler.write("vide",8);
 const mdhd=Buffer.alloc(24);mdhd.writeUInt32BE(1000,12);mdhd.writeUInt32BE(duration,16);
 const entry=Buffer.alloc(78);entry.writeUInt16BE(1920,24);entry.writeUInt16BE(1080,26);
 const avcc=Buffer.from([1,100,0,31,255,225,0]);
 const entries=Buffer.alloc(8);entries.writeUInt32BE(1,4);
 const stsd=box("stsd",entries,box(codec,entry,box("avcC",avcc)));
 const moov=box("moov",box("trak",box("mdia",box("hdlr",handler),box("mdhd",mdhd),box("minf",box("stbl",stsd)))));
 return Buffer.concat([box("ftyp",Buffer.from("isom0000")),box("mdat",Buffer.alloc(100000)),moov]);
}
test("MP4 inspection reads bounded metadata, accepts H.264, and rejects forged files and codecs",async()=>{
 const bytes=mp4(),ranges:number[]=[];
 const result=await inspectMp4(bytes.length,async(a,b)=>{ranges.push(b-a+1);return bytes.subarray(a,b+1)});
 assert.deepEqual(videoInfo(result),{width:1920,height:1080,duration:10});assert.ok(ranges.reduce((a,b)=>a+b,0)<2000);
 const bad=mp4("hvc1");await assert.rejects(inspectMp4(bad.length,async(a,b)=>bad.subarray(a,b+1)),/H.264/);
 const long=mp4("avc1",601000);const info=await inspectMp4(long.length,async(a,b)=>long.subarray(a,b+1));assert.throws(()=>videoInfo(info),/3秒/);
 await assert.rejects(inspectMp4(100,async()=>Buffer.from("not mp4")),/MP4/);
 const corrupt=mp4();corrupt.writeUInt32BE(0xffffffff,0);await assert.rejects(inspectMp4(corrupt.length,async(a,b)=>corrupt.subarray(a,b+1)),/MP4/);
});
