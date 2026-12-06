import {AppError} from "./model";
type Box={type:string;start:number;end:number;payload:number};
function invalid():never{throw new AppError(400,"MP4動画を確認できません。H.264／AAC形式で書き出してください")}
function header(b:Buffer,start:number,end:number):Box{
 if(start+8>end)invalid();
 let size=b.readUInt32BE(start),payload=start+8;
 const type=b.toString("ascii",start+4,start+8);
 if(size===1){if(start+16>end)invalid();const n=b.readBigUInt64BE(start+8);if(n>BigInt(Number.MAX_SAFE_INTEGER))invalid();size=Number(n);payload+=8}
 if(size===0)size=end-start;
 if(size<payload-start||start+size>end)invalid();
 return {type,start,end:start+size,payload};
}
function children(b:Buffer,start=0,end=b.length){const boxes:Box[]=[];for(let pos=start;pos<end;){if(boxes.length>2000)invalid();const box=header(b,pos,end);boxes.push(box);pos=box.end}return boxes}
function child(b:Buffer,parent:Box,type:string){return children(b,parent.payload,parent.end).find(x=>x.type===type)}
function movieInfo(b:Buffer){
 const moov=children(b).find(x=>x.type==="moov");if(!moov)invalid();
 let video:{width:number;height:number;duration:number;codec:string}|undefined;
 for(const trak of children(b,moov.payload,moov.end).filter(x=>x.type==="trak")){
  const mdia=child(b,trak,"mdia"),hdlr=mdia&&child(b,mdia,"hdlr"),mdhd=mdia&&child(b,mdia,"mdhd");
  if(!mdia||!hdlr||!mdhd||hdlr.payload+12>hdlr.end)invalid();
  const handler=b.toString("ascii",hdlr.payload+8,hdlr.payload+12);
  if(!["vide","soun"].includes(handler))continue;
  const minf=child(b,mdia,"minf"),stbl=minf&&child(b,minf,"stbl"),stsd=stbl&&child(b,stbl,"stsd");
  if(!stsd||stsd.payload+8>stsd.end)invalid();
  const entries=children(b,stsd.payload+8,stsd.end);
  if(b.readUInt32BE(stsd.payload+4)!==entries.length||entries.length!==1)invalid();
  const entry=entries[0];
  if(handler==="soun"){if(entry.type!=="mp4a")invalid();continue}
  if(video||!["avc1","avc3"].includes(entry.type)||entry.payload+78>entry.end)invalid();
  const width=b.readUInt16BE(entry.payload+24),height=b.readUInt16BE(entry.payload+26);
  const avcc=children(b,entry.payload+78,entry.end).find(x=>x.type==="avcC");
  if(!avcc||avcc.end-avcc.payload<7||b[avcc.payload]!==1)invalid();
  const version=b[mdhd.payload];if(![0,1].includes(version))invalid();
  const timescaleOffset=mdhd.payload+(version===1?20:12),durationOffset=timescaleOffset+4;
  if(durationOffset+(version===1?8:4)>mdhd.end)invalid();
  const timescale=b.readUInt32BE(timescaleOffset),duration=version===1?Number(b.readBigUInt64BE(durationOffset)):b.readUInt32BE(durationOffset);
  if(!timescale||!Number.isSafeInteger(duration))invalid();
  video={width,height,duration:duration/timescale,codec:"H.264"};
 }
 if(!video)invalid();return video;
}
/** Reads bounded metadata ranges; never downloads the full video to the API server. */
export async function inspectMp4(size:number,read:(start:number,end:number)=>Promise<Buffer>){
 if(!Number.isSafeInteger(size)||size<24||size>100*1024*1024)invalid();
 let pos=0,moov:Buffer|undefined,ftyp=false,mdat=false,count=0;
 while(pos<size){
  if(++count>1000)invalid();
  const head=await read(pos,Math.min(pos+15,size-1));if(head.length<8)invalid();
  let length=head.readUInt32BE(0),offset=8;
  if(length===1){if(head.length<16)invalid();const n=head.readBigUInt64BE(8);if(n>BigInt(Number.MAX_SAFE_INTEGER))invalid();length=Number(n);offset=16}
  if(length===0)length=size-pos;
  if(length<offset||pos+length>size)invalid();
  const type=head.toString("ascii",4,8);
  if(type==="ftyp")ftyp=true;
  if(type==="mdat"&&length>offset)mdat=true;
  if(type==="moov"){if(moov||length>8*1024*1024)invalid();moov=await read(pos,pos+length-1);if(moov.length!==length)invalid();}
  pos+=length;
 }
 if(!ftyp||!mdat||!moov)invalid();return movieInfo(moov);
}
