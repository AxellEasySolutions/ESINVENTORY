// Run embeddings locally. Only library and model assets are downloaded.
import { pipeline, env } from 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.7.2';
env.allowLocalModels = false;
env.backends.onnx.wasm.numThreads = 1;
let encoder;
const cache = new Map();
async function embed(text) {
  if (!cache.has(text)) {
    const result = await encoder(text, {pooling:'mean', normalize:true});
    cache.set(text,result.data);
  }
  return cache.get(text);
}
let latest;
self.onmessage = async ({data:{id,query,names}}) => {
  latest=id;
  try {
    encoder ??= pipeline('feature-extraction','Xenova/multilingual-e5-small',{dtype:'q8',device:'wasm'});
    const run=await encoder;
    encoder=run;
    if(id!==latest) return;
    const vector=await embed('query: '+query);
    const scores=[];
    for(const name of names){
      if(id!==latest) return;
      const row=await embed('passage: '+name);
      scores.push(row.reduce((sum,x,i)=>sum+x*vector[i],0));
    }
    postMessage({id,scores});
  } catch { postMessage({id,error:true}); }
};
