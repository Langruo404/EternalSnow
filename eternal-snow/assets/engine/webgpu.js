// Morton-sort the high 16 bits of both wrapped seed coordinates once.
// Two stable radix passes avoid a per-element JS comparison callback.
function photonOrder(n){
  if(n%32!==0)throw Error('Refinement requires groups of 32 RGB triplets');
  function spread(x){
    x=((x|(x<<8))&0x00ff00ff);
    x=((x|(x<<4))&0x0f0f0f0f);
    x=((x|(x<<2))&0x33333333);
    return (x|(x<<1))&0x55555555;
  }
  const code=new Uint32Array(n),order=new Uint32Array(n),tmp=new Uint32Array(n);
  const counts=new Uint32Array(65536);
  for(let i=0;i<n;i++){
    const x=Math.imul(i,3242174889)>>>16,y=Math.imul(i,2447445414)>>>16;
    code[i]=spread(x)|(spread(y)<<1);
    order[i]=i;
  }
  function pass(src,dst,shift){
    counts.fill(0);
    for(const i of src)counts[(code[i]>>>shift)&65535]++;
    let sum=0;
    for(let j=0;j<counts.length;j++){
      const count=counts[j];counts[j]=sum;sum+=count;
    }
    for(const i of src)dst[counts[(code[i]>>>shift)&65535]++]=i;
  }
  pass(order,tmp,0);
  pass(tmp,order,16);
  return order;
}
async function createGPU(canvas,adapter,failed){
  const gpu=await adapter.requestDevice(), queue=gpu.queue;
  const B=GPUBufferUsage,T=GPUTextureUsage;
  const format=navigator.gpu.getPreferredCanvasFormat();
  const code=SHADERS['optics.wgsl'].replaceAll('COUNT',HULL.length)
    .replaceAll('ENGRAVED',String(TABLES.engraved));
  const module=gpu.createShaderModule({code});
  const errors=(await module.getCompilationInfo()).messages.filter(m=>m.type==='error');
  if(errors.length)throw Error(errors.map(m=>m.lineNum+' '+m.message).join('\n'));
  const add={srcFactor:'one',dstFactor:'one'},over={srcFactor:'one',dstFactor:'one-minus-src-alpha'};
  function pipe(vertex,fragment,target,buffers=[],primitive={},depthStencil){
    return gpu.createRenderPipelineAsync({layout:'auto',primitive,depthStencil,
      vertex:{module,entryPoint:vertex,buffers},
      fragment:{module,entryPoint:fragment,targets:[target]}});
  }
  const rgba={format:'rgba8unorm'};
  const mesh=[{arrayStride:24,attributes:[
    {shaderLocation:0,offset:0,format:'float32x3'},{shaderLocation:1,offset:12,format:'float32x3'}]}];
  const zTest={format:'depth24plus',depthWriteEnabled:true,depthCompare:'less'};
  const [photons,finePhotons,splat,gem,reduce,show,occlude,metal]=await Promise.all([
    gpu.createComputePipelineAsync({layout:'auto',compute:{module,entryPoint:'photons'}}),
    gpu.createComputePipelineAsync({layout:'auto',compute:{module,entryPoint:'refinePhotons'}}),
    pipe('splat','glow',{...rgba,blend:{color:add,alpha:add}},
      [{arrayStride:32,stepMode:'instance',attributes:[
        {shaderLocation:0,offset:0,format:'float32x2'},{shaderLocation:1,offset:16,format:'float32x3'}]}],
      {topology:'triangle-strip'}),
    pipe('cut','gem',rgba,mesh,{cullMode:'back'},zTest),
    pipe('screen','reduceLight',rgba),pipe('screen','show',{format}),
    pipe('fixture','occlude',{format,writeMask:0},mesh,{},zTest),
    pipe('fixture','metal',{format,blend:{color:over,alpha:over}},mesh,{},
      {...zTest,depthWriteEnabled:false,depthCompare:'equal'})
  ]);
  const context=canvas.getContext('webgpu');
  context.configure({device:gpu,format,alphaMode:'premultiplied'});
  gpu.lost.then(()=>failed());
  gpu.onuncapturederror=e=>{console.warn(e.error.message);failed()};
  function buffer(data,usage){
    const b=gpu.createBuffer({size:data.byteLength||data,usage:usage|B.COPY_DST});
    if(data.byteLength)queue.writeBuffer(b,0,data);
    return b;
  }
  const frame=new Float32Array(92),bits=new Uint32Array(frame.buffer);
  // Tint is constant for this stone, including the metal and floor reflections.
  frame.set(absorb.map(v=>Math.exp(-.6*v)),88);
  const uniforms=buffer(frame.byteLength,B.UNIFORM);
  const lightBuffer=buffer(lightBlocks[0].byteLength,B.UNIFORM);
  const planes=buffer(HULL.length*16,B.UNIFORM);
  const corners=bytes('vertices'),vertices=buffer(corners,B.VERTEX);
  const table=tableGeometry(corners),fixtures=[];
  const rays=buffer(maxPhotons*32,B.VERTEX|B.STORAGE);
  const map=gpu.createTexture({...rgba,size:[1024,512],usage:T.TEXTURE_BINDING|T.COPY_DST});
  const input=await environment(),pixels=new Uint8Array(1024*512*4);
  for(let i=0,j=0;i<pixels.length;i+=4){
    pixels[i]=input[j++];pixels[i+1]=input[j++];pixels[i+2]=input[j++];pixels[i+3]=255;
  }
  queue.writeTexture({texture:map},pixels,{bytesPerRow:4096},[1024,512]);
  const caustics=gpu.createTexture({...rgba,size:[floorSize,floorSize],mipLevelCount:4,
    usage:T.RENDER_ATTACHMENT|T.TEXTURE_BINDING});
  const mip=[0,1,2,3].map(baseMipLevel=>caustics.createView({baseMipLevel,mipLevelCount:1}));
  const linear={magFilter:'linear',minFilter:'linear'};
  const resources=[
    {buffer:uniforms},{buffer:buffer(bytes('tree'),B.STORAGE)},{buffer:buffer(bytes('tri'),B.STORAGE)},
    {buffer:buffer(new Float32Array(HULL.flat()),B.UNIFORM)},{buffer:rays},map.createView(),
    gpu.createSampler({...linear,addressModeU:'repeat'}),caustics.createView(),
    gpu.createSampler({...linear,mipmapFilter:'linear'}),{buffer:planes}
  ];
  resources[11]={buffer:lightBuffer};
  resources[12]={buffer:buffer(photonOrder(maxPhotons/3),B.STORAGE)};
  function bind(program,slots,overrides={}){
    return gpu.createBindGroup({layout:program.getBindGroupLayout(0),
      entries:slots.map(binding=>({binding,resource:overrides[binding]||resources[binding]}))});
  }
  const lighting=bind(photons,[0,1,2,3,4,11]),spots=bind(splat,[0]);
  const fine=bind(finePhotons,[0,1,2,3,4,11,12]);
  const material=bind(gem,[0,1,2,3,5,6,9,11]);
  const maskGroup=bind(occlude,[0]),metalGroup=bind(metal,[0,11]);
  const mips=mip.slice(0,3).map(view=>bind(reduce,[7,8],{7:view}));
  let layers,depth,views,composite,depthView;
  function resize(size,refine){
    if(layers?.width===size && (!refine || layers.depthOrArrayLayers===5))return;
    layers?.destroy();depth?.destroy();
    layers=gpu.createTexture({...rgba,size:[size,size,refine?5:1],usage:T.RENDER_ATTACHMENT|T.TEXTURE_BINDING});
    views=Array.from({length:layers.depthOrArrayLayers},(_,baseArrayLayer)=>
      layers.createView({dimension:'2d',baseArrayLayer,arrayLayerCount:1}));
    depth=gpu.createTexture({format:'depth24plus',size:[size,size],usage:T.RENDER_ATTACHMENT});
    depthView=depth.createView();
    composite=bind(show,[0,7,8,10],{10:layers.createView({dimension:'2d-array'})});
  }
  let fixtureDepth;
  function draw({pose,size,mode,refine,sample,view,width=view,scene=0,holder=0,
                 zoom=1,frontOnly=false,reuseFloor=false,tableLight=1,lights=lightBlocks[mode]}){
    resize(size,refine);
    const {count,radius,energy}=photonBudget(refine,mode);
    pose.forEach((column,i)=>frame.set(column,i*4));
    frame.set(absorb,12);frame[15]=size;frame[16]=view;
    bits[17]=maxHits;bits[18]=TABLES.split;bits[19]=mode;
    frame.set(jitter[sample],20);frame[24]=radius;frame[25]=energy;bits[26]=sample+1;
    bits[27]=scene;bits[28]=holder;frame[29]=width/view;
    frame[30]=zoom;bits[31]=+frontOnly;
    if(!sample){
      frame.set(table(pose,mode,scene,holder,lights),32);
      frame[35]=scene?tableLight:1;
      // The four fixture vectors follow the alignment gap after Frame.shadow.
      if(holder)frame.set(fixtureOptics(),72);
      queue.writeBuffer(planes,0,rotated(pose));
      queue.writeBuffer(lightBuffer,0,lights);
    }
    queue.writeBuffer(uniforms,0,frame);
    if(canvas.width!==width)canvas.width=width;
    if(canvas.height!==view)canvas.height=view;
    const encoder=gpu.createCommandEncoder();
    function render(target,program,group,geometry,n,instances=1,z){
      const pass=encoder.beginRenderPass({colorAttachments:[
        {view:target,loadOp:'clear',clearValue:[0,0,0,0],storeOp:'store'}],
        depthStencilAttachment:z && {view:z,depthClearValue:1,depthLoadOp:'clear',depthStoreOp:'discard'}});
      pass.setPipeline(program);pass.setBindGroup(0,group);
      if(geometry)pass.setVertexBuffer(0,geometry);
      pass.draw(n,instances);pass.end();
    }
    if(!sample && !frontOnly && !reuseFloor){
      const pass=encoder.beginComputePass();
      pass.setPipeline(refine?finePhotons:photons);pass.setBindGroup(0,refine?fine:lighting);
      pass.dispatchWorkgroups(count/(refine?96:64));pass.end();
      render(mip[0],splat,spots,rays,4,count);
      mips.forEach((group,i)=>render(mip[i+1],reduce,group,null,3));
    }
    render(views[sample],gem,material,vertices,vertices.size/24,1,depthView);
    const target=context.getCurrentTexture().createView();
    render(target,show,composite,null,3);
    // The holder extends beyond the square gem buffer. Rebuild face depth
    // at canvas resolution, leaving the antialiased gem colour untouched.
    if(fixtureDepth && (!holder || fixtureDepth.width!==width || fixtureDepth.height!==view)){
      fixtureDepth.destroy();fixtureDepth=null;
    }
    if(holder){
      fixtureDepth??=gpu.createTexture({format:'depth24plus',size:[width,view],usage:T.RENDER_ATTACHMENT});
      const geometry=fixtures[holder]??=buffer(fixtureMesh(holder),B.VERTEX);
      const pass=encoder.beginRenderPass({
        colorAttachments:[{view:target,loadOp:'load',storeOp:'store'}],
        depthStencilAttachment:{view:fixtureDepth.createView(),depthClearValue:1,depthLoadOp:'clear',depthStoreOp:'discard'}});
      pass.setPipeline(occlude);pass.setBindGroup(0,maskGroup);
      pass.setVertexBuffer(0,vertices);pass.draw(vertices.size/24);
      // Seed metal depth as well, so coverage blends once at each silhouette.
      pass.setVertexBuffer(0,geometry);pass.draw(geometry.size/24);
      pass.setPipeline(metal);pass.setBindGroup(0,metalGroup);
      pass.draw(geometry.size/24);
      pass.end();
    }
    queue.submit([encoder.finish()]);
    return queue.onSubmittedWorkDone();
  }
  return {draw,name:'WebGPU',limit:gpu.limits.maxTextureDimension2D};
}
