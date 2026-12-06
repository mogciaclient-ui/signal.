import {IMAGE_INPUT_BYTES,IMAGE_UPLOAD_BYTES} from "../lib/media-policy";
/** Compress before transport so image uploads stay below the hosting request limit. */
export async function prepareImage(file:File,story=false):Promise<File>{
 if(!["image/jpeg","image/png"].includes(file.type)||file.size>IMAGE_INPUT_BYTES)throw Error("画像は25MB以内のJPEGまたはPNGを選択してください");
 const bitmap=await createImageBitmap(file);
 try {
  const {width,height}=bitmap;
  if(!width||!height||width*height>40_000_000)throw Error("画像は4000万画素以内で選択してください");
  const ratio=width/height;
  if(ratio<(story?9/16-0.01:0.8)||ratio>1.91)throw Error(story?"ストーリーズの画像は9:16〜1.91:1にしてください":"画像の縦横比は4:5〜1.91:1にしてください");
  const scale=Math.min(1,1080/width,1920/height),canvas=document.createElement("canvas");
  canvas.width=Math.round(width*scale);canvas.height=Math.round(height*scale);
  const ctx=canvas.getContext("2d");if(!ctx)throw Error("画像を調整できませんでした");
  ctx.fillStyle="#fff";ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);
  for(const quality of [0.88,0.78,0.65]){
   const blob=await new Promise<Blob>((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(Error("画像を調整できませんでした")),"image/jpeg",quality));
   if(blob.size<=IMAGE_UPLOAD_BYTES)return new File([blob],file.name.replace(/\.[^.]+$/,"")+".jpg",{type:"image/jpeg"});
  }
  throw Error("画像の容量を小さくして再度選択してください");
 }finally{bitmap.close()}
}
