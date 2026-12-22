let model;
self.onmessage=async({data})=>{
  try{
    const {pipeline,env,RawImage}=await import('https://cdn.jsdelivr.net/npm/@xenova/transformers@2.17.2');
    env.allowLocalModels=false;
    env.useBrowserCache=true;
    env.backends.onnx.wasm.numThreads=1;
    env.backends.onnx.wasm.wasmPaths='https://cdn.jsdelivr.net/npm/@xenova/transformers@2.17.2/dist/';
    model ||= await pipeline('image-to-text','Xenova/trocr-small-handwritten',{quantized:true});
    const img=new RawImage(new Uint8ClampedArray(data.buffer),data.w,data.h,4);
    const result=await model(img,{max_new_tokens:64});
    self.postMessage({text:result[0]?.generated_text?.trim()||''});
  }catch{self.postMessage({error:true})}
};
