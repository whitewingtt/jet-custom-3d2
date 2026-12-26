import {PPM,components,connect,repair,ring,crop,disk} from './geometry.mjs?v=5';
import {smoothMesh} from './smooth.mjs?v=5';
export function paintStroke(ctx,stroke){
 if(!stroke.points.length)return;
 const points=stroke.points;ctx.fillStyle='#152a25';ctx.strokeStyle='#152a25';ctx.lineCap='round';ctx.lineJoin='round';ctx.lineWidth=stroke.pen;
 ctx.beginPath();ctx.arc(points[0].x,points[0].y,stroke.pen/2,0,Math.PI*2);ctx.fill();
 if(points.length>1){ctx.beginPath();ctx.moveTo(points[0].x,points[0].y);for(let i=1;i<points.length;i++)ctx.lineTo(points[i].x,points[i].y);ctx.stroke();}
}
function alphaBounds(c){const ctx=c.getContext('2d',{willReadFrequently:true}),{data}=ctx.getImageData(0,0,c.width,c.height);let x0=c.width,y0=c.height,x1=-1,y1=-1;
 for(let y=0;y<c.height;y++)for(let x=0;x<c.width;x++)if(data[(y*c.width+x)*4+3]>100){x0=Math.min(x,x0);y0=Math.min(y,y0);x1=Math.max(x,x1);y1=Math.max(y,y1);}
 return x1<0?null:{x:x0,y:y0,w:x1-x0+1,h:y1-y0+1};
}
function makeMask(source,desiredWidth,bridge,hole,side,canvasOf){
 const b=alphaBounds(source);if(!b)return null;
 const scale=Math.min(desiredWidth*PPM/b.w,70*PPM/b.h),tw=Math.max(2,Math.round(b.w*scale)),th=Math.max(2,Math.round(b.h*scale)),pad=11*PPM;
 const w=tw+pad*2,h=th+pad*2,c=canvasOf(w,h),ctx=c.getContext('2d',{willReadFrequently:true});
 ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality='high';
 ctx.drawImage(source,b.x,b.y,b.w,b.h,pad,pad,tw,th);
 const data=ctx.getImageData(0,0,w,h).data,mask=new Uint8Array(w*h);
 // A sub-millimeter outline adds printable support to fine text strokes.
 for(let i=0;i<mask.length;i++)if(data[i*4+3]>105)mask[i]=1;
 const expanded=mask.slice(),r=Math.max(1,Math.round(PPM*.23));for(let i=0;i<mask.length;i++)if(mask[i]){
  const x=i%w,y=(i/w)|0;
  // Only boundary pixels can expand the exterior; avoid millions of redundant disks.
  if(x===0||y===0||x===w-1||y===h-1||!mask[i-1]||!mask[i+1]||!mask[i-w]||!mask[i+w])disk(expanded,w,h,x,y,r);
 }
 repair(expanded,w,h);
 const joins=connect(expanded,w,h,Math.max(bridge*PPM/2,1));
 ring(expanded,w,h,side,hole,bridge);repair(expanded,w,h);
 const trimmed=crop(expanded,w,h);const count=components(trimmed.mask,trimmed.w,trimmed.h).count;
 return {...trimmed,joins,count};
}

export function strokeBounds(strokes,includeBase=false){
 let x0=includeBase?0:Infinity,y0=includeBase?0:Infinity,x1=includeBase?800:-Infinity,y1=includeBase?340:-Infinity;
 for(const stroke of strokes)for(const p of stroke.points){
  const r=stroke.pen/2+4;x0=Math.min(x0,p.x-r);y0=Math.min(y0,p.y-r);x1=Math.max(x1,p.x+r);y1=Math.max(y1,p.y+r);
 }
 return Number.isFinite(x0)?{x0,y0,x1,y1}:null;
}
function drawSource(strokes,canvasOf){
 const b=strokeBounds(strokes);if(!b)return null;
 const w=Math.max(1,b.x1-b.x0),h=Math.max(1,b.y1-b.y0),scale=Math.min(4,2400/Math.max(w,h));
 const c=canvasOf(Math.ceil(w*scale),Math.ceil(h*scale)),ctx=c.getContext('2d',{willReadFrequently:true});
 ctx.scale(scale,scale);ctx.translate(-b.x0,-b.y0);for(const s of strokes)paintStroke(ctx,s);return c;
}
export function computeModel(source,snapshot,canvasOf){
 if(snapshot.mode==='draw')source=drawSource(snapshot.strokes,canvasOf);
 if(!source)return null;
 const solid=makeMask(source,snapshot.nameWidthMm,snapshot.bridgeMm,snapshot.holeMm,snapshot.ring,canvasOf);
 if(!solid)return null;if(solid.count!==1)throw Error('disconnected');
 return {mesh:smoothMesh(solid.mask,solid.w,solid.h,snapshot.thicknessMm),joins:solid.joins};
}
