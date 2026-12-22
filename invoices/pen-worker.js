// Only the library and weights are fetched. RawImage uses transferred pixels.
let model;
self.onmessage=async({data})=>{
  try{
    const {pipeline,env,RawImage}=await import('https://cdn.jsdelivr.net/npm/@xenova/transformers@2.17.2/dist/transformers.min.js');
    env.allowLocalModels=false;
    env.useBrowserCache=typeof caches!=='undefined';
    env.backends.onnx.wasm.numThreads=1;
    env.backends.onnx.wasm.wasmPaths='https://cdn.jsdelivr.net/npm/@xenova/transformers@2.17.2/dist/';
    const quality=data.quality==='base'?'base':'small';
    model ||= await pipeline('image-to-text','Xenova/trocr-'+quality+'-handwritten',{
      quantized:true,progress_callback:event=>{
        if(event.status==='progress' && Number.isFinite(event.progress))
          self.postMessage({progress:Math.round(event.progress),part:event.file?.includes('encoder')?'Encoder':'Reader'});
      }
    });
    const img=new RawImage(new Uint8ClampedArray(data.buffer),data.w,data.h,4);
    const result=await model(img,{max_new_tokens:64,num_beams:quality==='base'?3:1,do_sample:false});
    self.postMessage({text:result[0]?.generated_text?.trim()||''});
  }catch{self.postMessage({error:true})}
};
