import {defaultDesign,colorCode,type VisualDesign} from "../lib/brand-design";
import type { StudioDraft } from "../lib/model";
export function wrapLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
) {
  const lines: string[] = [];
  for (const paragraph of text.split("\n")) {
    let line = "";
    for (const char of paragraph) {
      if (line && ctx.measureText(line + char).width > maxWidth) {
        lines.push(line);
        line = "";
      }
      line += char;
    }
    lines.push(line);
  }
  return lines;
}
export async function drawStudioSlide(
  canvas: HTMLCanvasElement,
  slide: StudioDraft["slides"][number],
  brand: string,
  logo?: StudioDraft["logo"],
  settings?:VisualDesign,
) {
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("画像プレビューを作成できません。");
  canvas.width = 1080;
  canvas.height = 1080;
  await document.fonts.ready;
  const design=settings||defaultDesign(),[primary,background,ink]=design.colors.map(colorCode);
  ctx.fillStyle=background;ctx.fillRect(0,0,1080,1080);
  if(slide.background){const image=new Image();image.src=`/api/media/${slide.background.id}`;await image.decode();const scale=Math.max(1080/image.naturalWidth,1080/image.naturalHeight);const w=image.naturalWidth*scale,h=image.naturalHeight*scale;ctx.drawImage(image,(1080-w)/2,(1080-h)/2,w,h)}
  const top=design.layout==="photo"?574:48;
  if(design.showHeadline||design.showBody){
   ctx.fillStyle=design.layout==="photo"?"rgba(0,0,0,.72)":"rgba(255,255,255,.94)";
   ctx.fillRect(48,top,984,438);ctx.fillStyle=primary;
   if(design.layout==="editorial")ctx.fillRect(48,top,984,16);else ctx.fillRect(48,top,12,438);
   let headlineSize=58,headlines:string[]=[];
   do{ctx.font=`700 ${headlineSize}px sans-serif`;headlines=design.showHeadline?wrapLines(ctx,slide.headline,868):[];if(headlines.length<=3)break;headlineSize-=4}while(headlineSize>=38);
   if(headlines.length>3)throw Error("見出しを短くしてください");
   const headlineStep=headlineSize+16,bodyY=top+100+headlines.length*headlineStep;
   let bodySize=30,body:string[]=[];
   do{ctx.font=`400 ${bodySize}px sans-serif`;body=design.showBody?wrapLines(ctx,slide.body,868):[];if(bodyY+Math.max(0,body.length-1)*(bodySize+8)<=top+407)break;bodySize-=2}while(bodySize>=20);
   if(bodyY+Math.max(0,body.length-1)*(bodySize+8)>top+407)throw Error("本文を短くしてください");
   ctx.fillStyle=design.layout==="photo"?"#ffffff":ink;
   ctx.font=`700 ${headlineSize}px sans-serif`;headlines.forEach((line,i)=>ctx.fillText(line,100,top+80+i*headlineStep));
   ctx.font=`400 ${bodySize}px sans-serif`;body.forEach((line,i)=>ctx.fillText(line,100,bodyY+i*(bodySize+8)));
  }
  if (brand.trim() || logo) {
    ctx.fillStyle = "rgba(255,255,255,.94)";
    ctx.fillRect(48, design.layout==="photo"?48:946, 984, 86);
    ctx.fillStyle = "#222";
    ctx.font = "600 30px sans-serif";
    ctx.fillText(brand, logo ? 174 : 84, design.layout==="photo"?103:1001, logo ? 822 : 912);
    if (logo) {
      const image = new Image();
      image.src = `/api/media/${logo.id}`;
      await image.decode();
      ctx.drawImage(image, 68, design.layout==="photo"?59:957, 64, 64);
    }
  }
}
