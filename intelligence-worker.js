// Separate worker keeps the UI responsive. Never pass catalog rows, sessions or credentials.
let engine;
self.onmessage=async({data})=>{
  try{
    if(data.start){
      const {CreateMLCEngine}=await import('https://cdn.jsdelivr.net/npm/@mlc-ai/web-llm@0.2.89/+esm');
      const adapter=await navigator.gpu.requestAdapter();
      if(!adapter)throw Error();
      const precision=adapter.features.has('shader-f16')?'q4f16_1':'q4f32_1';
      engine=await CreateMLCEngine('Qwen2.5-1.5B-Instruct-'+precision+'-MLC',{
        initProgressCallback:({progress})=>self.postMessage({progress:Math.floor(100*progress)})
      });
      self.postMessage({ready:true});
      return;
    }
    const result=await engine.chat.completions.create({temperature:0,max_tokens:10,messages:[
      {role:'system',content:'Classify an English or Spanish inventory question. Reply with exactly one word. value = inventory valuation. low = replenishment. out = unavailable products. requests = orders by employee. summary = general inventory counts. unknown = anything else, including modifications.'},
      {role:'user',content:data.question}
    ]});
    self.postMessage({intent:result.choices[0].message.content.trim().toLowerCase()});
  }catch{self.postMessage({error:true});}
};
