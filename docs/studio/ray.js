// CPU reconstruction of the unjittered, zoom=1 sample on a polished convex cut.
// x,y are show.frag's (uv-.5)*4.24. All returned points are in camera space.
window.gemRay=function(hull,pose,x,y,color){
  const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
  const step=(p,d,t)=>p.map((v,i)=>v+t*d[i]);
  function unit(v){
    const length=Math.hypot(...v);
    return v.map(c=>c/length);
  }
  const planes=hull.map(([a,b,c,h])=>
    pose[0].map((v,i)=>a*v+b*pose[1][i]+c*pose[2][i]).concat(h));

  // Undo gem.vert's perspective projection. Clip the eye ray against every
  // half-space to recover the first visible facet without a depth readback.
  const eye=[0,0,6.8],incoming=unit([x*.9765,y*.9765,-6.64]);
  let near=0,far=Infinity,facet;
  for(const q of planes){
    const nd=dot(q,incoming),gap=q[3]-dot(q,eye);
    if(nd<0){
      const t=gap/nd;
      if(t>near){near=t;facet=q;}
    }else if(nd>0)far=Math.min(far,gap/nd);
    else if(gap<0)return null;
    if(near>=far)return null;
  }
  if(!facet)return null;
  const entry=step(eye,incoming,near);

  // gem.frag softens only the entry normal near a facet edge.
  let v=facet.slice(0,3);
  for(const q of planes){
    const e=q[3]-dot(q,entry);
    if(e>0 && e<.0024 && dot(q,facet)<.9999)v=step(v,q,(1-e/.0024)**2);
  }
  const normal=unit(v);
  function fresnel(a,b,n){
    return .5*(((a-n*b)/(a+n*b))**2+((n*a-b)/(n*a+b))**2);
  }
  function trace(n,channel){
    const points=[entry],exits=[];
    const a=-dot(normal,incoming);
    const b=Math.sqrt(1-(1-a*a)/(n*n));
    let weight=1-fresnel(Math.max(0,a),b,n);
    let d=step(incoming.map(c=>c/n),normal,a/n-b);
    let p=entry,path=0,tir=0,stopped='limit';
    for(let k=0;k<64;k++){
      let t=10,face;
      for(const q of planes){
        const nd=dot(q,d);
        if(nd<.00001)continue;
        const h=(q[3]-dot(q,p))/nd;
        if(h>=.000012 && h<t){t=h;face=q;}
      }
      if(!face){stopped='miss';break;}
      p=step(p,d,t);
      points.push(p);
      path+=t;
      const attenuation=Math.exp(-color[channel]*path);
      const co=dot(face,d),z=1-n*n*(1-co*co);
      if(z>0){
        // Keep the transmitted branch for drawing. The polyline follows
        // the reflected share, including after partial transmission.
        const out=Math.sqrt(z),fr=fresnel(out,co,n);
        const direction=step(d.map(c=>n*c),face,out-n*co);
        exits.push({index:points.length-1,direction,weight:weight*(1-fr)*attenuation});
        weight*=fr;
      }else tir++;
      if(weight*attenuation<.001){stopped='cutoff';break;}
      d=step(d,face,-2*co);
    }
    return {points,exits,tir,stopped};
  }
  return {entry,bands:[1.589,1.594,1.602].map(trace)};
};
