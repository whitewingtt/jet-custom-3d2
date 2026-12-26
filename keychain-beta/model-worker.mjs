import {computeModel} from './model.mjs?v=6';
self.onmessage=({data})=>{
 const {snapshot,bitmap}=data;
 try{let source=null;if(bitmap){source=new OffscreenCanvas(bitmap.width,bitmap.height);source.getContext('2d').drawImage(bitmap,0,0);}const result=computeModel(source,snapshot,(w,h)=>new OffscreenCanvas(w,h));self.postMessage({result},result?[result.mesh.vertices.buffer]:[]);}
 catch(e){self.postMessage({error:String(e.message||e)});}
 finally{bitmap?.close();}
};
