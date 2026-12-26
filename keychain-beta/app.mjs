import {PPM} from './geometry.mjs?v=5';
import {bandIndex,makeParts,export3MF} from './export.mjs?v=5';
import {paintStroke,strokeBounds,computeModel} from './model.mjs?v=6';
const $=id=>document.getElementById(id);
const defaults={name:'NARIN',font:'Mont',spacing:-10,zig:15,width:65,depth:3.5,bridge:2.4,hole:5,pen:18};
const colors=[['Orange','#f97316'],['Ivory','#f4f2e9'],['Charcoal','#303642'],['Coral','#ef7674'],['Lavender','#a597ed'],['Mint','#72c5ad'],['Blue','#5d92e4'],['Pink','#edabd0']];
const defaultPalette=['#303642','#f97316','#f4f2e9','#72c5ad'];
let printPalette=[...defaultPalette],colorCount=2,activeSlot=0,exporting=false;
const palette=()=>printPalette.slice(0,colorCount);
const topHeight=()=>Math.max(.2,Math.min(num('topHeight'),num('depth')-.8));
const slotLabel=i=>colorCount===1?'ทั้งชิ้น':i===0?'ฐาน':colorCount===2?'ด้านบน':colorCount===3?['','ซ้าย','ขวา'][i]:['','ซ้าย','กลาง','ขวา'][i];
let mode='type',layout='straight',ringSide='left',strokes=[],current=null,drawingUndo=[],drawingRedo=[],mesh=null,generated=false,revision=0,timeout,latestData=null,building=false;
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
function setExportEnabled(yes){generated=yes;for(const id of ['download3mf','saveDesign','orderBtn'])$(id).disabled=!yes||exporting;}
function markDirty(){setExportEnabled(false);setText('exportStatus','กด Generate 3D เพื่อยืนยันแบบและเปิดปุ่มดาวน์โหลด');}

let worker=null,pending=null,workerDisabled=false;
function cancelModelJob(){
 if(pending){const job=pending;pending=null;worker?.terminate();worker=null;job.reject(new Error('cancelled'));}
}
function queue(){revision++;cancelModelJob();syncControls();markDirty();$('generate').disabled=mode==='draw'?!strokes.length:!cleanName();setText('previewStatus','กำลังอัปเดต');clearTimeout(timeout);const v=revision;timeout=setTimeout(()=>build(v,false),mode==='draw'?850:260);}
async function computeAsync(source,snapshot,v){
 if(!workerDisabled&&typeof Worker!=='undefined'&&typeof OffscreenCanvas!=='undefined'&&typeof createImageBitmap==='function'){
  let bitmap=null;
  try{
   if(source)bitmap=await createImageBitmap(source);
   if(v!==revision){bitmap?.close();throw Error('cancelled');}
   if(!worker)worker=new Worker(new URL('./model-worker.mjs?v=6',import.meta.url),{type:'module'});
   return await new Promise((resolve,reject)=>{
    pending={reject};worker.onmessage=({data})=>{pending=null;data.error?reject(Error(data.error)):resolve(data.result);};
    worker.onerror=()=>{pending=null;worker?.terminate();worker=null;workerDisabled=true;reject(Error('worker unavailable'));};
    worker.postMessage({snapshot,bitmap},bitmap?[bitmap]:[]);
   });
  }catch(e){if(v!==revision||e.message==='cancelled')throw e;bitmap?.close();if(!workerDisabled&&worker)throw e;workerDisabled=true;}
 }
 await new Promise(r=>setTimeout(r,0));if(v!==revision)throw Error('cancelled');return computeModel(source,snapshot,canvasOf);
}

const mobileToolButtons=[...document.querySelectorAll('[data-mobile-tool]')];
function selectMobileTool(tool){
 document.body.dataset.tool=tool;
 for(const b of mobileToolButtons){const selected=b.dataset.mobileTool===tool;b.classList.toggle('selected',selected);b.setAttribute('aria-selected',String(selected));}
}
for(const b of mobileToolButtons)b.onclick=()=>selectMobileTool(b.dataset.mobileTool);
function switchMode(newMode){
 if(newMode!=='draw')setDrawExpanded(false);mode=newMode;document.body.dataset.mode=mode;$('mobileNameTab').textContent=mode==='type'?'ชื่อ':'วาด';selectMobileTool('name');document.querySelectorAll('.tab').forEach(b=>{b.classList.toggle('active',b.dataset.mode===mode);b.setAttribute('aria-selected',String(b.dataset.mode===mode));});
 hide('typeControls',mode!=='type');hide('drawControls',mode!=='draw');hide('drawingPanel',mode!=='draw');if(mode==='draw'&&!strokes.length)empty('วาดชื่อเพื่อดูตัวอย่าง');requestAnimationFrame(()=>fitDrawView(true));queue();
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
const drawCanvas=$('drawCanvas'),drawCtx=drawCanvas.getContext('2d');
let drawView={s:1,x:0,y:0,dpr:1,w:800,h:340},expanded=false;
function redraw(){
 drawCtx.setTransform(1,0,0,1,0,0);drawCtx.clearRect(0,0,drawCanvas.width,drawCanvas.height);
 const {s,x,y,dpr}=drawView;drawCtx.setTransform(s*dpr,0,0,s*dpr,x*dpr,y*dpr);
 for(const st of strokes)paintStroke(drawCtx,st);if(current)paintStroke(drawCtx,current);
}
function fitDrawView(force=false){
 const r=drawCanvas.getBoundingClientRect();if(!r.width||!r.height||current)return;
 const dpr=Math.min(2,window.devicePixelRatio||1),w=Math.round(r.width*dpr),h=Math.round(r.height*dpr);
 if(!force&&w===drawCanvas.width&&h===drawCanvas.height&&drawView.w===r.width&&drawView.h===r.height)return;
 const b=strokeBounds(strokes,true),s=Math.min(r.width/(b.x1-b.x0),r.height/(b.y1-b.y0));
 drawView={s,x:(r.width-(b.x1-b.x0)*s)/2-b.x0*s,y:(r.height-(b.y1-b.y0)*s)/2-b.y0*s,dpr,w:r.width,h:r.height};
 drawCanvas.width=w;drawCanvas.height=h;redraw();
}
function point(e){const r=current?.rect||drawCanvas.getBoundingClientRect(),{s,x,y}=drawView;return{x:(Math.max(0,Math.min(r.width,e.clientX-r.left))-x)/s,y:(Math.max(0,Math.min(r.height,e.clientY-r.top))-y)/s};}
function appendPoints(e){
 if(!current||e.pointerId!==current.pointer)return;
 const samples=e.getCoalescedEvents?.()||[];const points=samples.length?samples:[e],prior=current.points.at(-1);
 drawCtx.strokeStyle='#152a25';drawCtx.lineCap='round';drawCtx.lineJoin='round';drawCtx.lineWidth=current.pen;drawCtx.beginPath();drawCtx.moveTo(prior.x,prior.y);
 let count=0;for(const sample of points){const p=point(sample),last=current.points.at(-1);if(Math.hypot(p.x-last.x,p.y-last.y)<.55)continue;current.points.push(p);drawCtx.lineTo(p.x,p.y);count++;}
 if(count)drawCtx.stroke();
}
drawCanvas.addEventListener('pointerdown',e=>{
 if(e.button>0||current)return;e.preventDefault();fitDrawView();const rect=drawCanvas.getBoundingClientRect(),p=point(e);
 drawCanvas.setPointerCapture(e.pointerId);current={pen:num('pen'),points:[p],pointer:e.pointerId,rect};
 revision++;cancelModelJob();clearTimeout(timeout);markDirty();$('generate').disabled=true;paintStroke(drawCtx,current);
 setText('previewStatus','กำลังวาด');
});
drawCanvas.addEventListener('pointermove',appendPoints);
function checkpointDrawing(){drawingUndo.push(strokes.slice());if(drawingUndo.length>100)drawingUndo.shift();drawingRedo=[];}
function changeDrawing(){fitDrawView(true);queue();}
function endStroke(e){if(!current||current.pointer!==e.pointerId)return;if(e.type==='pointerup')appendPoints(e);checkpointDrawing();strokes.push({pen:current.pen,points:current.points});current=null;queue();}
for(const ev of ['pointerup','pointercancel','lostpointercapture'])drawCanvas.addEventListener(ev,endStroke);
function setDrawExpanded(on){
 if(expanded===on)return;expanded=on;document.body.classList.toggle('draw-expanded',on);
 $('expandDraw').setAttribute('aria-expanded',String(on));$('expandDraw').setAttribute('aria-label',on?'ออกจากเต็มจอ':'ขยายพื้นที่วาด');
 $('expandDraw').title=on?'ออกจากเต็มจอ':'ขยายพื้นที่วาด';$('expandDraw').querySelector('span').textContent=on?'เสร็จแล้ว':'เต็มจอ';
 if(on)selectMobileTool('name');requestAnimationFrame(()=>{fitDrawView(true);render();});
}
$('expandDraw').onclick=()=>setDrawExpanded(!expanded);
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&expanded)setDrawExpanded(false);});
new ResizeObserver(()=>fitDrawView()).observe(drawCanvas);
$('undo').onclick=()=>{if(!drawingUndo.length||current)return;drawingRedo.push(strokes.slice());strokes=drawingUndo.pop();changeDrawing();};
$('redo').onclick=()=>{if(!drawingRedo.length||current)return;drawingUndo.push(strokes.slice());strokes=drawingRedo.pop();changeDrawing();};
$('clearDraw').onclick=()=>{if(!strokes.length)return;checkpointDrawing();strokes=[];changeDrawing();};
$('example').onclick=()=>{
 // Original continuous handwritten-style example, with a dot to demonstrate automatic joins.
 const pts=[[70,207],[99,190],[127,144],[155,89],[174,65],[183,88],[164,125],[146,146],[133,174],[127,207],[142,235],[170,228],[198,201],[220,165],[235,145],[245,160],[230,200],[226,225],[247,229],[268,203],[285,163],[302,143],[307,169],[291,207],[303,231],[327,218],[340,191],[360,159],[380,143],[397,157],[386,181],[361,190],[342,200],[345,220],[365,230],[395,214],[430,186],[464,157],[493,149],[510,166],[500,186],[478,199],[449,205],[454,222],[477,229],[505,215],[540,191],[568,168],[593,152],[599,166],[581,197],[582,224],[606,228],[638,208],[664,180],[680,173],[695,187],[688,208],[670,223],[649,226],[682,228],[723,211]];
 checkpointDrawing();strokes=[{pen:21,points:pts.map(([x,y])=>({x,y}))}];changeDrawing();
};
function canvasOf(w,h){const c=document.createElement('canvas');c.width=w;c.height=h;return c;}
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
function warning(title,detail){
 const card=$('checkIcon').parentElement;card.classList.add('warning');setText('checkIcon','!');setText('checkTitle',title);setText('checkDetail',detail);
}
function success(joins){
 $('checkIcon').parentElement.classList.remove('warning');setText('checkIcon','✓');setText('checkTitle','เชื่อมเป็นชิ้นเดียว');setText('checkDetail',joins?('เติมจุดเชื่อมอัตโนมัติ '+joins+' จุด'):'ตรวจสอบแล้ว: รูปทรงเชื่อมต่อกัน');
}
function empty(msg){
 mesh=null;latestData=null;uploadMesh();render();hide('emptyState',false);setText('emptyState',msg);setText('previewStatus','รอชื่อ');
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
  else snapshot.strokes=structuredClone(strokes);
  if(v!==revision)return;
  const result=await computeAsync(source,snapshot,v);
  if(v!==revision)return;if(!result){empty('ยังไม่มีลายเส้น');return;}
  mesh=result.mesh;latestData={...snapshot,printColors:palette(),topColorHeightMm:topHeight(),modelWidthMm:mesh.width,modelHeightMm:mesh.height,modelVolumeMm3:mesh.volume,linksAdded:result.joins};
  uploadMesh();hide('emptyState',true);render();
  const size=mesh.width.toFixed(1)+' × '+mesh.height.toFixed(1)+' mm';
  setText('summarySize',size);setText('summaryVolume',(mesh.volume/1000).toFixed(2)+' cm³');setText('dimensionLabel',size);setText('geometryMeta','ชิ้นเดียว · '+mesh.triangles.toLocaleString('en-US')+' triangles');
  setText('previewStatus','ตัวอย่าง 3D พร้อม');success(result.joins);$('generate').disabled=false;
  if(confirm){setExportEnabled(true);setText('exportStatus','สร้างโมเดลแล้ว — สั่งทำหรือดาวน์โหลด 3MF ได้เลย');}
 }catch(err){console.error(err);if(v===revision){empty('สร้างโมเดลไม่สำเร็จ');warning('สร้างโมเดลไม่สำเร็จ','ลองปรับชื่อหรือวาดใหม่แล้วกด Generate');$('generate').disabled=false;}}
 finally{if(v===revision)building=false;}
}
$('generate').onclick=async()=>{
 clearTimeout(timeout);cancelModelJob();const v=++revision;setText('exportStatus','กำลังสร้างชิ้นงาน…');$('generate').disabled=true;await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));await build(v,true);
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

// Submit the confirmed design, exact multi-material 3MF and a thumbnail to the shop.
const ORDER_API='https://jet-order-studio.jet3d-8404.chatgpt.site/api/orders';
const orderDialog=$('orderDialog'),orderForm=$('orderForm');let orderSnapshot=null,orderSending=false;
function openOrder(){
 if(!generated||!mesh||!latestData||exporting)return;
 orderSnapshot={data:{...latestData,printColors:palette(),topColorHeightMm:topHeight(),units:'mm'},mesh,requestId:Date.now()+'-'+crypto.randomUUID()};
 orderForm.reset();$('orderCancel').textContent='ยกเลิก';setText('orderFeedback','');setText('orderSummary',(mode==='type'?cleanName():'ลายมือของคุณ')+' · '+mesh.width.toFixed(1)+' × '+mesh.height.toFixed(1)+' mm · '+colorCount+' สี');
 $('orderConfirm').textContent='ยืนยันส่งแบบให้ร้าน';$('orderConfirm').disabled=false;orderDialog.showModal();
}
function closeOrder(){if(!orderSending){orderDialog.close();orderSnapshot=null;}}
$('orderBtn').onclick=openOrder;$('orderClose').onclick=closeOrder;$('orderCancel').onclick=closeOrder;
orderDialog.addEventListener('cancel',e=>{e.preventDefault();closeOrder();});
async function thumbnail(m,colors){
 const c=canvasOf(320,160),ctx=c.getContext('2d'),p=m.planar;ctx.fillStyle='#171d26';ctx.fillRect(0,0,320,160);
 const scale=Math.min(280/m.width,118/m.height);
 ctx.setTransform(scale,0,0,-scale,160,80);
 ctx.beginPath();for(const loop of p.loops){ctx.moveTo(...loop[0]);for(const xy of loop.slice(1))ctx.lineTo(...xy);ctx.closePath();}
 if(colors.length===1)ctx.fillStyle=colors[0];else{const grad=ctx.createLinearGradient(p.minX,0,p.maxX,0),n=colors.length-1;for(let i=0;i<n;i++){grad.addColorStop(i/n,colors[i+1]);grad.addColorStop((i+1)/n,colors[i+1]);}ctx.fillStyle=grad;}
 ctx.fill('evenodd');return new Promise((resolve,reject)=>c.toBlob(b=>b?resolve(b):reject(Error('สร้างภาพตัวอย่างไม่สำเร็จ')),'image/png'));
}
orderForm.addEventListener('submit',async e=>{
 e.preventDefault();if(orderSending||!orderSnapshot||!orderForm.reportValidity())return;
 const {data,mesh:m,requestId}=orderSnapshot,fd=new FormData(orderForm),meta={requestId,customer:String(fd.get('customer')).trim(),contact:String(fd.get('contact')).trim(),quantity:Number(fd.get('quantity')),note:String(fd.get('note')).trim()};
 orderSending=true;$('orderConfirm').disabled=true;$('orderCancel').disabled=true;$('orderClose').disabled=true;
 setText('orderFeedback','กำลังจัดเตรียมไฟล์และส่งให้ร้าน…');
 try{
  const parts=makeParts(m.planar,m.depth,data.topColorHeightMm,data.printColors),name='JET-'+(data.mode==='type'?data.name.replace(/[^A-Za-z0-9]+/g,'-'):'handwritten');
  const [blob,png]=await Promise.all([export3MF(parts,m.planar,name),thumbnail(m,data.printColors)]);
  const body=new FormData();body.append('meta',JSON.stringify(meta));body.append('website',String(fd.get('website')||''));body.append('model',blob,name+'.3mf');body.append('design',new Blob([JSON.stringify(data)],{type:'application/json'}),'design.json');body.append('preview',png,'preview.png');
  const response=await fetch(ORDER_API,{method:'POST',body,mode:'cors'}),result=await response.json();
  if(!response.ok||!result.ok)throw Error(result.error||'ส่งแบบไม่สำเร็จ');
  const receipt={code:result.orderCode||result.orderId,at:new Date().toISOString(),item:data.mode==='type'?data.name:'ลายมือ',quantity:meta.quantity};
  rememberReceipt(receipt);orderSnapshot=null;orderDialog.close();showReceipt(receipt);
 }catch(err){console.error(err);setText('orderFeedback','ส่งแบบไม่สำเร็จ: '+(err.message||'กรุณาตรวจสอบอินเทอร์เน็ต')+' — ลองอีกครั้งได้');$('orderConfirm').disabled=false;}
 finally{orderSending=false;$('orderCancel').disabled=false;$('orderClose').disabled=false;}
});

// A guest receipt contains only the reference, design label and date, never contact information.
const receiptStorageKey='jet3d-order-receipts-v1',successDialog=$('successDialog'),historyDialog=$('receiptHistoryDialog');
let receipts=[],currentReceipt=null;
try{const stored=JSON.parse(localStorage.getItem(receiptStorageKey)||'[]');if(Array.isArray(stored))receipts=stored.filter(x=>x&&typeof x.code==='string'&&typeof x.at==='string').slice(0,20);}catch{}
function rememberReceipt(r){receipts=[r,...receipts.filter(x=>x.code!==r.code)].slice(0,20);try{localStorage.setItem(receiptStorageKey,JSON.stringify(receipts))}catch{}}
async function copyOrderCode(code,status,element){
 try{if(!navigator.clipboard?.writeText)throw Error();await navigator.clipboard.writeText(code);status.textContent='คัดลอกรหัสแล้ว ✓ นำไปวางในแชตเพจได้เลย';return;}catch{}
 try{const range=document.createRange();range.selectNodeContents(element);const sel=getSelection();sel.removeAllRanges();sel.addRange(range);if(document.execCommand('copy')){sel.removeAllRanges();status.textContent='คัดลอกรหัสแล้ว ✓';return;}}catch{}
 status.textContent='แตะค้างที่รหัสแล้วเลือกคัดลอก';
}
function showReceipt(r){currentReceipt=r;setText('successCode',r.code);setText('successSummary',r.item+' · '+r.quantity+' ชิ้น · ร้านได้รับไฟล์แล้ว');setText('receiptFeedback','');successDialog.showModal();}
$('copyReceipt').onclick=()=>{if(currentReceipt)copyOrderCode(currentReceipt.code,$('receiptFeedback'),$('successCode'))};
function finishReceipt(){
 successDialog.close();currentReceipt=null;orderForm.reset();
 $('resetAll').click();$('name').value='';queue();window.scrollTo({top:0,behavior:'auto'});$('name').blur();
}
$('finishOrder').onclick=finishReceipt;
successDialog.addEventListener('cancel',e=>{e.preventDefault();finishReceipt()});
function showReceiptHistory(){
 const list=$('receiptList');list.replaceChildren();setText('historyFeedback','');
 if(!receipts.length){const p=document.createElement('p');p.className='receipt-foot';p.textContent='ยังไม่มีออเดอร์จากเบราว์เซอร์นี้';list.append(p);}
 for(const r of receipts){const row=document.createElement('div');row.className='receipt-row';const details=document.createElement('div'),code=document.createElement('strong');code.className='receipt-code';code.textContent=r.code;const des=document.createElement('small');des.textContent=String(r.item||'ชิ้นงาน')+' · '+(r.quantity||1)+' ชิ้น · '+new Date(r.at).toLocaleDateString('th-TH');details.append(code,des);const copy=document.createElement('button');copy.className='secondary receipt-copy';copy.type='button';copy.textContent='คัดลอก';copy.onclick=()=>copyOrderCode(r.code,$('historyFeedback'),code);row.append(details,copy);list.append(row)}
 historyDialog.showModal();
}
$('receiptHistoryBtn').onclick=showReceiptHistory;
$('historyClose').onclick=$('historyDone').onclick=()=>historyDialog.close();
