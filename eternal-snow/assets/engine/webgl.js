async function createGL(canvas,failed) {
  const gl=canvas.getContext('webgl2',{antialias:false,depth:true,alpha:true,
    premultipliedAlpha:true,preserveDrawingBuffer:false});
  if(!gl) throw Error('WebGL 2 unavailable');
  canvas.addEventListener('webglcontextlost',event=>{event.preventDefault();failed()},{once:true});
  function program(vs,fs){
    const p=gl.createProgram(), uniforms={};
    for(const [type,src] of [[gl.VERTEX_SHADER,vs],[gl.FRAGMENT_SHADER,fs]]){
      const shader=gl.createShader(type);
      gl.shaderSource(shader,src.replace('#include',SHADERS['common.glsl']).replaceAll('COUNT',HULL.length)
        .replaceAll('ACTIVE',HULL.length).replaceAll('ENGRAVED',String(TABLES.engraved))
        .replace('#lights',SHADERS['lights.glsl']).replace('#lighting',SHADERS['lighting.glsl']));
      gl.compileShader(shader);
      gl.attachShader(p,shader);
      gl.deleteShader(shader);
    }
    gl.linkProgram(p);
    return {p,use:()=>gl.useProgram(p),u:name=>uniforms[name]??=gl.getUniformLocation(p,name)};
  }
  const gem=program(SHADERS['gem.vert'],SHADERS['gem.frag']);
  const floor=program(SHADERS['photon.vert'],`#version 300 es
    precision highp float;
    in vec3 flux;
    out vec4 color;
    void main(){vec2 p=gl_PointCoord-.5;color=vec4(flux*exp(-16.*dot(p,p)),1.);}`);
  const show=program(`#version 300 es
    void main(){gl_Position=vec4(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.,0.,1.);}`,SHADERS['show.frag']);
  const metal=program(SHADERS['metal.vert'],SHADERS['metal.frag']);
  const ext=gl.getExtension('KHR_parallel_shader_compile');
  for(const {p} of [gem,floor,show,metal]){
    while(ext && !gl.getProgramParameter(p,ext.COMPLETION_STATUS_KHR) && !gl.isContextLost())await sleep(12);
    if(!gl.getProgramParameter(p,gl.LINK_STATUS))
      throw Error([gl.getProgramInfoLog(p),...gl.getAttachedShaders(p).map(s=>gl.getShaderInfoLog(s))].join('\n'));
  }
  const T=gl.TEXTURE_2D,A=gl.TEXTURE_2D_ARRAY,F=gl.FRAMEBUFFER,C=gl.COLOR_ATTACHMENT0;
  function texture(unit,kind=T,filter=gl.LINEAR,wrap=gl.CLAMP_TO_EDGE){
    const handle=gl.createTexture();
    gl.activeTexture(gl.TEXTURE0+unit);
    gl.bindTexture(kind,handle);
    gl.texParameteri(kind,gl.TEXTURE_MIN_FILTER,filter);
    gl.texParameteri(kind,gl.TEXTURE_MAG_FILTER,filter===gl.NEAREST?filter:gl.LINEAR);
    gl.texParameteri(kind,gl.TEXTURE_WRAP_S,wrap);
    gl.texParameteri(kind,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
    return handle;
  }
  for(const [unit,name,width] of [[0,'tree',2],[1,'tri',3]]){
    const data=bytes(name);
    texture(unit,T,gl.NEAREST);
    gl.texImage2D(T,0,gl.RGBA32F,width,data.length/(16*width),0,gl.RGBA,gl.FLOAT,new Float32Array(data.buffer));
  }
  texture(2,T,gl.LINEAR,gl.REPEAT);
  gl.texImage2D(T,0,gl.RGB8,1024,512,0,gl.RGB,gl.UNSIGNED_BYTE,await environment());
  const caustics=texture(3,T,gl.LINEAR_MIPMAP_LINEAR);
  gl.texStorage2D(T,9,gl.RGBA8,floorSize,floorSize);
  const floorFB=gl.createFramebuffer();
  gl.bindFramebuffer(F,floorFB);
  gl.framebufferTexture2D(F,C,T,caustics,0);
  const lightBuffer=gl.createBuffer();
  gl.bindBufferBase(gl.UNIFORM_BUFFER,0,lightBuffer);
  gl.bufferData(gl.UNIFORM_BUFFER,lightBlocks[0].byteLength,gl.DYNAMIC_DRAW);
  for(const prog of [gem,floor]){
    gl.uniformBlockBinding(prog.p,gl.getUniformBlockIndex(prog.p,'Lights'),0);
    prog.use();
    gl.uniform1i(prog.u('split'),TABLES.split);
    gl.uniform1i(prog.u('tree'),0);
    gl.uniform1i(prog.u('planes'),1);
    gl.uniform4fv(prog.u('hull[0]'),HULL.flat());
    gl.uniform3fv(prog.u('absorb'),absorb);
  }
  // Keep the camera planes in a separate block for mobile uniform limits.
  const cameraPlanes=gl.createBuffer();
  gl.bindBufferBase(gl.UNIFORM_BUFFER,1,cameraPlanes);
  gl.bufferData(gl.UNIFORM_BUFFER,HULL.length*16,gl.DYNAMIC_DRAW);
  gl.uniformBlockBinding(gem.p,gl.getUniformBlockIndex(gem.p,'CameraPlanes'),1);
  gem.use(); gl.uniform1i(gem.u('tent'),2);
  gl.uniform4fv(gem.u('fixtureData[0]'),fixtureOptics());
  const tint=absorb.map(v=>Math.exp(-.6*v));
  metal.use();gl.uniform3fv(metal.u('tint'),tint);
  gl.uniformBlockBinding(metal.p,gl.getUniformBlockIndex(metal.p,'Lights'),0);
  show.use(); gl.uniform3fv(show.u('tint'),tint);gl.uniform1i(show.u('floorMap'),3);gl.uniform1i(show.u('layers'),4);
  function geometry(data){
    const vao=gl.createVertexArray();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER,data,gl.STATIC_DRAW);
    for(let i=0;i<2;i++){
      gl.vertexAttribPointer(i,3,gl.FLOAT,false,24,12*i);
      gl.enableVertexAttribArray(i);
    }
    gl.bindVertexArray(null);
    return {vao,count:data.byteLength/24};
  }
  const vertices=bytes('vertices'),mesh=geometry(vertices),tools=[];
  const table=tableGeometry(vertices);
  const fb=gl.createFramebuffer(),z=gl.createRenderbuffer();
  let layers,allocated=0,capacity=0;
  function resize(size,refine){
    if(allocated===size && (capacity===5 || !refine))return;
    allocated=size; capacity=refine?5:1;
    if(layers)gl.deleteTexture(layers);
    layers=texture(4,A);
    gl.texStorage3D(A,1,gl.RGBA8,size,size,capacity);
    gl.bindRenderbuffer(gl.RENDERBUFFER,z);
    gl.renderbufferStorage(gl.RENDERBUFFER,gl.DEPTH_COMPONENT24,size,size);
    gl.bindFramebuffer(F,fb);
    gl.framebufferRenderbuffer(F,gl.DEPTH_ATTACHMENT,gl.RENDERBUFFER,z);
  }
  function fence(){
    const sync=gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE,0);
    gl.flush();
    return new Promise((resolve,reject)=>{
      function poll(){
        const result=gl.clientWaitSync(sync,0,0);
        if(result===gl.TIMEOUT_EXPIRED){setTimeout(poll,3);return;}
        gl.deleteSync(sync);
        if(result===gl.WAIT_FAILED)reject(Error('GPU sync failed'));
        else resolve();
      }
      setTimeout(poll,1);
    });
  }
  function draw({pose,size,view,width=view,mode,scene=0,holder=0,sample,refine,save,
                 zoom=1,frontOnly=false,reuseFloor=false,tableLight=1,lights=lightBlocks[mode]}){
    const basis=pose.flat();
    resize(size,refine);
    if(!sample){
      gl.bindBuffer(gl.UNIFORM_BUFFER,lightBuffer);
      gl.bufferSubData(gl.UNIFORM_BUFFER,0,lights);
      const surface=table(pose,mode,scene,holder,lights);
      show.use();
      gl.uniform1i(show.u('scene'),scene);
      gl.uniform1f(show.u('tableLight'),scene?tableLight:1);
      gl.uniform1i(show.u('holder'),holder);
      gl.uniform4fv(show.u('support[0]'),surface.subarray(4,36));
      gl.uniform2fv(show.u('shadow'),surface.subarray(36,38));
      gl.uniform3fv(show.u('table'),surface.subarray(0,3));
      gl.uniform1f(show.u('zoom'),zoom);
      gl.uniform1i(show.u('frontOnly'),+frontOnly);
      if(!frontOnly && !reuseFloor){
        const {count,radius,energy}=photonBudget(refine,mode);
        gl.bindFramebuffer(F,floorFB);
        gl.viewport(0,0,floorSize,floorSize);
        gl.clear(gl.COLOR_BUFFER_BIT);
        floor.use();
        gl.uniformMatrix3fv(floor.u('pose'),false,basis);
        gl.uniform1i(floor.u('lightMode'),mode);
        gl.uniform1f(floor.u('radius'),radius);
        gl.uniform1f(floor.u('height'),surface[0]);
        gl.uniform1f(floor.u('energy'),energy);
        gl.enable(gl.BLEND);gl.blendFunc(gl.ONE,gl.ONE);
        gl.drawArrays(gl.POINTS,0,count);
        gl.disable(gl.BLEND);
        gl.activeTexture(gl.TEXTURE3);gl.generateMipmap(T);
      }
      gem.use();
      gl.uniformMatrix3fv(gem.u('pose'),false,basis);
      gl.bindBuffer(gl.UNIFORM_BUFFER,cameraPlanes);
      gl.bufferSubData(gl.UNIFORM_BUFFER,0,rotated(pose));
      gl.uniform1i(gem.u('lightMode'),mode);
      gl.uniform1i(gem.u('scene'),scene);
      gl.uniform1f(gem.u('tableLight'),scene?tableLight:1);
      gl.uniform1i(gem.u('holder'),holder);
      gl.uniform1f(gem.u('height'),surface[0]);
      gl.uniform1f(gem.u('size'),size);
      gl.uniform1f(gem.u('zoom'),zoom);
      gl.uniform1i(gem.u('depth'),maxHits);
      gl.uniform1i(gem.u('fine'),1);
    }
    gl.bindFramebuffer(F,fb);
    gl.framebufferTextureLayer(F,C,layers,0,sample);
    gl.viewport(0,0,size,size);
    gl.enable(gl.CULL_FACE);gl.enable(gl.DEPTH_TEST);
    gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
    gem.use();gl.uniform4fv(gem.u('jitter'),jitter[sample]);
    gl.bindVertexArray(mesh.vao);
    gl.drawArrays(gl.TRIANGLES,0,mesh.count);
    gl.bindVertexArray(null);
    gl.invalidateFramebuffer(F,[gl.DEPTH_ATTACHMENT]);
    gl.disable(gl.CULL_FACE);gl.disable(gl.DEPTH_TEST);
    gl.bindFramebuffer(F,null);
    if(canvas.width!==width)canvas.width=width;
    if(canvas.height!==view)canvas.height=view;
    gl.viewport(0,0,width,view);
    show.use();gl.uniform1i(show.u('samples'),sample+1);
    gl.uniform1i(show.u('lightMode'),mode);
    gl.uniform1f(show.u('viewSize'),view);
    gl.drawArrays(gl.TRIANGLES,0,3);
    if(holder){
      const tool=tools[holder]??=geometry(fixtureMesh(holder));
      metal.use();
      gl.uniformMatrix3fv(metal.u('pose'),false,basis);
      gl.uniform1f(metal.u('aspect'),width/view);
      gl.uniform1f(metal.u('zoom'),zoom);
      gl.uniform1i(metal.u('holder'),holder);
      gl.uniform1i(metal.u('lightMode'),mode);
      gl.uniform1i(metal.u('scene'),scene);
      gl.uniform1f(metal.u('tableLight'),scene?tableLight:1);
      // Occlude the setting against the actual cut, without shading the gem again.
      gl.clear(gl.DEPTH_BUFFER_BIT);
      gl.enable(gl.DEPTH_TEST);
      gl.colorMask(false,false,false,false);
      gl.bindVertexArray(mesh.vao);
      gl.drawArrays(gl.TRIANGLES,0,mesh.count);
      // Blend only the nearest metal surface at partially covered edges.
      gl.bindVertexArray(tool.vao);
      gl.drawArrays(gl.TRIANGLES,0,tool.count);
      gl.colorMask(true,true,true,true);
      gl.depthFunc(gl.EQUAL);
      gl.enable(gl.BLEND);gl.blendFunc(gl.ONE,gl.ONE_MINUS_SRC_ALPHA);
      gl.drawArrays(gl.TRIANGLES,0,tool.count);
      gl.disable(gl.BLEND);gl.depthFunc(gl.LESS);
      gl.bindVertexArray(null);
      gl.disable(gl.DEPTH_TEST);
    }
    if(save)save(canvas);
    return fence();
  }
  return {draw,name:'WebGL 2',limit:gl.getParameter(gl.MAX_RENDERBUFFER_SIZE)};
}
