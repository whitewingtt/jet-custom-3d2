// Contour-based, indexed, watertight extrusion in millimeters.
import earcut, {deviation} from './earcut.mjs';
import {PPM} from './geometry.mjs?v=5';
const cross=(a,b,c)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
function area(loop){let s=0;for(let i=0,j=loop.length-1;i<loop.length;j=i++)s+=loop[j][0]*loop[i][1]-loop[i][0]*loop[j][1];return s/2;}
function distanceSq(p,a,b){const dx=b[0]-a[0],dy=b[1]-a[1],q=dx*dx+dy*dy,t=q?Math.max(0,Math.min(1,((p[0]-a[0])*dx+(p[1]-a[1])*dy)/q)):0;return (p[0]-a[0]-dx*t)**2+(p[1]-a[1]-dy*t)**2;}
function simplifyOpen(points,tol){
 const keep=new Uint8Array(points.length);keep[0]=keep[points.length-1]=1;const todo=[[0,points.length-1]];
 while(todo.length){const [a,b]=todo.pop();let max=tol*tol,k=-1;for(let i=a+1;i<b;i++){const d=distanceSq(points[i],points[a],points[b]);if(d>max){max=d;k=i;}}if(k>=0){keep[k]=1;todo.push([a,k],[k,b]);}}
 return points.filter((_,i)=>keep[i]);
}
function simplifyLoop(p,tol){
 // Two distant anchors prevent closed-contour endpoint artifacts.
 let a=0,b=0;for(let i=1;i<p.length;i++)if(p[i][0]<p[a][0])a=i;
 for(let i=0;i<p.length;i++)if((p[i][0]-p[a][0])**2+(p[i][1]-p[a][1])**2>(p[b][0]-p[a][0])**2+(p[b][1]-p[a][1])**2)b=i;
 if(a>b)[a,b]=[b,a];const r=simplifyOpen(p.slice(a,b+1),tol).slice(0,-1).concat(simplifyOpen(p.slice(b).concat(p.slice(0,a+1)),tol).slice(0,-1));
 return r.length>=3&&Math.sign(area(r))===Math.sign(area(p))?r:p;
}
function contours(mask,w,h){
 const stride=w+1,next=new Map();
 function edge(x1,y1,x2,y2){const a=y1*stride+x1,b=y2*stride+x2;if(next.has(a))throw Error('Ambiguous contour');next.set(a,b);}
 for(let y=0;y<h;y++)for(let x=0;x<w;x++)if(mask[y*w+x]){
  if(y===0||!mask[(y-1)*w+x])edge(x+1,y,x,y);
  if(y===h-1||!mask[(y+1)*w+x])edge(x,y+1,x+1,y+1);
  if(x===0||!mask[y*w+x-1])edge(x,y,x,y+1);
  if(x===w-1||!mask[y*w+x+1])edge(x+1,y+1,x+1,y);
 }
 const loops=[];
 while(next.size){const start=next.keys().next().value;let k=start;const points=[];do{points.push([(k%stride-w/2)/PPM,(h/2-Math.floor(k/stride))/PPM]);const n=next.get(k);if(n===undefined)throw Error('Open contour');next.delete(k);k=n;}while(k!==start);if(points.length>=3)loops.push(points);}
 return loops;
}
// Smooth the tiny grid stair steps before simplification. Two short binomial passes
// move the contour only a fraction of a millimeter, retaining deliberate sharp corners.
function smoothContour(loop){
 if(loop.length<12)return loop;
 let result=loop;
 const weights=[1,4,6,4,1];
 for(let pass=0;pass<2;pass++){
  const n=result.length;result=result.map((_,i)=>{
   let x=0,y=0;for(let j=-2;j<=2;j++){const p=result[(i+j+n)%n],w=weights[j+2];x+=p[0]*w;y+=p[1]*w;}return [x/16,y/16];
  });
 }
 return Math.sign(area(result))===Math.sign(area(loop))?result:loop;
}
function planarize(loops){
 const outer=loops.filter(x=>area(x)>0),holes=loops.filter(x=>area(x)<0);
 if(outer.length!==1)throw Error('Expected one connected contour');
 const vertices=outer.concat(holes).flat(),indices=[];let n=outer[0].length;
 for(const h of holes){indices.push(n);n+=h.length;}
 const flat=vertices.flat(),raw=earcut(flat,indices),triangles=[];
 if(!raw.length||deviation(flat,indices,2,raw)>1e-5)throw Error('Contour triangulation mismatch');
 for(let i=0;i<raw.length;i+=3){const a=raw[i],b=raw[i+1],c=raw[i+2],s=cross(vertices[a],vertices[b],vertices[c]);if(Math.abs(s)>1e-11)triangles.push(s>0?[a,b,c]:[a,c,b]);}
 return {vertices,triangles,loops};
}
// Earcut can legally omit collinear vertices and bridge a hole along an existing edge.
// Split any resulting T-junctions before extrusion, so shared edges have identical endpoints.
function splitTJunctions(planar){
 const {vertices,triangles}=planar,used=[...new Set(triangles.flat())],out=[];
 for(const t of triangles){
  const perimeter=[];
  for(let j=0;j<3;j++){
   const a=t[j],b=t[(j+1)%3],p=vertices[a],q=vertices[b],dx=q[0]-p[0],dy=q[1]-p[1],len2=dx*dx+dy*dy;
   const mid=[];for(const k of used){if(k===a||k===b)continue;const v=vertices[k],f=((v[0]-p[0])*dx+(v[1]-p[1])*dy)/len2;if(f>1e-7&&f<1-1e-7&&Math.abs(cross(p,q,v))<1e-9)mid.push([f,k]);}
   mid.sort((l,r)=>l[0]-r[0]);perimeter.push(a,...mid.map(e=>e[1]));
  }
  if(perimeter.length===3){out.push(t);continue;}
  const center=t.reduce((c,k)=>[c[0]+vertices[k][0]/3,c[1]+vertices[k][1]/3],[0,0]),n=vertices.length;vertices.push(center);
  for(let j=0;j<perimeter.length;j++)out.push([perimeter[j],perimeter[(j+1)%perimeter.length],n]);
 }
 return {...planar,vertices,triangles:out};
}
function boundary(triangles){
 const edges=new Map();
 for(const t of triangles)for(let i=0;i<3;i++){const a=t[i],b=t[(i+1)%3],key=a<b?a+':'+b:b+':'+a;const old=edges.get(key);if(old){if(old[0]===a||old[2]!==1)throw Error('Non-manifold planar face');old[2]++;}else edges.set(key,[a,b,1]);}
 return [...edges.values()].filter(e=>e[2]===1).map(e=>e.slice(0,2));
}
function checkBoundary(p){
 // Every boundary vertex must have exactly one incoming and outgoing edge.
 const edges=boundary(p.triangles),ins=new Map(),outs=new Map();for(const [a,b] of edges){outs.set(a,(outs.get(a)||0)+1);ins.set(b,(ins.get(b)||0)+1);}
 for(const [a,count] of outs)if(count!==1||ins.get(a)!==1)throw Error('Non-manifold contour');
 // Ensure triangulation preserved all holes and the exterior, even if collinear points are removed.
 let count=0;const links=new Map(edges);
 while(links.size){let a=links.keys().next().value,k=a;do{const b=links.get(k);if(b===undefined)throw Error('Broken boundary');links.delete(k);k=b;}while(k!==a);count++;}
 if(p.loops&&count!==p.loops.length)throw Error('Contour topology mismatch');
 return edges;
}
export function smoothPlanar(mask,w,h){
 const raw=contours(mask,w,h);
 // Subpixel-scale contour simplification removes stair steps without losing sharp corners.
 for(const [tol,filtered] of [[.019,true],[.027,true],[.04,true],[.035,false],[.025,false],[0,false]]){
  try{const loops=raw.map(p=>simplifyLoop(filtered?smoothContour(p):p,tol));let p=planarize(loops);try{checkBoundary(p);}catch{p=splitTJunctions(p);checkBoundary(p);}return {...p,width:w/PPM,height:h/PPM,minX:-w/PPM/2,maxX:w/PPM/2};}catch(e){if(!tol)throw e;}
 }
}
function clip(poly,x,greater){
 const out=[];for(let i=0;i<poly.length;i++){const a=poly[i],b=poly[(i+1)%poly.length],ia=greater?a[0]>=x-1e-9:a[0]<=x+1e-9,ib=greater?b[0]>=x-1e-9:b[0]<=x+1e-9;if(ia)out.push(a);if(ia!==ib){const t=(x-a[0])/(b[0]-a[0]);out.push([x,a[1]+(b[1]-a[1])*t]);}}return out;
}
export function clipBand(planar,lo,hi){
 const vertices=[],triangles=[],ids=new Map();
 function vertex(p){const x=Math.round(p[0]*1e6),y=Math.round(p[1]*1e6),key=x+':'+y;if(ids.has(key))return ids.get(key);const i=vertices.length;vertices.push([x/1e6,y/1e6]);ids.set(key,i);return i;}
 for(const tri of planar.triangles){
  const poly=clip(clip(tri.map(i=>planar.vertices[i]),lo,true),hi,false);if(poly.length<3)continue;
  const idx=poly.map(vertex).filter((x,i,a)=>i===0||x!==a[i-1]);if(idx[0]===idx.at(-1))idx.pop();
  for(let i=1;i+1<idx.length;i++){const a=idx[0],b=idx[i],c=idx[i+1],s=cross(vertices[a],vertices[b],vertices[c]);if(s>1e-10)triangles.push([a,b,c]);}
 }
 let p={vertices,triangles};if(triangles.length)try{checkBoundary(p)}catch{p=splitTJunctions(p);checkBoundary(p);}return p;
}
export function extrude(planar,depth,z0=0,preview=false){
 const {vertices:xy,triangles:top}=planar,n=xy.length,positions=xy.map(([x,y])=>[x,y,z0]).concat(xy.map(([x,y])=>[x,y,z0+depth])),faces=[];let surface=0;
 for(const [a,b,c] of top){faces.push([a+n,b+n,c+n],[c,b,a]);surface+=cross(xy[a],xy[b],xy[c])/2;}
 for(const [a,b] of checkBoundary(planar))faces.push([a,b,b+n],[a,b+n,a+n]);
 const out={positions,faces,triangles:faces.length,depth,volume:surface*depth,planar,width:planar.width,height:planar.height};
 if(preview){const vertices=new Float32Array(faces.length*18);let k=0;for(const face of faces){const [a,b,c]=face.map(i=>positions[i]),u=b.map((x,i)=>x-a[i]),v=c.map((x,i)=>x-a[i]),normal=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]],len=Math.hypot(...normal);for(const p of [a,b,c]){vertices.set(p,k);vertices.set(normal.map(x=>x/len),k+3);k+=6;}}out.vertices=vertices;}
 return out;
}
export function smoothMesh(mask,w,h,depth){return extrude(smoothPlanar(mask,w,h),depth,0,true);}
