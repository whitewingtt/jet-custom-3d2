// Printable solid grid extrusion. Distances and dimensions in millimeters.
export const PPM=12;
export function components(mask,w,h) {
 const labels=new Int32Array(mask.length);const queue=new Int32Array(mask.length);let count=0;
 for(let i=0;i<mask.length;i++) if(mask[i]&&!labels[i]){
  count++;let a=0,b=1;queue[0]=i;labels[i]=count;
  while(a<b){let p=queue[a++],x=p%w,y=(p/w)|0;
   for(const q of [x>0?p-1:-1,x<w-1?p+1:-1,y>0?p-w:-1,y<h-1?p+w:-1])if(q>=0&&mask[q]&&!labels[q]){labels[q]=count;queue[b++]=q;}
  }
 }
 return {count,labels};
}
export function disk(mask,w,h,x,y,r,value=1){
 const rr=r*r;
 for(let j=Math.max(0,Math.ceil(y-r));j<=Math.min(h-1,Math.floor(y+r));j++)
 for(let i=Math.max(0,Math.ceil(x-r));i<=Math.min(w-1,Math.floor(x+r));i++)
  if((i-x)**2+(j-y)**2<=rr)mask[j*w+i]=value;
}
export function line(mask,w,h,x1,y1,x2,y2,r){
 const n=Math.max(1,Math.ceil(Math.hypot(x2-x1,y2-y1)*1.5));
 for(let i=0;i<=n;i++)disk(mask,w,h,x1+(x2-x1)*i/n,y1+(y2-y1)*i/n,r);
}
export function bounds(mask,w,h){
 let x0=w,y0=h,x1=-1,y1=-1;
 for(let y=0;y<h;y++)for(let x=0;x<w;x++)if(mask[y*w+x]){x0=Math.min(x,x0);y0=Math.min(y,y0);x1=Math.max(x,x1);y1=Math.max(y,y1);}
 if(x1<0)return null;
 return{x0,y0,x1,y1,width:x1-x0+1,height:y1-y0+1};
}
export function connect(mask,w,h,r){
 const {count,labels}=components(mask,w,h);if(count<2)return 0;
 const origin=new Int32Array(mask.length),distance=new Int32Array(mask.length),queue=new Int32Array(mask.length);
 let end=0;for(let i=0;i<mask.length;i++)if(labels[i]){origin[i]=i;queue[end++]=i;}
 const edges=new Map();
 for(let head=0;head<end;head++){
  const p=queue[head],x=p%w,y=(p/w)|0;
  for(const q of [x>0?p-1:-1,x<w-1?p+1:-1,y>0?p-w:-1,y<h-1?p+w:-1]){
   if(q<0)continue;
   if(!labels[q]){labels[q]=labels[p];origin[q]=origin[p];distance[q]=distance[p]+1;queue[end++]=q;}
   else if(labels[p]!==labels[q]){
    const a=origin[p],b=origin[q],dist=Math.hypot(a%w-b%w,Math.floor(a/w)-Math.floor(b/w));
    const key=Math.min(labels[p],labels[q])+':'+Math.max(labels[p],labels[q]);
    if(!edges.has(key)||edges.get(key).dist>dist)edges.set(key,{a,b,dist,c1:labels[p],c2:labels[q]});
   }
  }
 }
 const parent=Array.from({length:count+1},(_,i)=>i);const root=i=>{while(i!==parent[i]){parent[i]=parent[parent[i]];i=parent[i];}return i;};
 let added=0;
 for(const e of [...edges.values()].sort((a,b)=>a.dist-b.dist)){
  const a=root(e.c1),b=root(e.c2);if(a===b)continue;parent[a]=b;
  line(mask,w,h,e.a%w,Math.floor(e.a/w),e.b%w,Math.floor(e.b/w),r);added++;
  if(added===count-1)break;
 }
 return added;
}
// Remove diagonal-only contacts, preventing non-manifold vertical edges at grid corners.
export function repair(mask,w,h){
 let changed=true;
 while(changed){changed=false;for(let y=0;y<h-1;y++)for(let x=0;x<w-1;x++){const p=y*w+x,a=mask[p],b=mask[p+1],c=mask[p+w],d=mask[p+w+1];
  if(a&&d&&!b&&!c){mask[p+1]=1;changed=true;}
  else if(b&&c&&!a&&!d){mask[p]=1;changed=true;}
 }}
}
export function ring(mask,w,h,side,diameter,bridge){
 if(side==='none')return;
 const b=bounds(mask,w,h),r=(diameter/2+2)*PPM,inner=diameter/2*PPM;
 let cx,cy;
 if(side==='left'){cx=b.x0-r-PPM*.8;cy=(b.y0+b.y1)/2;}
 else if(side==='right'){cx=b.x1+r+PPM*.8;cy=(b.y0+b.y1)/2;}
 else{cx=(b.x0+b.x1)/2;cy=b.y0-r-PPM*.8;}
 let near=-1,dist=Infinity;
 for(let y=b.y0;y<=b.y1;y++)for(let x=b.x0;x<=b.x1;x++)if(mask[y*w+x]){const d=(x-cx)**2+(y-cy)**2;if(d<dist){dist=d;near=y*w+x;}}
 disk(mask,w,h,cx,cy,r);
 line(mask,w,h,cx,cy,near%w,Math.floor(near/w),Math.max(bridge*PPM/2,PPM));
 disk(mask,w,h,cx,cy,inner,0);
}
export function crop(mask,w,h){
 const b=bounds(mask,w,h);if(!b)throw Error('empty');
 const out=new Uint8Array(b.width*b.height);for(let y=0;y<b.height;y++)out.set(mask.subarray((b.y0+y)*w+b.x0,(b.y0+y)*w+b.x1+1),y*b.width);
 return{mask:out,w:b.width,h:b.height};
}
export function meshFromMask(mask,w,h,thickness,z0=0){
 let cells=0,sides=0;
 for(let y=0;y<h;y++)for(let x=0;x<w;x++)if(mask[y*w+x]){cells++;if(x===0||!mask[y*w+x-1])sides++;if(x===w-1||!mask[y*w+x+1])sides++;if(y===0||!mask[(y-1)*w+x])sides++;if(y===h-1||!mask[(y+1)*w+x])sides++;}
 const count=cells*4+sides*2,vertices=new Float32Array(count*18);let p=0;
 function tri(a,b,c,n){for(const v of [a,b,c]){vertices.set(v,p);vertices.set(n,p+3);p+=6;}}
 function quad(a,b,c,d,n){tri(a,b,c,n);tri(a,c,d,n);}
 for(let y=0;y<h;y++)for(let x=0;x<w;x++)if(mask[y*w+x]){
  let l=(x-w/2)/PPM,r=(x+1-w/2)/PPM,t=(h/2-y)/PPM,b=(h/2-y-1)/PPM,z=z0+thickness;
  const A=[l,b,z0],B=[r,b,z0],C=[r,t,z0],D=[l,t,z0],E=[l,b,z],F=[r,b,z],G=[r,t,z],H=[l,t,z];
  quad(E,F,G,H,[0,0,1]);quad(D,C,B,A,[0,0,-1]);
  if(x===0||!mask[y*w+x-1])quad(A,E,H,D,[-1,0,0]);
  if(x===w-1||!mask[y*w+x+1])quad(B,C,G,F,[1,0,0]);
  if(y===0||!mask[(y-1)*w+x])quad(D,H,G,C,[0,1,0]);
  if(y===h-1||!mask[(y+1)*w+x])quad(A,B,F,E,[0,-1,0]);
 }
 return{vertices,triangles:count,width:w/PPM,height:h/PPM,depth:thickness,volume:cells/PPM**2*thickness};
}
export function binarySTL(mesh){
 const buffer=new ArrayBuffer(84+mesh.triangles*50),dv=new DataView(buffer);
 new Uint8Array(buffer,0,80).set(new TextEncoder().encode('JET KEYCHAIN STUDIO | millimeters | connected solid'));
 dv.setUint32(80,mesh.triangles,true);
 for(let i=0;i<mesh.triangles;i++){
  const p=i*18;let off=84+i*50;
  for(let k=3;k<6;k++,off+=4)dv.setFloat32(off,mesh.vertices[p+k],true);
  for(let n=0;n<3;n++)for(let k=0;k<3;k++,off+=4)dv.setFloat32(off,mesh.vertices[p+n*6+k],true);
 }
 return buffer;
}
