// The holder rolls about its handle (+X). Swing and wrist twist have stops.
// Pose columns are rotated local axes, so the handle gives both bounded angles.
function gripAngles(basis){
  const deg=180/Math.PI;
  return [Math.atan2(basis[1][2],basis[2][2])*deg,
    -Math.asin(clamp(basis[0][2],-1,1))*deg,Math.atan2(basis[0][1],basis[0][0])*deg];
}
function gripPose([flip,swing,twist]){
  const axis=turn([[1,0,0],[0,1,0],[0,0,1]],0,flip);
  return turn(turn(axis,clamp(swing,-32,32),0),0,0,clamp(twist,-26,14));
}
function wrist(basis,dx,dy,roll){
  const [flip,swing,twist]=gripAngles(basis);
  // Integrate in small angular increments so event coalescing doesn't change the feel.
  const steps=Math.ceil(Math.max(Math.abs(dx),Math.abs(dy),Math.abs(roll))) || 1;
  let a=flip,b=swing,c=twist+6;
  function resist(angle,delta,limit){
    const load=Math.max(0,Math.sign(delta)*angle/limit);
    return clamp(angle+delta*(1-.94*load*load),-limit,limit);
  }
  for(let i=0;i<steps;i++){
    a+=dy/steps*(1.38-.58*Math.sin(a*Math.PI/180)**2);
    b=resist(b,dx*.64/steps,32);
    c=resist(c,roll/steps,20);
  }
  return gripPose([a,b,c-6]);
}

// Fit in object space once per stone. The support planes define the two jaws,
// the gallery rails and the prongs, as well as their optical approximations.
let fittedStone;
function fixtureFit(){
  if(fittedStone)return fittedStone;
  const raw=bytes('vertices');
  const v=new Float32Array(raw.buffer,raw.byteOffset,raw.byteLength/4);
  const points=[];
  for(let i=0;i<v.length;i+=6)points.push([v[i],v[i+1],v[i+2]]);
  function support(axis,sign){
    const edge=sign*Math.max(...points.map(p=>sign*p[axis]));
    const face=points.filter(p=>Math.abs(p[axis]-edge)<1e-6);
    return [0,1,2].map(i=>i===axis?edge:
      (Math.max(...face.map(p=>p[i]))+Math.min(...face.map(p=>p[i])))/2);
  }
  const top=support(1,1),bottom=support(1,-1),culet=support(2,-1);
  const rx=(support(0,1)[0]-support(0,-1)[0])/2,ry=(top[1]-bottom[1])/2;
  const scale=Math.min(1,Math.sqrt(rx*ry)/.91);

  // Intersect an interior ray with the cut expanded by the wire radius.
  // The rail centres follow the culet even on asymmetric stones.
  function shell(origin,dir,pad){
    let t=Infinity;
    for(const [x,y,z,d] of HULL){
      const rate=x*dir[0]+y*dir[1]+z*dir[2];
      if(rate>1e-10)t=Math.min(t,(d+pad-x*origin[0]-y*origin[1]-z*origin[2])/rate);
    }
    return origin.map((q,i)=>q+t*dir[i]);
  }
  const direction=a=>[rx*Math.cos(a),ry*Math.sin(a),0];
  const rails=[[.21,.034],[.70,.044]].map(([depth,width])=>{
    const w=width*scale,center=culet.map(x=>x*depth);
    const path=Array.from({length:128},(_,i)=>shell(center,direction(i*Math.PI/64),1.22*w));
    return {path,w};
  });
  const rim=rails[0],extent=[];
  for(const axis of [0,1]){
    const xs=rim.path.map(p=>p[axis]),lo=Math.min(...xs),hi=Math.max(...xs);
    extent.push([(hi-lo)/2,(hi+lo)/2]);
  }
  const [[a,cx],[b,cy]]=extent;
  const optics=new Float32Array([...top,scale,...bottom,scale,a,b,rim.path[0][2],rim.w,cx,cy,0,0]);
  return fittedStone={top,bottom,scale,rails,direction,shell,optics};
}
function fixtureOptics(){return fixtureFit().optics;}

// A ruled surface between successive cross sections. Normals follow the taper
// and the bend of the shafts, including the rounded tips and the gallery rail.
function fixtureMesh(holder){
  const vertices=[],tau=2*Math.PI;
  const sub=(a,b)=>a.map((x,i)=>x-b[i]);
  const cross=([a,b,c],[x,y,z])=>[b*z-c*y,c*x-a*z,a*y-b*x];
  function loft(sections,sides,point,closed=false){
    const rings=sections.map((section,i)=>Array.from({length:sides},(_,j)=>point(section,tau*j/sides,i)));
    const count=rings.length;
    const grid=rings.map((row,i)=>row.map((p,j)=>{
      const before=rings[closed?(i+count-1)%count:Math.max(0,i-1)];
      const after=rings[closed?(i+1)%count:Math.min(count-1,i+1)];
      const n=cross(sub(row[(j+1)%sides],row[(j+sides-1)%sides]),sub(after[j],before[j]));
      const len=Math.hypot(...n)||1;
      return [...p,...n.map(v=>v/len)];
    }));
    for(let i=0;i<count-(closed?0:1);i++){
      const a=grid[i],b=grid[(i+1)%count];
      for(let j=0;j<sides;j++){
        const k=(j+1)%sides;
        vertices.push(...a[j],...a[k],...b[j],...b[j],...a[k],...b[k]);
      }
    }
  }
  const {top,bottom,scale,rails,direction,shell}=fixtureFit();
  if(holder===1){
    // Centre the flat inner jaw at each extremum of the actual girdle.
    // Section = distance along handle, offset, half thickness, half width.
    const sections=[[-.097,.976,.002,.005],[-.091,.976,.017,.032],[-.076,.977,.027,.049],
      [-.045,.978,.032,.057],[0,.98,.035,.061],[.11,.989,.037,.066],
      [.24,1.009,.04,.074],[.52,1.053,.047,.088],[.91,1.102,.053,.109],
      [1.28,1.124,.062,.135],[1.82,1.12,.074,.17],[2.36,1.083,.085,.214],
      [3.22,.987,.101,.261],[4.3,.87,.113,.32],[6.5,.61,.13,.37],[9,.28,.14,.4]];
    const rounded=v=>Math.sign(v)*Math.pow(Math.abs(v),.42);
    for(const side of [-1,1]){
      const [sx,sy,sz]=side>0?top:bottom;
      loft(sections,32,([x,y,h,w],t)=>{
        const offset=Math.max(h,y-.945);
        return [sx+x*scale,sy+side*scale*(offset+h*rounded(Math.cos(t))),sz+w*scale*rounded(Math.sin(t))];
      });
    }
  }else{
    // Wrap the rails along the two actual pavilion sections, not an ellipse.
    for(const {path,w} of rails){
      loft(path,16,([x,y,z],t,i)=>{
        const [dx,dy]=sub(path[(i+1)%path.length],path[(i+path.length-1)%path.length]);
        const r=w*Math.cos(t)/Math.hypot(dx,dy);
        return [x+r*dy,y-r*dx,z+w*Math.sin(t)];
      },true);
    }
    // Each prong passes through both rails. Round the tip over the crown,
    // targeting a point 16% inward from this ray's girdle intersection.
    for(let i=16;i<128;i+=32){
      const origin=[0,0,0],dir=direction(i*tau/128);
      const [x,y]=shell(origin,dir,0);
      const w=.05*scale;
      const seat=shell([.84*x,.84*y,0],[0,0,1],0);
      const path=[];
      for(let k=0;k<=16;k++){
        const rail=k<8?1:0,t=(k%8)/8;
        const target=k===16?[x,y,0]:rails[rail].path[i].map((v,j)=>
          v*(1-t)+t*(rail?rails[0].path[i]:[x,y,0])[j]);
        const radius=w*(1.16-.16*k/16);
        path.push([...shell(origin,target,radius+.00068*scale),radius]);
      }
      for(let k=1;k<=12;k++){
        const t=k/12,dir=[x*(1-.16*t),y*(1-.16*t),seat[2]*t];
        const radius=w*(1-.13*t);
        path.push([...shell(origin,dir,radius+.00068*scale),radius]);
      }
      // Round both exposed ends, including the short foot below the lower rail.
      for(const end of [0,1]){
        const at=end?path.length-1:0;
        const p=path[at],axis=sub(p,path[at+(end?-1:1)]).slice(0,3);
        const step=p[3]/Math.hypot(...axis);
        for(let k=1;k<=5;k++){
          const angle=k*Math.PI/10;
          const row=axis.map((x,j)=>p[j]+x*step*Math.sin(angle));
          row.push(p[3]*Math.max(.001,Math.cos(angle)));
          if(end)path.push(row);else path.unshift(row);
        }
      }
      // Cross sections normal to the prong centreline.
      loft(path,24,([x,y,z,radius],t,j)=>{
        const [dx,dy,dz]=sub(path[Math.min(j+1,path.length-1)],path[Math.max(0,j-1)]);
        const u=cross([dir[1],-dir[0],0],[dx,dy,dz]);
        const v=cross([dx,dy,dz],u);
        const a=radius*Math.cos(t)/(Math.hypot(...u)||1);
        const b=radius*Math.sin(t)/(Math.hypot(...v)||1);
        return [x,y,z].map((p,k)=>p+u[k]*a+v[k]*b);
      });
    }
  }
  return new Float32Array(vertices);
}

// Support of the projected outline along eight axes, measured from the real
// entry mesh. The small gap keeps the photon plane below every rotating facet.
function tableGeometry(vertices){
  const v=new Float32Array(vertices.buffer,vertices.byteOffset,vertices.byteLength/4);
  const unique=new Map();
  for(let i=0;i<v.length;i+=6){
    const p=[v[i],v[i+1],v[i+2]];
    unique.set(p.map(n=>Math.round(n*1e5)).join(','),p);
  }
  const points=Array.from(unique.values());
  return function table(pose,mode,scene,holder,lights=lightBlocks[mode]){
    // Shared with Frame.table, support and shadow in optics.wgsl.
    const data=new Float32Array(4+8*4+4);
    data[0]=1;
    if(!scene && !holder)return data;
    const [a,b,c]=pose;
    let h=-1;
    for(const [x,y,z] of points)h=Math.max(h,-x*a[2]-y*b[2]-z*c[2]);
    data[0]=h+(holder===1?.54:holder===2?.18:.004);
    let weight=0;
    for(const [x,y,z] of points){
      const gap=h+x*a[2]+y*b[2]+z*c[2];
      if(gap>.06)continue;
      const w=(.06-gap)**2;
      data[1]+=w*(x*a[0]+y*b[0]+z*c[0]);
      data[2]+=w*(x*a[1]+y*b[1]+z*c[1]);
      weight+=w;
    }
    data[1]/=weight;data[2]/=weight;
    const {dx,dy,spread}=keyLight(mode,lights);
    // The first patch sets the projected outline. Remaining lamps and fill
    // soften its contrast. Contact occlusion is independent of this shadow.
    const [fill,,,gain]=lights;
    let blur=mode<3?[.22,.44,.075][mode]:.045+2*spread*data[0]*(1+dx*dx+dy*dy);
    if(holder===1)blur+=.21;
    if(scene===4)blur+=.25;
    data[36]=blur;
    data[37]=mode<3?[.235,.115,.36][mode]:.29*gain/(gain+.45+fill);
    for(let i=0;i<8;i++){
      const nx=Math.cos(i*Math.PI/8),ny=Math.sin(i*Math.PI/8),k=nx*dx+ny*dy;
      const dot=p=>p[0]*nx+p[1]*ny+p[2]*k;
      const A=dot(a),B=dot(b),C=dot(c);
      let lo=10,hi=-10;
      for(const [x,y,z] of points){
        const t=A*x+B*y+C*z+k*data[0];
        lo=Math.min(lo,t);hi=Math.max(hi,t);
      }
      data.set([nx,ny,lo,hi],4+i*4);
    }
    return data;
  };
}
