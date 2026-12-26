// 3MF Core package + separate printable solids. All geometry uses millimeters.
import {PPM,meshFromMask,binarySTL} from './geometry.mjs';
const encoder=new TextEncoder();
const xmlEscape=s=>String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
const num=n=>Number(n.toFixed(6)).toString();
export const topIndex=(x,w,colorCount)=>colorCount===1?0:Math.min(colorCount-1,1+Math.floor(Math.max(0,x)*(colorCount-1)/w));
export function makeParts(mask,w,h,depth,topHeight,palette){
 const n=palette.length;if(n<1||n>4)throw Error('Color count must be 1–4');
 if(n===1)return [{mask,depth,z:0,color:palette[0],label:'Main'}];
 const top=Math.max(.2,Math.min(topHeight,depth-.8)),base=depth-top;
 const out=[{mask,depth:base,z:0,color:palette[0],label:'Base'}];
 for(let i=1;i<n;i++){
  const m=new Uint8Array(mask.length);
  for(let x=0;x<w;x++)if(topIndex(x,w,n)===i)for(let y=0;y<h;y++)m[y*w+x]=mask[y*w+x];
  if(m.some(Boolean))out.push({mask:m,depth:top,z:base,color:palette[i],label:'Top '+i});
 }
 return out;
}
function meshXML(part,w,h){
 const stride=w+1,plane=stride*(h+1),ids=new Int32Array(plane*2);ids.fill(-1);
 const vertices=[],triangles=[];let count=0;
 function vertex(x,y,z){
  const k=z*plane+y*stride+x;if(ids[k]>=0)return ids[k];const id=count++;ids[k]=id;
  vertices.push('<vertex x="'+num((x-w/2)/PPM)+'" y="'+num((h/2-y)/PPM)+'" z="'+num(part.z+z*part.depth)+'"/>');return id;
 }
 function tri(a,b,c){triangles.push('<triangle v1="'+a+'" v2="'+b+'" v3="'+c+'"/>');}
 function quad(a,b,c,d){tri(a,b,c);tri(a,c,d);}
 const m=part.mask;
 for(let y=0;y<h;y++)for(let x=0;x<w;x++)if(m[y*w+x]){
  const A=vertex(x,y+1,0),B=vertex(x+1,y+1,0),C=vertex(x+1,y,0),D=vertex(x,y,0),E=vertex(x,y+1,1),F=vertex(x+1,y+1,1),G=vertex(x+1,y,1),H=vertex(x,y,1);
  quad(E,F,G,H);quad(D,C,B,A);
  if(x===0||!m[y*w+x-1])quad(A,E,H,D);
  if(x===w-1||!m[y*w+x+1])quad(B,C,G,F);
  if(y===0||!m[(y-1)*w+x])quad(D,H,G,C);
  if(y===h-1||!m[(y+1)*w+x])quad(A,B,F,E);
 }
 return '<mesh><vertices>'+vertices.join('')+'</vertices><triangles>'+triangles.join('')+'</triangles></mesh>';
}
const crcTable=Uint32Array.from({length:256},(_,i)=>{let c=i;for(let k=0;k<8;k++)c=(c&1)?0xedb88320^(c>>>1):c>>>1;return c>>>0;});
export function crc32(bytes){let c=0xffffffff;for(let i=0;i<bytes.length;i++)c=crcTable[(c^bytes[i])&255]^(c>>>8);return (c^0xffffffff)>>>0;}
async function packed(bytes){
 if(typeof CompressionStream==='undefined')return{data:bytes,method:0};
 try{
  const stream=new Blob([bytes]).stream().pipeThrough(new CompressionStream('deflate-raw'));
  const data=new Uint8Array(await new Response(stream).arrayBuffer());
  if(data.length<bytes.length)return{data,method:8};
 }catch{}
 return{data:bytes,method:0};
}
// ZIP32: OPC/3MF uses normal ZIP entries, CRC32, local and central directory records.
export async function zipFiles(entries){
 const chunks=[],central=[];let offset=0,centralSize=0;
 for(const entry of entries){
  const name=encoder.encode(entry.name),bytes=typeof entry.data==='string'?encoder.encode(entry.data):new Uint8Array(entry.data);
  const {data,method}=await packed(bytes),crc=crc32(bytes);
  const header=new Uint8Array(30+name.length),v=new DataView(header.buffer);
  v.setUint32(0,0x04034b50,true);v.setUint16(4,20,true);v.setUint16(6,0x800,true);v.setUint16(8,method,true);v.setUint16(12,0x21,true);
  v.setUint32(14,crc,true);v.setUint32(18,data.length,true);v.setUint32(22,bytes.length,true);v.setUint16(26,name.length,true);header.set(name,30);
  const c=new Uint8Array(46+name.length),cv=new DataView(c.buffer);
  cv.setUint32(0,0x02014b50,true);cv.setUint16(4,20,true);cv.setUint16(6,20,true);cv.setUint16(8,0x800,true);cv.setUint16(10,method,true);cv.setUint16(14,0x21,true);
  cv.setUint32(16,crc,true);cv.setUint32(20,data.length,true);cv.setUint32(24,bytes.length,true);cv.setUint16(28,name.length,true);cv.setUint32(42,offset,true);c.set(name,46);
  chunks.push(header,data);central.push(c);offset+=header.length+data.length;centralSize+=c.length;
 }
 const e=new Uint8Array(22),ev=new DataView(e.buffer);ev.setUint32(0,0x06054b50,true);ev.setUint16(8,central.length,true);ev.setUint16(10,central.length,true);ev.setUint32(12,centralSize,true);ev.setUint32(16,offset,true);
 return new Blob([...chunks,...central,e],{type:'application/zip'});
}
export async function export3MF(parts,w,h,title){
 const mats=parts.map(p=>'<base name="'+xmlEscape(p.label)+'" displaycolor="'+xmlEscape(p.color.toUpperCase())+'FF"/>').join('');
 const objects=parts.map((p,i)=>'<object id="'+(i+2)+'" name="'+xmlEscape(p.label)+'" type="model" pid="1" pindex="'+i+'">'+meshXML(p,w,h)+'</object>').join('');
 const assembly=parts.length+2;
 const comps=parts.map((p,i)=>'<component objectid="'+(i+2)+'"/>').join('');
 const model='<?xml version="1.0" encoding="UTF-8"?><model unit="millimeter" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02"><metadata name="Title">'+xmlEscape(title)+'</metadata><metadata name="Application">JET Keychain Studio</metadata><resources><basematerials id="1">'+mats+'</basematerials>'+objects+'<object id="'+assembly+'" name="'+xmlEscape(title)+'" type="model"><components>'+comps+'</components></object></resources><build><item objectid="'+assembly+'" transform="1 0 0 0 1 0 0 0 1 '+num(w/PPM/2)+' '+num(h/PPM/2)+' 0"/></build></model>';
 return zipFiles([
  {name:'[Content_Types].xml',data:'<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/></Types>'},
  {name:'_rels/.rels',data:'<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel" Target="/3D/3dmodel.model"/></Relationships>'},
  {name:'3D/3dmodel.model',data:model}
 ]);
}
export async function exportSTLParts(parts,w,h){
 const entries=parts.map((p,i)=>({name:('0'+(i+1)).slice(-2)+'-'+p.label.replace(/ /g,'-')+'-'+p.color.slice(1)+'.stl',data:binarySTL(meshFromMask(p.mask,w,h,p.depth,p.z))}));
 entries.push({name:'README.txt',data:'JET Keychain Studio | mm\nImport all STL files together as a single object with multiple parts, preserving each original coordinate. Assign matching filament slots by color in your slicer. Do not auto-arrange individual parts. Slice and inspect before printing.\n'});
 return zipFiles(entries);
}
