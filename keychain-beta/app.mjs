import {PPM,components,connect,repair,ring,crop,bounds,disk} from './geometry.mjs?v=5';
import {bandIndex,makeParts,export3MF} from './export.mjs?v=5';
import {smoothMesh} from './smooth.mjs?v=5';
const $=id=>document.getElementById(id);
const defaults={name:'NARIN',font:'Mont',spacing:-10,zig:15,width:65,depth:3.5,bridge:2.4,hole:5,pen:18};
const colors=[['Orange','#f97316'],['Ivory','#f4f2e9'],['Charcoal','#303642'],['Coral','#ef7674'],['Lavender','#a597ed'],['Mint','#72c5ad'],['Blue','#5d92e4'],['Pink','#edabd0']];
const defaultPalette=['#303642','#f97316','#f4f2e9','#72c5ad'];
let printPalette=[...defaultPalette],colorCount=2,activeSlot=0,exporting=false;
const palette=()=>printPalette.slice(0,colorCount);
const topHeight=()=>Math.max(.2,Math.min(num('topHeight'),num('depth')-.8));
const slotLabel=i=>colorCount===1?'ทั้งชิ้น':i===0?'ฐาน':colorCount===2?'ด้านบน':colorCount===3?['','ซ้าย','ขวา'][i]:['','ซ้าย','กลาง','ขวา'][i];
let mode='type',layout='straight',ringSide='left',strokes=[],current=null,drawingUndo=[],drawingRedo=[],mesh=null,modelMask=null,generated=false,revision=0,timeout,latestData=null,building=false;
const num=id=>+$(id).value, cleanName=()=>$('name').value.replace(/[^a-zA-Z0-9 '\-]/g,'').trim();
const setText=(id,value)=>$(id).textContent=value;
const hide=(id,value)=>$(id).classList.toggle('hidden',value);
function syncControls(){
 setText('count',$('name').value.length+'/16');setText('spacingOut',num('spacing')+'%');setText('zigOut',num('zig')+'%');
 for(const id of ['width','depth','bridge','hole'])setText(id+'Out',num(id).toFixed(id==='width'?0:1)+' mm');
 setText('penOut',num('pen')+' px');
 setText('summaryName',mode==='type'?(cleanName()||'—'):'ลายมือของคุณ');
 setText('summaryDepth',num('depth').toFixed(1)+' mm');
 $('topHeight').max=Math.min(1.6,num('depth')-.8).toFixed(1);setText('topHeightOut',topHeight().toFixed(1)+' mm');
 hide('zigField',layout!=='zigzag');hide('holeField',ringSide==='none');
 $('undo').disabled=!drawingUndo.length;$('redo').disabled=!drawingRedo.length;$('clearDraw').disabled=!strokes.length;
}
function setExportEnabled(yes){generated=yes;for(const id of ['download3mf','saveDesign'])$(id).disabled=!yes||exporting;}
function markDirty(){setExportEnabled(false);setText('exportStatus','กด Generate 3D เพื่อยืนยันแบบและเปิดปุ่มดาวน์โหลด');}
function queue(){revision++;syncControls();markDirty();$('generate').disabled=true;setText('previewStatus','กำลังอัปเดต');clearTimeout(timeout);const v=revision;timeout=setTimeout(()=>build(v,false),150);}
const mobileToolButtons=[...document.querySelectorAll('[data-mobile-tool]')];
function selectMobileTool(tool){
 document.body.dataset.tool=tool;
 for(const b of mobileToolButtons){const selected=b.dataset.mobileTool===tool;b.classList.toggle('selected',selected);b.setAttribute('aria-selected',String(selected));}
}
for(const b of mobileToolButtons)b.onclick=()=>selectMobileTool(b.dataset.mobileTool);
function switchMode(newMode){
 mode=newMode;document.body.dataset.mode=mode;$('mobileNameTab').textContent=mode==='type'?'ชื่อ':'วาด';selectMobileTool('name');document.querySelectorAll('.tab').forEach(b=>{b.classList.toggle('active',b.dataset.mode===mode);b.setAttribute('aria-selected',String(b.dataset.mode===mode));});
 hide('typeControls',mode!=='type');hide('drawControls',mode!=='draw');hide('drawingPanel',mode!=='draw');redraw();queue();
}
document.querySelectorAll('.tab').forEach(b=>b.onclick=()=>switchMode(b.dataset.mode));
document.querySelectorAll('.layout').forEach(b=>b.onclick=()=>{
 layout=b.dataset.layout;document.querySelectorAll('.layout').forEach(x=>x.classList.toggle('selected',x===b));
 if(layout==='script'){$('font').value='Caveat';$('spacing').value=-7;}else if($('font').value==='Caveat'){$('font').value='Mont';$('spacing').value=-10;}
 queue();
});
document.querySelectorAll('[data-ring]').forEach(b=>b.onclick=()=>{ringSide=b.dataset.ring;document.querySelectorAll('[data-ring]').forEach(x=>x.classList.toggle('selected',x===b));queue();});
for(const key of ['font','spacing','zig','width','depth','bridge','hole'])$(key).addEventListener('input',queue);
$('name').addEventListener('input',()=>{$('name').value=$('name').value.replace(/[^a-zA-Z0-9 '\-]/g,'');queue();});
$('pen').addEventListener('input',syncControls);
function syncColorUI(){
 $('colorCount').value=String(colorCount);$('customColor').value=printPalette[activeSlot];hide('topHeightField',colorCount===1);
 const slots=$('colorSlots');slots.replaceChildren();palette().forEach((c,i)=>{
  const b=document.createElement('button');b.className='slot'+(i===activeSlot?' selected':'');b.type='button';b.setAttribute('aria-pressed',String(i===activeSlot));
  const sw=document.createElement('i');sw.style.background=c;const label=document.createElement('small');label.textContent=slotLabel(i);b.append(sw,label);b.onclick=()=>{activeSlot=i;syncColorUI();};slots.append(b);
 });
 setText('activeColorLabel','เลือกสี'+slotLabel(activeSlot));document.querySelectorAll('.swatch').forEach(b=>b.classList.toggle('selected',b.dataset.color===printPalette[activeSlot]));
 $('summaryColor').replaceChildren(document.createTextNode(colorCount+' สี '));palette().forEach(c=>{const dot=document.createElement('span');dot.className='color-dot';dot.style.background=c;dot.title=c;$('summaryColor').append(dot);});
 setText('topHeightOut',topHeight().toFixed(1)+' mm');
 setText('download3mf',colorCount===1?'ดาวน์โหลด 3MF':'ดาวน์โหลด 3MF · '+colorCount+' สี');
}
function updateColors(){syncColorUI();markDirty();render();}
function setColor(c){printPalette[activeSlot]=c;updateColors();}
for(const [name,c] of colors){const b=document.createElement('button');b.className='swatch';b.dataset.color=c;b.style.backgroundColor=c;b.title=name;b.setAttribute('aria-label',name);b.onclick=()=>setColor(c);$('colors').append(b);}
$('customColor').addEventListener('input',()=>setColor($('customColor').value));
$('colorCount').addEventListener('change',()=>{colorCount=+ $('colorCount').value;activeSlot=Math.min(activeSlot,colorCount-1);updateColors();});
$('topHeight').addEventListener('input',updateColors);
const drawCanvas=$('drawCanvas'),drawCtx=drawCanvas.getContext('2d',{willReadFrequently:true});
function paintStroke(ctx,stroke){
 if(!stroke.points.length)return;
 const points=stroke.points;ctx.fillStyle='#152a25';ctx.strokeStyle='#152a25';ctx.lineCap='round';ctx.lineJoin='round';ctx.lineWidth=stroke.pen;
 ctx.beginPath();ctx.arc(points[0].x,points[0].y,stroke.pen/2,0,Math.PI*2);ctx.fill();
 if(points.length>1){ctx.beginPath();ctx.moveTo(points[0].x,points[0].y);for(let i=1;i<points.length;i++)ctx.lineTo(points[i].x,points[i].y);ctx.stroke();}
}
function redraw(){drawCtx.clearRect(0,0,800,340);for(const s of strokes)paintStroke(drawCtx,s);if(current)paintStroke(drawCtx,current);}
function point(e){const r=drawCanvas.getBoundingClientRect();return{x:Math.max(0,Math.min(800,(e.clientX-r.left)*800/r.width)),y:Math.max(0,Math.min(340,(e.clientY-r.top)*340/r.height))};}
drawCanvas.addEventListener('pointerdown',e=>{if(e.button>0||current)return;drawCanvas.setPointerCapture(e.pointerId);current={pen:num('pen'),points:[point(e)],pointer:e.pointerId};revision++;clearTimeout(timeout);markDirty();$('generate').disabled=true;redraw();});
drawCanvas.addEventListener('pointermove',e=>{if(!current||current.pointer!==e.pointerId)return;const p=point(e),last=current.points.at(-1);if(Math.hypot(p.x-last.x,p.y-last.y)>1.4){current.points.push(p);redraw();}});
function checkpointDrawing(){drawingUndo.push(strokes.slice());if(drawingUndo.length>100)drawingUndo.shift();drawingRedo=[];}
function changeDrawing(){redraw();queue();}
function endStroke(e){if(!current||current.pointer!==e.pointerId)return;checkpointDrawing();strokes.push({pen:current.pen,points:current.points});current=null;changeDrawing();}
drawCanvas.addEventListener('pointerup',endStroke);drawCanvas.addEventListener('pointercancel',endStroke);
$('undo').onclick=()=>{if(!drawingUndo.length||current)return;drawingRedo.push(strokes.slice());strokes=drawingUndo.pop();changeDrawing();};
$('redo').onclick=()=>{if(!drawingRedo.length||current)return;drawingUndo.push(strokes.slice());strokes=drawingRedo.pop();changeDrawing();};
$('clearDraw').onclick=()=>{if(!strokes.length)return;checkpointDrawing();strokes=[];changeDrawing();};
$('example').onclick=()=>{
 // Original continuous handwritten-style example, with a dot to demonstrate automatic joins.
 const pts=[[70,207],[99,190],[127,144],[155,89],[174,65],[183,88],[164,125],[146,146],[133,174],[127,207],[142,235],[170,228],[198,201],[220,165],[235,145],[245,160],[230,200],[226,225],[247,229],[268,203],[285,163],[302,143],[307,169],[291,207],[303,231],[327,218],[340,191],[360,159],[380,143],[397,157],[386,181],[361,190],[342,200],[345,220],[365,230],[395,214],[430,186],[464,157],[493,149],[510,166],[500,186],[478,199],[449,205],[454,222],[477,229],[505,215],[540,191],[568,168],[593,152],[599,166],[581,197],[582,224],[606,228],[638,208],[664,180],[680,173],[695,187],[688,208],[670,223],[649,226],[682,228],[723,211]];
 checkpointDrawing();strokes=[{pen:21,points:pts.map(([x,y])=>({x,y}))}];redraw();queue();
};
function canvasOf(w,h){const c=document.createElement('canvas');c.width=w;c.height=h;return c;}
function alphaBounds(c){const ctx=c.getContext('2d',{willReadFrequently:true}),{data}=ctx.getImageData(0,0,c.width,c.height);let x0=c.width,y0=c.height,x1=-1,y1=-1;
 for(let y=0;y<c.height;y++)for(let x=0;x<c.width;x++)if(data[(y*c.width+x)*4+3]>100){x0=Math.min(x,x0);y0=Math.min(y,y0);x1=Math.max(x,x1);y1=Math.max(y,y1);}
 return x1<0?null:{x:x0,y:y0,w:x1-x0+1,h:y1-y0+1};
}
async function typedCanvas(name,font,spacing,zig,style,width){
 await document.fonts.load('140px "'+font+'"');
 const fontSpec='140px "'+font+'"',measure=canvasOf(1,1).getContext('2d');measure.font=fontSpec;
 const glyphs=[...name];const metrics=glyphs.map(x=>measure.measureText(x));
 const adv=metrics.map(m=>Math.max(15,m.width+spacing*1.4));
 const wr=Math.ceil(adv.reduce((s,a)=>s+a,0)+170),resolution=Math.max(3,Math.min(12,Math.ceil(width*PPM/Math.max(120,wr-160))));const c=canvasOf(Math.max(200,wr)*resolution,360*resolution),ctx=c.getContext('2d',{willReadFrequently:true});ctx.scale(resolution,resolution);
 ctx.font=fontSpec;ctx.fillStyle='#111';ctx.strokeStyle='#111';ctx.lineJoin='round';ctx.lineCap='round';ctx.lineWidth=3.5;ctx.textBaseline='alphabetic';
 let x=65;
 // Preserve glyph baselines; negative spacing overlaps neighbors.
 for(let i=0;i<glyphs.length;i++){
  const y=223+(style==='zigzag'?(i%2?1:-1)*zig*.7:0);
  ctx.strokeText(glyphs[i],x,y);ctx.fillText(glyphs[i],x,y);x+=adv[i];
 }
 return c;
}
function makeMask(source,desiredWidth,bridge,hole,side){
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
function warning(title,detail){
 const card=$('checkIcon').parentElement;card.classList.add('warning');setText('checkIcon','!');setText('checkTitle',title);setText('checkDetail',detail);
}
function success(joins){
 $('checkIcon').parentElement.classList.remove('warning');setText('checkIcon','✓');setText('checkTitle','เชื่อมเป็นชิ้นเดียว');setText('checkDetail',joins?('เติมจุดเชื่อมอัตโนมัติ '+joins+' จุด'):'ตรวจสอบแล้ว: รูปทรงเชื่อมต่อกัน');
}
function empty(msg){
 modelMask=null;mesh=null;latestData=null;uploadMesh();render();hide('emptyState',false);setText('emptyState',msg);setText('previewStatus','รอชื่อ');
 setText('summarySize','—');setText('summaryVolume','—');setText('dimensionLabel','— mm');setText('geometryMeta','รอสร้างโมเดล');warning('ยังไม่มีชิ้นงาน','กรุณาพิมพ์ชื่อหรือวาดลายมือ');setExportEnabled(false);$('generate').disabled=true;
}
async function build(v,confirm){
 if(v!==revision)return;
 building=true;setText('previewStatus','กำลังสร้างโมเดล');$('generate').disabled=true;setExportEnabled(false);
 const snapshot={mode,name:cleanName(),font:$('font').value,layout,letterSpacing:num('spacing'),zigzag:num('zig'),nameWidthMm:num('width'),thicknessMm:num('depth'),bridgeMm:num('bridge'),ring:ringSide,holeMm:num('hole'),printColors:palette(),topColorHeightMm:topHeight()};
 try{
  if(snapshot.mode==='type'&&!snapshot.name||snapshot.mode==='draw'&&!strokes.length){if(v===revision)empty('พิมพ์ชื่อหรือวาดลายมือเพื่อเริ่มต้น');return;}
  let source;
  if(snapshot.mode==='type')source=await typedCanvas(snapshot.name,snapshot.font,snapshot.letterSpacing,snapshot.zigzag,snapshot.layout,snapshot.nameWidthMm);
  else{source=canvasOf(1600,680);const ctx=source.getContext('2d',{willReadFrequently:true});ctx.scale(2,2);const saved=structuredClone(strokes);snapshot.strokes=saved;for(const s of saved)paintStroke(ctx,s);}
  if(v!==revision)return;
  const solid=makeMask(source,snapshot.nameWidthMm,snapshot.bridgeMm,snapshot.holeMm,snapshot.ring);
  if(!solid){empty('ยังไม่มีลายเส้น');return;}
  if(solid.count!==1)throw Error('disconnected');
  mesh=smoothMesh(solid.mask,solid.w,solid.h,snapshot.thicknessMm);modelMask=solid;latestData={...snapshot,printColors:palette(),topColorHeightMm:topHeight(),modelWidthMm:mesh.width,modelHeightMm:mesh.height,modelVolumeMm3:mesh.volume,linksAdded:solid.joins};
  uploadMesh();hide('emptyState',true);render();
  const size=mesh.width.toFixed(1)+' × '+mesh.height.toFixed(1)+' mm';
  setText('summarySize',size);setText('summaryVolume',(mesh.volume/1000).toFixed(2)+' cm³');setText('dimensionLabel',size);setText('geometryMeta','ชิ้นเดียว · '+mesh.triangles.toLocaleString('en-US')+' triangles');
  setText('previewStatus','ตัวอย่าง 3D พร้อม');success(solid.joins);$('generate').disabled=false;
  if(confirm){setExportEnabled(true);setText('exportStatus','สร้างโมเดลแล้ว — ดาวน์โหลด 3MF ได้เลย');}
 }catch(err){console.error(err);if(v===revision){empty('สร้างโมเดลไม่สำเร็จ');warning('สร้างโมเดลไม่สำเร็จ','ลองปรับชื่อหรือวาดใหม่แล้วกด Generate');$('generate').disabled=false;}}
 finally{if(v===revision)building=false;}
}
$('generate').onclick=async()=>{
 clearTimeout(timeout);const v=++revision;setText('exportStatus','กำลังสร้างชิ้นงาน…');$('generate').disabled=true;await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));await build(v,true);
};
function downloadBlob(blob,name){const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),2000);}
async function downloadColorFile(){
 if(!generated||!mesh||exporting)return;
 const planar=mesh.planar,depth=mesh.depth,activePalette=palette(),top=topHeight(),name=mode==='type'?cleanName().replace(/[^A-Za-z0-9]+/g,'-'):'handwritten',originalRevision=revision;
 exporting=true;setExportEnabled(true);setText('exportStatus','กำลังจัดเตรียมไฟล์ 3MF…');
 await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
 try{
  const parts=makeParts(planar,depth,top,activePalette);
  const blob=await export3MF(parts,planar,'JET-'+name);
  if(generated&&revision===originalRevision){downloadBlob(blob,'JET-'+name+'.3mf');setText('exportStatus','ดาวน์โหลด 3MF แล้ว — แยกช่อง Filament 1–'+parts.length+' ตามชิ้นส่วน');}
 }catch(err){console.error(err);setText('exportStatus','ไม่สามารถสร้างไฟล์ได้ ลอง Generate ใหม่');}
 finally{exporting=false;setExportEnabled(generated);}
}
$('download3mf').onclick=downloadColorFile;
$('saveDesign').onclick=()=>{if(!generated||!latestData)return;downloadBlob(new Blob([JSON.stringify({...latestData,printColors:palette(),topColorHeightMm:topHeight(),units:'mm'},null,2)],{type:'application/json'}),'JET-keychain-design.json');};
$('resetAll').onclick=()=>{for(const [k,v] of Object.entries(defaults))$(k).value=v;layout='straight';ringSide='left';document.querySelectorAll('[data-layout]').forEach(x=>x.classList.toggle('selected',x.dataset.layout===layout));document.querySelectorAll('[data-ring]').forEach(x=>x.classList.toggle('selected',x.dataset.ring===ringSide));strokes=[];current=null;drawingUndo=[];drawingRedo=[];printPalette=[...defaultPalette];colorCount=2;activeSlot=0;$('topHeight').value=.8;syncColorUI();resetView();switchMode('type');};

// GPU preview uses the same contour as the 3MF.
const canvas=$('glCanvas'),fallback=$('fallbackCanvas'),viewport=$('viewport');
let gl=null,program,buffer,aPos,aNormal,uniforms,vertexCount=0,yaw=-.16,pitch=.57,zoom=1,drag=null;

try{
 gl=canvas.getContext('webgl',{antialias:true,alpha:true,premultipliedAlpha:false});
 if(!gl)throw Error('WebGL unavailable');
 const vertex=`
 attribute vec3 aPos;attribute vec3 aNormal;
 uniform float uYaw,uPitch,uScale,uAspect,uDepth,uHalf;
 varying vec3 vN;varying vec3 vP;varying vec3 vLocal;
 vec3 transform(vec3 p){float c=cos(uYaw),s=sin(uYaw),cp=cos(uPitch),sp=sin(uPitch);float x=c*p.x-s*p.y;float y=s*p.x+c*p.y;return vec3(x,cp*y+sp*p.z,-sp*y+cp*p.z);}
 void main(){vec3 p=transform(vec3(aPos.xy,aPos.z-uHalf));vN=transform(aNormal);vP=p;vLocal=aPos;gl_Position=vec4(p.x*uScale/uAspect,p.y*uScale,-p.z/uDepth,1.0);}
 `;
 const fragment=`
 precision mediump float;uniform vec3 uColor0,uColor1,uColor2,uColor3;
 uniform float uCount,uWidthPx,uBaseZ;varying vec3 vN;varying vec3 vP;varying vec3 vLocal;
 void main(){vec3 n=normalize(vN);vec3 light=normalize(vec3(-0.4,0.6,1.0));float diffuse=max(0.0,dot(n,light));float rim=max(0.0,dot(n,normalize(vec3(0.8,-0.4,0.4))));float spec=pow(max(dot(n,normalize(light+vec3(0.0,0.0,1.0))),0.0),24.0)*0.10;vec3 material=uColor0;
 if(uCount>1.5 && vLocal.z>=uBaseZ-0.0001){
  float x=clamp(vLocal.x+uWidthPx/2.0,0.0,uWidthPx-0.0001);
  float band=floor(x*(uCount-1.0)/uWidthPx);
  material=band<0.5?uColor1:band<1.5?uColor2:uColor3;
 }
 vec3 col=material*(0.47+0.55*diffuse+0.17*rim)+vec3(spec);gl_FragColor=vec4(clamp(col,0.0,1.0),1.0);}
 `;
 function shader(type,code){const s=gl.createShader(type);gl.shaderSource(s,code);gl.compileShader(s);if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(s));return s;}
 program=gl.createProgram();gl.attachShader(program,shader(gl.VERTEX_SHADER,vertex));gl.attachShader(program,shader(gl.FRAGMENT_SHADER,fragment));gl.linkProgram(program);if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program));
 gl.useProgram(program);buffer=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,buffer);aPos=gl.getAttribLocation(program,'aPos');aNormal=gl.getAttribLocation(program,'aNormal');uniforms={};for(const n of ['uYaw','uPitch','uScale','uAspect','uDepth','uHalf','uColor0','uColor1','uColor2','uColor3','uCount','uWidthPx','uBaseZ'])uniforms[n]=gl.getUniformLocation(program,n);
 gl.enable(gl.DEPTH_TEST);gl.clearColor(0,0,0,0);
}catch(e){console.warn(e);gl=null;hide('glCanvas',true);hide('fallbackCanvas',false);}
function uploadMesh(){

 if(!gl)return;gl.bindBuffer(gl.ARRAY_BUFFER,buffer);gl.bufferData(gl.ARRAY_BUFFER,mesh?mesh.vertices:new Float32Array(),gl.STATIC_DRAW);vertexCount=mesh?mesh.triangles*3:0;
}
function canvasRender(w,h){
 if(fallback.width!==w||fallback.height!==h){fallback.width=w;fallback.height=h;}
 const ctx=fallback.getContext('2d');ctx.clearRect(0,0,w,h);if(!mesh)return;
 const p=mesh.planar,activePalette=palette(),rgbs=activePalette.map(c=>[1,3,5].map(i=>parseInt(c.slice(i,i+2),16))),shade=(i,k)=>'rgb('+rgbs[i].map(c=>Math.round(Math.min(255,c*k))).join(',')+')';
 const c=Math.cos(yaw),s=Math.sin(yaw),cp=Math.cos(pitch),sp=Math.sin(pitch),scale=Math.min(w/mesh.width,h/Math.max(mesh.height,mesh.depth))*.75*zoom,z=mesh.depth,half=z/2;
 const project=(x,y,z)=>[w/2+scale*(c*x-s*y),h/2-scale*(cp*(s*x+c*y)+sp*(z-half)),-sp*(s*x+c*y)+cp*(z-half)];
 function face(zlevel,top){
  const t=project(0,0,zlevel);ctx.save();ctx.setTransform(scale*c,-scale*cp*s,-scale*s,-scale*cp*c,t[0],t[1]);
  ctx.beginPath();for(const loop of p.loops){ctx.moveTo(...loop[0]);for(const v of loop.slice(1))ctx.lineTo(...v);ctx.closePath();}
  if(top&&colorCount>1){const gr=ctx.createLinearGradient(p.minX,0,p.maxX,0),n=colorCount-1;for(let i=0;i<n;i++){gr.addColorStop(i/n,shade(i+1,1.05));gr.addColorStop((i+1)/n,shade(i+1,1.05));}ctx.fillStyle=gr;}else ctx.fillStyle=shade(0,top?1.05:.55);
  ctx.fill('evenodd');ctx.restore();
 }
 face(0,false);
 const edges=[];
 for(const loop of p.loops)for(let i=0;i<loop.length;i++){
  const a=loop[i],b=loop[(i+1)%loop.length],dx=b[0]-a[0],dy=b[1]-a[1],len=Math.hypot(dx,dy);if(!len)continue;
  const nx=c*dy/len+s*dx/len,ny=s*dy/len-c*dx/len;if(-sp*ny<=.0001)continue;
  const ts=[0,1];if(colorCount>2&&dx)for(let i=1;i<colorCount-1;i++){const t=(p.minX+(p.maxX-p.minX)*i/(colorCount-1)-a[0])/dx;if(t>0&&t<1)ts.push(t);}
  ts.sort((a,b)=>a-b);for(let j=0;j+1<ts.length;j++){const A=[a[0]+dx*ts[j],a[1]+dy*ts[j]],B=[a[0]+dx*ts[j+1],a[1]+dy*ts[j+1]],x=(A[0]+B[0])/2,y=(A[1]+B[1])/2;edges.push({A,B,nx,ny,band:bandIndex(x,p,colorCount),depth:project(x,y,z/2)[2]});}
 }
 edges.sort((a,b)=>a.depth-b.depth);
 for(const {A,B,nx,ny,band} of edges){
  const light=Math.max(0,nx*-.4+cp*ny*.5-sp*ny*.65);
  function wall(z0,z1,index){const pts=[project(...A,z0),project(...B,z0),project(...B,z1),project(...A,z1)],col=shade(index,.66+light*.25);ctx.beginPath();ctx.moveTo(...pts[0]);for(const q of pts.slice(1))ctx.lineTo(...q);ctx.closePath();ctx.fillStyle=col;ctx.fill();ctx.strokeStyle=col;ctx.lineWidth=.35;ctx.stroke();}
  const baseZ=colorCount===1?z:z-topHeight();wall(0,baseZ,0);if(colorCount>1)wall(baseZ,z,band);
 }
 face(z,true);
}
function render(){
 const rect=viewport.getBoundingClientRect();if(!rect.width||!rect.height)return;
 const pixel=Math.min(2,window.devicePixelRatio||1),w=Math.round(rect.width*pixel),h=Math.round(rect.height*pixel);
 if(gl){
  if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h;}
  gl.viewport(0,0,w,h);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);if(!mesh||!vertexCount)return;
  gl.useProgram(program);gl.bindBuffer(gl.ARRAY_BUFFER,buffer);gl.enableVertexAttribArray(aPos);gl.vertexAttribPointer(aPos,3,gl.FLOAT,false,24,0);gl.enableVertexAttribArray(aNormal);gl.vertexAttribPointer(aNormal,3,gl.FLOAT,false,24,12);
  const aspect=w/h,size=Math.max(mesh.width/aspect,mesh.height,mesh.depth)*1.33;
  const rgbs=printPalette.map(c=>[1,3,5].map(i=>parseInt(c.slice(i,i+2),16)/255));
  gl.uniform1f(uniforms.uYaw,yaw);gl.uniform1f(uniforms.uPitch,pitch);gl.uniform1f(uniforms.uScale,2/size*zoom);gl.uniform1f(uniforms.uAspect,aspect);gl.uniform1f(uniforms.uDepth,Math.max(mesh.width,mesh.height)*2);gl.uniform1f(uniforms.uHalf,mesh.depth/2);for(let i=0;i<4;i++)gl.uniform3fv(uniforms['uColor'+i],rgbs[i]);gl.uniform1f(uniforms.uCount,colorCount);gl.uniform1f(uniforms.uWidthPx,mesh.width);gl.uniform1f(uniforms.uBaseZ,mesh.depth-topHeight());gl.drawArrays(gl.TRIANGLES,0,vertexCount);
 }else{canvasRender(w,h);
 }
}
function viewSelected(id){for(const n of ['viewFront','viewIso','viewReset'])$(n).classList.toggle('selected',n===id);}
function resetView(){yaw=-.16;pitch=.57;zoom=1;viewSelected('viewIso');render();}
$('viewFront').onclick=()=>{yaw=0;pitch=0;viewSelected('viewFront');render();};
$('viewIso').onclick=resetView;$('viewReset').onclick=resetView;
function setZoom(v){zoom=Math.max(.35,Math.min(3,v));render();}
$('plus').onclick=()=>setZoom(zoom*1.2);$('minus').onclick=()=>setZoom(zoom/1.2);
viewport.addEventListener('wheel',e=>{e.preventDefault();setZoom(zoom*Math.exp(-e.deltaY*.0014));},{passive:false});
for(const target of [canvas,fallback]){
 target.addEventListener('pointerdown',e=>{if(e.button!==0)return;target.setPointerCapture(e.pointerId);drag={x:e.clientX,y:e.clientY};});
 target.addEventListener('pointermove',e=>{if(!drag)return;yaw+=(e.clientX-drag.x)*.009;pitch=Math.max(-1.55,Math.min(1.55,pitch+(e.clientY-drag.y)*.009));drag={x:e.clientX,y:e.clientY};viewSelected('');render();});
 for(const event of ['pointerup','pointercancel','lostpointercapture'])target.addEventListener(event,()=>drag=null);
}
new ResizeObserver(render).observe(viewport);
syncControls();syncColorUI();queue();
