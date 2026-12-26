// 3MF Core mesh materials + slicer-specific per-volume filament assignments.
import {clipBand,extrude} from './smooth.mjs?v=4';
const encoder=new TextEncoder();
const xmlEscape=s=>String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
const num=n=>Number(n.toFixed(6)).toString();
export const bandIndex=(x,planar,n)=>n===1?0:Math.min(n-1,1+Math.floor(Math.max(0,x-planar.minX)*(n-1)/(planar.maxX-planar.minX)));
export function makeParts(planar,depth,topHeight,palette){
 const n=palette.length;if(n<1||n>4)throw Error('Color count must be 1–4');
 if(n===1)return [{mesh:extrude(planar,depth),color:palette[0],label:'Main',slot:1}];
 const top=Math.max(.2,Math.min(topHeight,depth-.8)),base=depth-top;
 const out=[{mesh:extrude(planar,base),color:palette[0],label:'Base',slot:1}];
 const width=planar.maxX-planar.minX;
 for(let i=1;i<n;i++){
  const p=n===2?planar:clipBand(planar,planar.minX+(i-1)*width/(n-1),planar.minX+i*width/(n-1));
  if(!p.triangles.length)throw Error('Empty color region');
  out.push({mesh:extrude(p,top,base),color:palette[i],label:n===2?'Top':['','Top left',n===3?'Top right':'Top center','Top right'][i],slot:i+1});
 }
 return out;
}
function meshXML(part,index){
 const {positions,faces}=part.mesh;
 const vertices=positions.map(([x,y,z])=>'<vertex x="'+num(x)+'" y="'+num(y)+'" z="'+num(z)+'"/>').join('');
 const triangles=faces.map(([a,b,c])=>'<triangle v1="'+a+'" v2="'+b+'" v3="'+c+'" pid="1" p1="'+index+'" p2="'+index+'" p3="'+index+'"/>').join('');
 return '<mesh><vertices>'+vertices+'</vertices><triangles>'+triangles+'</triangles></mesh>';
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
export async function export3MF(parts,planar,title){
 const mats=parts.map(p=>'<base name="'+xmlEscape(p.label)+'" displaycolor="'+xmlEscape(p.color.toUpperCase())+'FF"/>').join('');
 const objects=parts.map((p,i)=>'<object id="'+(i+2)+'" name="'+xmlEscape(p.label)+'" type="model" pid="1" pindex="'+i+'">'+meshXML(p,i)+'</object>').join('');
 const assembly=parts.length+2;
 const comps=parts.map((p,i)=>'<component objectid="'+(i+2)+'"/>').join('');
 const model='<?xml version="1.0" encoding="UTF-8"?><model unit="millimeter" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02" xmlns:BambuStudio="http://schemas.bambulab.com/package/2021"><metadata name="Title">'+xmlEscape(title)+'</metadata><metadata name="Application">JET Keychain Studio</metadata><metadata name="BambuStudio:3mfVersion">1</metadata><resources><basematerials id="1">'+mats+'</basematerials>'+objects+'<object id="'+assembly+'" name="'+xmlEscape(title)+'" type="model"><components>'+comps+'</components></object></resources><build><item objectid="'+assembly+'" transform="1 0 0 0 1 0 0 0 1 '+num(planar.width/2)+' '+num(planar.height/2)+' 0"/></build></model>';
 const tag=(key,value)=>'<metadata key="'+key+'" value="'+xmlEscape(value)+'"/>';
 // Creality Print / Orca / Bambu-style volume metadata: exactly one physical filament slot per part.
 const settings='<?xml version="1.0" encoding="UTF-8"?><config><object id="'+assembly+'">'+tag('name',title)+tag('extruder',1)+parts.map((p,i)=>'<part id="'+(i+2)+'" subtype="normal_part">'+tag('name',p.label+' — Filament '+p.slot)+tag('extruder',p.slot)+tag('matrix','1 0 0 0 0 1 0 0 0 0 1 0 0 0 0 1')+'<mesh_stat face_count="'+p.mesh.faces.length+'" edges_fixed="0" degenerate_facets="0" facets_removed="0" facets_reversed="0" backwards_edges="0"/></part>').join('')+'</object></config>';
 // Store only the palette, not printer profiles, temperatures, nozzle size or process settings.
 const project=JSON.stringify({filament_colour:parts.map(p=>p.color.toUpperCase())},null,2);
 const zip=await zipFiles([
  {name:'[Content_Types].xml',data:'<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/><Default Extension="config" ContentType="application/octet-stream"/></Types>'},
  {name:'_rels/.rels',data:'<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel" Target="/3D/3dmodel.model"/></Relationships>'},
  {name:'3D/3dmodel.model',data:model},
  {name:'Metadata/model_settings.config',data:settings},
  {name:'Metadata/project_settings.config',data:project}
 ]);
 return new Blob([zip],{type:'model/3mf'});
}
